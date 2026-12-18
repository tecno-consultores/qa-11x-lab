#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 5: qa-11x-hub offline dry-run client + real Pydantic domain validators (R1, R2, R6, compliance, ci-gate)."""

from __future__ import annotations

import base64
import io
import json
import os
import sys
from contextlib import redirect_stdout
from pathlib import Path
from typing import Any

HUB_REPO = Path(os.environ.get("HUB_REPO_DIR", "/hub"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
GOLDEN_RO = Path(os.environ.get("GOLDEN_RO_DIR", "/golden-ro"))
EXPECTED_QA11X_VERSION = "3.23.1"
MIN_FLEET_IMAGES = 45

sys.path.insert(0, str(HUB_REPO / "scripts"))
sys.path.insert(0, str(HUB_REPO / "backend" / "src"))

import hub_ingest_client  # noqa: E402
from qa_hub.domain.attestation import SignatureStatus, verify_attestation  # noqa: E402
from qa_hub.domain.cosign import CosignStatus, verify_cosign_bundle_offline  # noqa: E402
from qa_hub.domain.fleet_lock import evaluate_fleet_lock  # noqa: E402
from qa_hub.domain.governance import (  # noqa: E402
    parse_ci_gate_result,
    parse_repo_metadata,
    verify_compliance_manifest,
)
from qa_hub.domain.sarif import parse_sarif_report  # noqa: E402
from qa_hub.security.json_strict import loads_strict_json  # noqa: E402


def _load_json(path: Path) -> dict[str, Any]:
    parsed = loads_strict_json(path.read_text(encoding="utf-8"))
    if not isinstance(parsed, dict):
        raise AssertionError(f"Expected JSON object in {path}")
    return parsed


def _run_dry_run_client(paths: dict[str, Path]) -> None:
    buf = io.StringIO()
    with redirect_stdout(buf):
        rc = hub_ingest_client.main(
            [
                "--hub-url",
                "http://127.0.0.1:8000",
                "--repo-slug",
                "tecno-consultores/ecosystem-e2e-golden",
                "--attestation",
                str(paths["att"]),
                "--sarif",
                str(paths["sarif"]),
                "--fleet-lock",
                str(paths["fleet"]),
                "--metadata",
                str(paths["meta"]),
                "--qa11x-version",
                EXPECTED_QA11X_VERSION,
                "--compliance-manifest",
                str(paths["bundle"]),
                "--ci-gate",
                str(paths["ci"]),
                "--strip-snippets",
                "--dry-run",
            ]
        )
    if rc != 0:
        raise AssertionError(f"hub_ingest_client --dry-run failed (rc={rc})")
    dry_res = json.loads(buf.getvalue())
    if len(dry_res.get("results", [])) != 6:
        raise AssertionError(f"Expected 6 dry-run ingest records, got {len(dry_res.get('results', []))}")
    for rec in dry_res["results"]:
        if len(str(rec.get("idempotency_key", ""))) < 16:
            raise AssertionError(f"Missing deterministic Idempotency-Key in {rec}")


def _verify_mutation_propagation(ci_res: Any, mut_doc: dict[str, Any]) -> None:
    expected_mode = mut_doc.get("mutation_mode")
    expected_msi = mut_doc.get("mutation_msi_pct")
    if expected_mode not in ("incremental", "full") or expected_msi is None:
        raise AssertionError(f"H-03 invalid Stage 1 mutation_summary.json: {mut_doc}")
    if ci_res.mutation_mode != expected_mode or ci_res.mutation_msi_pct != float(expected_msi):
        raise AssertionError(
            f"Wave 5.5 Hub ci_gate_result mutation propagation mismatch: "
            f"ci=({ci_res.mutation_mode}, {ci_res.mutation_msi_pct}) vs mut=({expected_mode}, {expected_msi})"
        )
    if ci_res.mutation_msi_pct < 80.0:
        raise AssertionError(f"Wave 5.5 Hub ci_gate_result mutation_msi_pct below 80%: {ci_res.mutation_msi_pct}")


def _verify_squawk_sarif(squawk_path: Path) -> None:
    squawk_res = parse_sarif_report(_load_json(squawk_path), 2_097_152)
    total = (
        squawk_res.critical_count
        + squawk_res.high_count
        + squawk_res.medium_count
        + squawk_res.low_count
    )
    if total < 1:
        raise AssertionError(f"H-03 Hub SARIF validator expected >= 1 Squawk finding: {squawk_res}")


def _verify_attestation_and_fleet(paths: dict[str, Path]) -> Any:
    att_res = verify_attestation(_load_json(paths["att"]))
    if att_res.status != SignatureStatus.VERIFIED_SHA256_ONLY or att_res.parsed is None:
        raise AssertionError(f"R1 Hub attestation validation failed: {att_res}")
    if att_res.parsed.manifest_sha256 is not None:
        raise AssertionError("R1: Hub must preserve manifest_sha256=None")
    fleet_res = evaluate_fleet_lock(_load_json(paths["fleet"]))
    if fleet_res.drift_count != 0 or fleet_res.images_count < MIN_FLEET_IMAGES:
        raise AssertionError(f"R2 Hub fleet.lock validation failed (min={MIN_FLEET_IMAGES}): {fleet_res}")
    return fleet_res


def _verify_governance_and_cosign(paths: dict[str, Path]) -> tuple[Any, Any]:
    meta_res = parse_repo_metadata(_load_json(paths["meta"]), EXPECTED_QA11X_VERSION)
    if meta_res.declared_tier != "enterprise" or meta_res.qa11x_version != EXPECTED_QA11X_VERSION:
        raise AssertionError(
            f"Expected enterprise/{EXPECTED_QA11X_VERSION} metadata, "
            f"got tier={meta_res.declared_tier!r} ver={meta_res.qa11x_version!r}"
        )
    bundle_res = verify_compliance_manifest(_load_json(paths["bundle"]))
    if bundle_res.signature_status != SignatureStatus.VERIFIED_SHA256_ONLY or bundle_res.parsed.schema_version != 1:
        raise AssertionError(f"Hub compliance manifest validation failed: {bundle_res}")
    ci_res = parse_ci_gate_result(_load_json(paths["ci"]))
    if ci_res.verdict != "PASS" or ci_res.provider != "gitlab":
        raise AssertionError(f"Hub ci_gate_result validation failed: {ci_res}")
    _verify_mutation_propagation(ci_res, _load_json(paths["mut"]))
    cosign_res = verify_cosign_bundle_offline(
        _load_json(paths["att"]),
        _load_json(BUS_DIR / "pr_verdict_attestation.json.cosign.bundle"),
        (BUS_DIR / "cosign.pub").read_text(encoding="utf-8"),
        raw_payload_b64=base64.b64encode(paths["att"].read_bytes()).decode("ascii"),
    )
    if cosign_res.status != CosignStatus.VERIFIED_COSIGN or not cosign_res.bundle_sha256:
        raise AssertionError(f"Wave 5 Hub pure-Python Cosign verification failed: {cosign_res}")
    return meta_res, ci_res


def main() -> int:
    paths = {
        "att": BUS_DIR / "pr_verdict_attestation.json",
        "sarif": BUS_DIR / "qa-11x-audit.sarif",
        "squawk": BUS_DIR / "squawk-migrations.sarif",
        "fleet": BUS_DIR / "fleet.lock.json",
        "meta": GOLDEN_RO / ".qa-11x.json",
        "bundle": BUS_DIR / "bundle-manifest.json",
        "ci": BUS_DIR / "ci_gate_result.json",
        "mut": BUS_DIR / "mutation_summary.json",
    }
    _run_dry_run_client(paths)
    fleet_res = _verify_attestation_and_fleet(paths)
    sarif_res = parse_sarif_report(_load_json(paths["sarif"]), 2_097_152)
    if sarif_res.critical_count != 1 or sarif_res.high_count != 2 or sarif_res.suppression_count != 1:
        raise AssertionError(
            f"R6 Hub SARIF counts mismatch: crit={sarif_res.critical_count}, "
            f"high={sarif_res.high_count}, sup={sarif_res.suppression_count}"
        )
    _verify_squawk_sarif(paths["squawk"])
    meta_res, ci_res = _verify_governance_and_cosign(paths)
    print(
        f"✔ [Stage 5 Hub Offline] dry-run (6/6 Idempotency-Keys) + Pydantic domain validators "
        f"(v{meta_res.qa11x_version}, R1 manifest_sha256=null, R2 fleet={fleet_res.images_count} imgs, "
        f"R6 crit=1/high=2/sup=1 + Squawk=OK, bundle v1, "
        f"ci_gate 1.0.0 {ci_res.mutation_mode} MSI={ci_res.mutation_msi_pct}%, Cosign=VERIFIED)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

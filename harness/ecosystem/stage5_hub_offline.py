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


def main() -> int:
    att_path = BUS_DIR / "pr_verdict_attestation.json"
    sarif_path = BUS_DIR / "qa-11x-audit.sarif"
    fleet_path = BUS_DIR / "fleet.lock.json"
    meta_path = GOLDEN_RO / ".qa-11x.json"
    bundle_path = BUS_DIR / "bundle-manifest.json"
    ci_path = BUS_DIR / "ci_gate_result.json"

    # 1. Run real hub_ingest_client.py --dry-run --strip-snippets across all 6 bus artifacts
    buf = io.StringIO()
    with redirect_stdout(buf):
        rc = hub_ingest_client.main(
            [
                "--hub-url",
                "http://127.0.0.1:8000",
                "--repo-slug",
                "tecno-consultores/ecosystem-e2e-golden",
                "--attestation",
                str(att_path),
                "--sarif",
                str(sarif_path),
                "--fleet-lock",
                str(fleet_path),
                "--metadata",
                str(meta_path),
                "--qa11x-version",
                "3.21.0",
                "--compliance-manifest",
                str(bundle_path),
                "--ci-gate",
                str(ci_path),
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

    # 2. Run real qa_hub.domain Pydantic validators across all 6 artifacts
    att_res = verify_attestation(_load_json(att_path))
    if att_res.status != SignatureStatus.VERIFIED_SHA256_ONLY or att_res.parsed is None:
        raise AssertionError(f"R1 Hub attestation validation failed: {att_res}")
    if att_res.parsed.manifest_sha256 is not None:
        raise AssertionError("R1: Hub must preserve manifest_sha256=None")

    fleet_res = evaluate_fleet_lock(_load_json(fleet_path))
    if fleet_res.drift_count != 0 or fleet_res.deprecated_format:
        raise AssertionError(f"R2 Hub fleet.lock validation failed: {fleet_res}")

    sarif_res = parse_sarif_report(_load_json(sarif_path), 2_097_152)
    if sarif_res.critical_count != 1 or sarif_res.high_count != 2 or sarif_res.suppression_count != 1:
        raise AssertionError(
            f"R6 Hub SARIF counts mismatch: crit={sarif_res.critical_count}, "
            f"high={sarif_res.high_count}, sup={sarif_res.suppression_count}"
        )

    meta_res = parse_repo_metadata(_load_json(meta_path), "3.21.0")
    if meta_res.declared_tier != "enterprise":
        raise AssertionError(f"Expected enterprise metadata tier, got {meta_res.declared_tier!r}")

    bundle_res = verify_compliance_manifest(_load_json(bundle_path))
    if bundle_res.signature_status != SignatureStatus.VERIFIED_SHA256_ONLY or bundle_res.parsed.schema_version != 1:
        raise AssertionError(f"Hub compliance manifest validation failed: {bundle_res}")

    ci_res = parse_ci_gate_result(_load_json(ci_path))
    if ci_res.verdict != "PASS" or ci_res.provider != "gitlab":
        raise AssertionError(f"Hub ci_gate_result validation failed: {ci_res}")
    if ci_res.mutation_msi_pct != 92.5 or ci_res.mutation_mode != "incremental":
        raise AssertionError(f"Wave 5 Hub ci_gate_result mutation mismatch: {ci_res}")

    cosign_bundle_path = BUS_DIR / "pr_verdict_attestation.json.cosign.bundle"
    cosign_pub_path = BUS_DIR / "cosign.pub"
    cosign_res = verify_cosign_bundle_offline(
        _load_json(att_path),
        _load_json(cosign_bundle_path),
        cosign_pub_path.read_text(encoding="utf-8"),
        raw_payload_b64=base64.b64encode(att_path.read_bytes()).decode("ascii"),
    )
    if cosign_res.status != CosignStatus.VERIFIED_COSIGN or not cosign_res.bundle_sha256:
        raise AssertionError(f"Wave 5 Hub pure-Python Cosign verification failed: {cosign_res}")

    print(
        f"✔ [Stage 5 Hub Offline] dry-run (6/6 Idempotency-Keys) + Pydantic domain validators "
        f"(R1 manifest_sha256=null, R2 fleet=1.0, R6 crit=1/high=2/sup=1, bundle v1, ci_gate 1.0.0 MSI=92.5%, Cosign=VERIFIED)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

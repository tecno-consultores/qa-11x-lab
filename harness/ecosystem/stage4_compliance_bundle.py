#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 4: qa-11x-compliance-bundle deterministic double build + --frameworks all + verify (R5, OSCAL 1.1.3)."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

CB_REPO = Path(os.environ.get("CB_REPO_DIR", "/cb"))
GOLDEN_RO = Path(os.environ.get("GOLDEN_RO_DIR", "/golden-ro"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
FIXED_TS = "2026-12-15T12:00:00Z"

REQUIRED_FILES: tuple[str, ...] = (
    "oscal-assessment-results.json",
    "traceability-matrix.json",
    "traceability-matrix.csv",
    "provenance.intoto.jsonl",
    "bundle-manifest.json",
    "EXECUTIVE_AUDIT_REPORT.md",
)
FORBIDDEN_SRC_TOKENS: tuple[str, ...] = (
    "def compute_invoice_total",
    "def build_receipt_digest",
    "tax_cents =",
)
EXTENDED_FRAMEWORK_PROPS: tuple[str, ...] = (
    "iso27001-control",
    "soc2-control",
    "eu-cra-control",
    "dora-control",
)

sys.path.insert(0, str(CB_REPO / "src"))

from compliance_bundle.cli import main as cb_cli_main  # noqa: E402


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _assert_zero_source_leak(bundle_dir: Path) -> str:
    all_text = "\n".join((bundle_dir / rel).read_text(encoding="utf-8") for rel in REQUIRED_FILES)
    for token in FORBIDDEN_SRC_TOKENS:
        if token in all_text:
            raise AssertionError(f"SEC-06 source-code leak detected in compliance bundle: {token}")
    return all_text


def _run_double_build_and_hash_check(out_a: Path, out_b: Path, arc_a: Path, arc_b: Path) -> None:
    for out_dir, arc_path in ((out_a, arc_a), (out_b, arc_b)):
        rc = cb_cli_main(
            [
                "build",
                "--repo",
                str(GOLDEN_RO),
                "--output",
                str(out_dir),
                "--timestamp",
                FIXED_TS,
                "--archive",
                str(arc_path),
                "--json",
            ]
        )
        if rc != 0:
            raise AssertionError(f"compliance-bundle build failed (rc={rc}) for {out_dir}")
    for rel in REQUIRED_FILES:
        ha, hb = _sha256(out_a / rel), _sha256(out_b / rel)
        if ha != hb:
            raise AssertionError(f"Non-deterministic compliance artifact '{rel}': {ha} != {hb}")
    if _sha256(arc_a) != _sha256(arc_b):
        raise AssertionError("Non-deterministic compliance .tar.gz archive")


def _assert_default_double_build(out_a: Path, out_b: Path, arc_a: Path, arc_b: Path) -> tuple[str, int]:
    _run_double_build_and_hash_check(out_a, out_b, arc_a, arc_b)
    oscal = json.loads((out_a / "oscal-assessment-results.json").read_text(encoding="utf-8"))
    ar = oscal.get("assessment-results", {})
    meta_ver = str(ar.get("metadata", {}).get("oscal-version"))
    bm_resources = ar.get("back-matter", {}).get("resources", [])
    manifest = json.loads((out_a / "bundle-manifest.json").read_text(encoding="utf-8"))
    all_text = _assert_zero_source_leak(out_a)
    if (
        meta_ver != "1.1.3"
        or not bm_resources
        or manifest.get("schema_version") != 1
        or "sbom.cyclonedx.json" not in all_text
        or "service.calm.json" not in all_text
    ):
        raise AssertionError(
            f"R5/OSCAL default bundle validation failed: ver={meta_ver!r}, bm={len(bm_resources)}, "
            f"manifest_v={manifest.get('schema_version')!r}"
        )
    for target in (out_a, arc_a):
        rc_v = cb_cli_main(["verify", "--bundle", str(target), "--json"])
        if rc_v != 0:
            raise AssertionError(f"compliance-bundle verify failed (rc={rc_v}) for {target}")
    return meta_ver, len(bm_resources)


def _collect_nonempty_finding_props(findings: list[dict[str, Any]]) -> set[str]:
    present: set[str] = set()
    for finding in findings:
        for prop in finding.get("props", []):
            if isinstance(prop, dict) and str(prop.get("value", "")).strip():
                present.add(str(prop.get("name", "")))
    return present


def _verify_all_frameworks_bundle(out_all: Path) -> None:
    if out_all.exists():
        shutil.rmtree(out_all)
    rc = cb_cli_main(
        [
            "build",
            "--repo",
            str(GOLDEN_RO),
            "--output",
            str(out_all),
            "--timestamp",
            FIXED_TS,
            "--frameworks",
            "all",
            "--json",
        ]
    )
    if rc != 0:
        raise AssertionError(f"H-03: compliance-bundle build --frameworks all failed (rc={rc})")

    oscal_all = json.loads((out_all / "oscal-assessment-results.json").read_text(encoding="utf-8"))
    results = oscal_all.get("assessment-results", {}).get("results", [])
    if not results:
        raise AssertionError("H-03: --frameworks all OSCAL missing results[]")
    result_props = results[0].get("props", [])
    expected_fw = {"name": "compliance-frameworks", "value": "stig,asvs,iso27001,soc2,eu-cra,dora"}
    if expected_fw not in result_props:
        raise AssertionError(f"H-03: missing compliance-frameworks OSCAL prop: {result_props}")

    finding_props = _collect_nonempty_finding_props(results[0].get("findings", []))
    missing = [name for name in EXTENDED_FRAMEWORK_PROPS if name not in finding_props]
    if missing:
        raise AssertionError(f"H-03: --frameworks all OSCAL missing extended props: {missing}")

    _assert_zero_source_leak(out_all)
    rc_v = cb_cli_main(["verify", "--bundle", str(out_all), "--json"])
    if rc_v != 0:
        raise AssertionError(f"H-03: compliance-bundle verify failed for --frameworks all (rc={rc_v})")


def main() -> int:
    out_a = BUS_DIR / "compliance-bundle-a"
    out_b = BUS_DIR / "compliance-bundle-b"
    out_all = BUS_DIR / "compliance-bundle-all"
    arc_a = BUS_DIR / "compliance-bundle-a.tar.gz"
    arc_b = BUS_DIR / "compliance-bundle-b.tar.gz"
    for p in (out_a, out_b, out_all):
        if p.exists():
            shutil.rmtree(p)
    for p in (arc_a, arc_b):
        p.unlink(missing_ok=True)

    meta_ver, bm_count = _assert_default_double_build(out_a, out_b, arc_a, arc_b)
    _verify_all_frameworks_bundle(out_all)

    shutil.copy2(out_a / "bundle-manifest.json", BUS_DIR / "bundle-manifest.json")
    print(
        f"✔ [Stage 4 Compliance] double build bit-identical (OSCAL {meta_ver}, "
        f"back-matter={bm_count}, R5 SBOM+CALM=OK, --frameworks all=ISO27001+SOC2+EU-CRA+DORA, "
        f"0 source lines, verify dir+tar.gz+all=OK)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

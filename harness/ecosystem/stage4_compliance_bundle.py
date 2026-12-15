#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 4: qa-11x-compliance-bundle double deterministic build --repo :ro + verify (R5, OSCAL 1.1.3, 0 source)."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
from pathlib import Path

CB_REPO = Path(os.environ.get("CB_REPO_DIR", "/cb"))
GOLDEN_RO = Path(os.environ.get("GOLDEN_RO_DIR", "/golden-ro"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
FIXED_TS = "2026-12-15T12:00:00Z"

sys.path.insert(0, str(CB_REPO / "src"))

from compliance_bundle.cli import main as cb_cli_main  # noqa: E402


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    out_a = BUS_DIR / "compliance-bundle-a"
    out_b = BUS_DIR / "compliance-bundle-b"
    arc_a = BUS_DIR / "compliance-bundle-a.tar.gz"
    arc_b = BUS_DIR / "compliance-bundle-b.tar.gz"
    for p in (out_a, out_b):
        if p.exists():
            shutil.rmtree(p)
    for p in (arc_a, arc_b):
        p.unlink(missing_ok=True)

    # 1. Double deterministic build mounting target repo strictly :ro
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

    # 2. Assert bit-for-bit reproducibility across every emitted artifact + .tar.gz archive
    required_files = (
        "oscal-assessment-results.json",
        "traceability-matrix.json",
        "traceability-matrix.csv",
        "provenance.intoto.jsonl",
        "bundle-manifest.json",
        "EXECUTIVE_AUDIT_REPORT.md",
    )
    for rel in required_files:
        ha = _sha256(out_a / rel)
        hb = _sha256(out_b / rel)
        if ha != hb:
            raise AssertionError(f"Non-deterministic compliance artifact '{rel}': {ha} != {hb}")
    if _sha256(arc_a) != _sha256(arc_b):
        raise AssertionError("Non-deterministic compliance .tar.gz archive")

    # 3. Verify OSCAL 1.1.3 + back-matter + R5 SBOM/CALM discovery + 0 source-code leakage (SEC-06)
    oscal = json.loads((out_a / "oscal-assessment-results.json").read_text(encoding="utf-8"))
    ar = oscal.get("assessment-results", {})
    meta_ver = ar.get("metadata", {}).get("oscal-version")
    if meta_ver != "1.1.3":
        raise AssertionError(f"Expected OSCAL 1.1.3, got {meta_ver!r}")
    bm_resources = ar.get("back-matter", {}).get("resources", [])
    if not bm_resources:
        raise AssertionError("OSCAL 1.1.3 back-matter.resources[] must be non-empty")

    manifest = json.loads((out_a / "bundle-manifest.json").read_text(encoding="utf-8"))
    if manifest.get("schema_version") != 1:
        raise AssertionError(f"Expected bundle-manifest schema_version 1, got {manifest.get('schema_version')!r}")
    all_text = "\n".join((out_a / rel).read_text(encoding="utf-8") for rel in required_files)
    if "sbom.cyclonedx.json" not in all_text:
        raise AssertionError("R5: sbom.cyclonedx.json was not discovered by compliance-bundle")
    if "service.calm.json" not in all_text:
        raise AssertionError("R5: architecture/service.calm.json was not discovered by compliance-bundle")
    for forbidden_src_token in ("def compute_invoice_total", "def build_receipt_digest", "tax_cents ="):
        if forbidden_src_token in all_text:
            raise AssertionError(f"SEC-06 source-code leak detected in compliance bundle: {forbidden_src_token}")

    # 4. Run real verify against both directory and .tar.gz
    for target in (out_a, arc_a):
        rc_v = cb_cli_main(["verify", "--bundle", str(target), "--json"])
        if rc_v != 0:
            raise AssertionError(f"compliance-bundle verify failed (rc={rc_v}) for {target}")

    shutil.copy2(out_a / "bundle-manifest.json", BUS_DIR / "bundle-manifest.json")
    print(
        f"✔ [Stage 4 Compliance] double build bit-identical (OSCAL {meta_ver}, "
        f"back-matter={len(bm_resources)}, R5 SBOM+CALM=OK, 0 source lines, verify dir+tar.gz=OK)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

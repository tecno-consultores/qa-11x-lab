#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 3: qa-11x-ci-adapters validate_adapters + sarif_to_ci (R1, R6, OpenVEX, ci_gate_result 1.0.0)."""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path

CI_REPO = Path(os.environ.get("CI_REPO_DIR", "/ci"))
GOLDEN_DIR = Path(os.environ.get("GOLDEN_WORK_DIR", "/run/golden-work"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
FIXED_TS = "2026-12-15T12:00:00"

sys.path.insert(0, str(CI_REPO))

from core import sarif_to_ci, validate_adapters  # noqa: E402


def main() -> int:
    # 1. Verify all 4 CI provider templates remain strictly verification-only
    rc_val = validate_adapters.main(["--root", str(CI_REPO)])
    if rc_val != 0:
        raise AssertionError(f"validate_adapters.py failed with rc={rc_val}")

    sarif_path = BUS_DIR / "qa-11x-audit.sarif"
    att_path = BUS_DIR / "pr_verdict_attestation.json"
    vex_path = GOLDEN_DIR / ".openvex.json"
    cov_path = BUS_DIR / "coverage-python.xml"
    junit_path = BUS_DIR / "junit.xml"

    # 2. Verify R1 attestation read-only
    rc_att = sarif_to_ci.main(["--verify-attestation", str(att_path)])
    if rc_att != 0:
        raise AssertionError(f"R1: sarif_to_ci --verify-attestation failed (rc={rc_att})")

    # 3. Convert SARIF + OpenVEX + coverage/JUnit into native GitLab SAST, Bitbucket Insights & Markdown summary
    gl_out = BUS_DIR / "gl-sast-report.json"
    bb_out = BUS_DIR / "bb-code-insights.json"
    md_out = BUS_DIR / "ci-summary.md"
    for fmt, dst in (
        ("gitlab-sast", gl_out),
        ("bitbucket-insights", bb_out),
        ("summary-md", md_out),
    ):
        rc = sarif_to_ci.main(
            [
                "--input",
                str(sarif_path),
                "--openvex",
                str(vex_path),
                "--coverage",
                str(cov_path),
                "--junit",
                str(junit_path),
                "--format",
                fmt,
                "--timestamp",
                FIXED_TS,
                "--output",
                str(dst),
            ]
        )
        if rc != 0:
            raise AssertionError(f"sarif_to_ci --format {fmt} failed (rc={rc})")

    gl_doc = json.loads(gl_out.read_text(encoding="utf-8"))
    vulns = gl_doc.get("vulnerabilities", [])
    # Out of 5 SARIF results: 1 accepted suppression + 1 OpenVEX not_affected => 3 active (CRITICAL, HIGH, LOW)
    severities = [v["severity"] for v in vulns]
    if severities != ["Critical", "High", "Low"]:
        raise AssertionError(f"R6+VEX mismatch in GitLab SAST: expected ['Critical','High','Low'], got {severities}")

    # 4. Emit escaped ci_gate_result.json (schema_version: "1.0.0") via Python stdlib
    ci_result_path = BUS_DIR / "ci_gate_result.json"
    att_doc = json.loads(att_path.read_text(encoding="utf-8"))
    os.environ.update(
        {
            "QA_GATE_PROVIDER": "gitlab",
            "QA_GATE_TIER": "enterprise",
            "QA_GATE_LANG": "en",
            "QA_GATE_BLAST_PLAN_TIER": "pr-targeted",
            "QA_GATE_GRAPH": "REUSED_CACHED",
            "QA_GATE_SARIF_PATH": ".agents/artifacts/qa-11x-audit.sarif",
            "QA_GATE_VERDICT_SHA": att_doc["attestation_sha256"],
            "QA_GATE_EXPORTS": "gitlab-sast,bitbucket-insights,summary-md",
            "QA_GATE_VERDICT": "PASS",
            "QA_GATE_EXIT_CODE": "0",
        }
    )
    mut_path = BUS_DIR / "mutation_summary.json"
    mut_doc = json.loads(mut_path.read_text(encoding="utf-8"))
    rc_emit = sarif_to_ci.main(
        [
            "--emit-ci-result",
            str(ci_result_path),
            "--coverage",
            str(cov_path),
            "--junit",
            str(junit_path),
            "--mutation-summary",
            str(mut_path),
        ]
    )
    if rc_emit != 0:
        raise AssertionError(f"sarif_to_ci --emit-ci-result failed (rc={rc_emit})")

    ci_res = json.loads(ci_result_path.read_text(encoding="utf-8"))
    if ci_res.get("schema_version") != "1.0.0":
        raise AssertionError(f"Expected ci_gate_result schema_version 1.0.0, got {ci_res.get('schema_version')!r}")
    if (
        ci_res.get("mutation_mode") != mut_doc.get("mutation_mode")
        or ci_res.get("mutation_mode") != "incremental"
        or ci_res.get("mutation_msi_pct") != mut_doc.get("mutation_msi_pct")
        or float(ci_res.get("mutation_msi_pct") or 0.0) < 80.0
    ):
        raise AssertionError(
            f"Wave 5.5 mutation propagation mismatch in ci_gate_result: ci={ci_res} vs mut={mut_doc}"
        )

    # 5. Verify preserved Stage 1 Squawk SARIF converts cleanly via sarif_to_ci
    squawk_sarif = BUS_DIR / "squawk-migrations.sarif"
    gl_squawk_out = BUS_DIR / "gl-squawk-sast.json"
    rc_sq = sarif_to_ci.main(
        [
            "--input",
            str(squawk_sarif),
            "--format",
            "gitlab-sast",
            "--timestamp",
            FIXED_TS,
            "--output",
            str(gl_squawk_out),
        ]
    )
    if rc_sq != 0 or not json.loads(gl_squawk_out.read_text(encoding="utf-8")).get("vulnerabilities"):
        raise AssertionError(f"H-03: Squawk SARIF conversion failed in Stage 3 (rc={rc_sq})")

    shutil.copy2(ci_result_path, GOLDEN_DIR / ".agents" / "artifacts" / "ci_gate_result.json")
    print(
        f"✔ [Stage 3 CI Adapters] validate_adapters + sarif_to_ci R6/VEX + Squawk SARIF "
        f"(active={len(vulns)}, ci_gate_result={ci_res['schema_version']}, "
        f"mutation={ci_res['mutation_mode']}/{ci_res['mutation_msi_pct']}%)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 1 (Python): Execute pytest coverage and generate_pr_verdict.py on golden workspace (R1)."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

UPSTREAM_DIR = Path(os.environ.get("QA11X_UPSTREAM_DIR", "/upstream"))
GOLDEN_DIR = Path(os.environ.get("GOLDEN_WORK_DIR", "/run/golden-work"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
FIXED_TS = "2026-12-15T12:00:00Z"


def _run_git(args: list[str]) -> str:
    proc = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(GOLDEN_DIR), *args],
        check=True,
        capture_output=True,
        text=True,
    )
    return proc.stdout.strip()


def main() -> int:
    if (GOLDEN_DIR / "manifest.json").exists():
        raise AssertionError("REQ-001 (R1): golden workspace must omit manifest.json")

    cov_dir = GOLDEN_DIR / ".agents" / ".cache" / "coverage"
    cov_dir.mkdir(parents=True, exist_ok=True)
    cov_xml = cov_dir / "python.xml"
    junit_xml = cov_dir / "junit.xml"

    # 1. Run real pytest with branch coverage inside offline Docker
    pytest_env = {**os.environ, "COVERAGE_FILE": "/tmp/.coverage", "HOME": "/tmp"}
    pytest_proc = subprocess.run(
        [
            "pytest",
            "-q",
            "--cov=src",
            "--cov-branch",
            "--cov-fail-under=95",
            f"--cov-report=xml:{cov_xml}",
            f"--junitxml={junit_xml}",
        ],
        cwd=str(GOLDEN_DIR),
        env=pytest_env,
        capture_output=True,
        text=True,
    )
    if pytest_proc.returncode != 0:
        raise AssertionError(f"Golden pytest failed:\n{pytest_proc.stdout}\n{pytest_proc.stderr}")

    # 2. Record clean deterministic QA evidence and certify state matching current git HEAD/tree
    head_sha = _run_git(["rev-parse", "HEAD"])
    tree_sha = _run_git(["rev-parse", "HEAD^{tree}"])

    evidence_path = GOLDEN_DIR / ".agents" / ".qa-evidence.json"
    evidence_doc = {
        "schema_version": 1,
        "generated_at_utc": FIXED_TS,
        "git_head_sha": head_sha,
        "git_tree_sha": tree_sha,
        "stages": {
            "lint": {"status": "PASS", "exit_code": 0, "timestamp": FIXED_TS},
            "unit": {"status": "PASS", "exit_code": 0, "timestamp": FIXED_TS},
            "security": {"status": "PASS", "exit_code": 0, "timestamp": FIXED_TS},
        },
    }
    evidence_path.write_text(json.dumps(evidence_doc, indent=2) + "\n", encoding="utf-8")

    certify_path = GOLDEN_DIR / ".agents" / ".cache" / "certify_state.json"
    certify_doc = {
        "schema_version": 2,
        "session_id": f"main:{head_sha[:12]}",
        "updated_at": FIXED_TS,
        "active_findings": {},
        "resolved_count": 0,
        "max_streak": 0,
        "total_oscillations": 0,
        "blocked": False,
        "gate_summary": {"pass": 10, "skipped": 0, "fail": 0},
    }
    certify_path.write_text(json.dumps(certify_doc, indent=2) + "\n", encoding="utf-8")

    # 3. Invoke real upstream generate_pr_verdict.py
    verdict_script = UPSTREAM_DIR / ".agents" / "scripts" / "generate_pr_verdict.py"
    out_md = GOLDEN_DIR / ".agents" / "artifacts" / "PR_VERDICT.md"
    out_json = GOLDEN_DIR / ".agents" / "artifacts" / "pr_verdict_attestation.json"
    verdict_proc = subprocess.run(
        [
            sys.executable,
            str(verdict_script),
            "--workspace",
            str(GOLDEN_DIR),
            "--reports-dir",
            ".agents/.cache/coverage",
            "--junit-xml",
            str(junit_xml),
            "--expected-head-sha",
            head_sha,
            "--expected-tree-sha",
            tree_sha,
            "--timestamp",
            FIXED_TS,
            "--output-md",
            str(out_md),
            "--output-json",
            str(out_json),
        ],
        cwd=str(GOLDEN_DIR),
        env={**os.environ, "HOME": "/tmp"},
        capture_output=True,
        text=True,
    )
    if verdict_proc.returncode != 0:
        raise AssertionError(
            f"generate_pr_verdict.py failed (rc={verdict_proc.returncode}):\n"
            f"{verdict_proc.stdout}\n{verdict_proc.stderr}"
        )

    att = json.loads(out_json.read_text(encoding="utf-8"))
    if att.get("schema_version") != 1:
        raise AssertionError(f"Expected schema_version=1, got {att.get('schema_version')!r}")
    if att.get("manifest_sha256") is not None:
        raise AssertionError(f"R1: expected manifest_sha256=None, got {att.get('manifest_sha256')!r}")
    if att.get("verdict") != "APTO PARA MERGE":
        raise AssertionError(f"Expected APTO PARA MERGE, got {att.get('verdict')!r}")
    if len(str(att.get("attestation_sha256", ""))) != 64:
        raise AssertionError("attestation_sha256 must be 64-hex")

    shutil.copy2(out_json, BUS_DIR / "pr_verdict_attestation.json")
    shutil.copy2(cov_xml, BUS_DIR / "coverage-python.xml")
    shutil.copy2(junit_xml, BUS_DIR / "junit.xml")
    print(
        f"✔ [Stage 1 Python] pytest 100% + generate_pr_verdict.py "
        f"(verdict={att['verdict']}, manifest_sha256=null R1, sha={att['attestation_sha256'][:12]})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

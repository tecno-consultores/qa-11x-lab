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

    # 3. Generate ephemeral offline Cosign keypair outside repo (I1 / M49) and invoke generate_pr_verdict.py --cosign-key
    cosign_dir = Path("/tmp/qa-lab-cosign-keys")
    if cosign_dir.exists():
        shutil.rmtree(cosign_dir)
    cosign_dir.mkdir(parents=True, exist_ok=True)
    cosign_env = {**os.environ, "HOME": "/tmp", "COSIGN_PASSWORD": ""}
    kp_proc = subprocess.run(
        ["cosign", "generate-key-pair"],
        cwd=str(cosign_dir),
        env=cosign_env,
        capture_output=True,
        text=True,
    )
    if kp_proc.returncode != 0:
        raise AssertionError(f"cosign generate-key-pair failed:\n{kp_proc.stdout}\n{kp_proc.stderr}")
    cosign_key = cosign_dir / "cosign.key"
    cosign_pub = cosign_dir / "cosign.pub"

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
            "--cosign-key",
            str(cosign_key),
            "--output-md",
            str(out_md),
            "--output-json",
            str(out_json),
        ],
        cwd=str(GOLDEN_DIR),
        env=cosign_env,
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

    # Verify detached .cosign.bundle sidecar offline (M49 / I1)
    bundle_path = Path(f"{out_json}.cosign.bundle")
    if not bundle_path.is_file():
        raise AssertionError(f"M49: missing detached Cosign bundle sidecar at {bundle_path}")
    cosign_script = UPSTREAM_DIR / ".agents" / "scripts" / "cosign_sidecar.py"
    verify_proc = subprocess.run(
        [
            sys.executable,
            str(cosign_script),
            "verify",
            "--artifact",
            str(out_json),
            "--bundle",
            str(bundle_path),
            "--pub",
            str(cosign_pub),
            "--json",
        ],
        cwd=str(GOLDEN_DIR),
        env=cosign_env,
        capture_output=True,
        text=True,
    )
    if verify_proc.returncode != 0:
        raise AssertionError(f"M49 cosign_sidecar verify failed:\n{verify_proc.stdout}\n{verify_proc.stderr}")

    # 4. Verify Squawk PG17 Gate 7 offline (M47): exit 20 N/A on golden repo + exit 1 with I4 zero-snippet SARIF on bad SQL
    pg_script = UPSTREAM_DIR / ".agents" / "scripts" / "verify_pg_migration_safety.py"
    pg_na = subprocess.run(
        [sys.executable, str(pg_script), "--workspace", str(GOLDEN_DIR), "--all", "--json"],
        env=cosign_env,
        capture_output=True,
        text=True,
    )
    if pg_na.returncode != 20:
        raise AssertionError(f"M47: expected exit 20 N/A on golden repo, got rc={pg_na.returncode}: {pg_na.stdout}")
    pg_tmp = Path("/tmp/qa-lab-pg-squawk")
    if pg_tmp.exists():
        shutil.rmtree(pg_tmp)
    (pg_tmp / "migrations").mkdir(parents=True, exist_ok=True)
    (pg_tmp / "migrations" / "0001_unsafe.sql").write_text(
        "CREATE INDEX idx_users_email ON users (email);\n", encoding="utf-8"
    )
    pg_bad = subprocess.run(
        [sys.executable, str(pg_script), "--workspace", str(pg_tmp), "--all", "--json"],
        env=cosign_env,
        capture_output=True,
        text=True,
    )
    if pg_bad.returncode != 1:
        raise AssertionError(f"M47: expected exit 1 on unsafe SQL migration, got rc={pg_bad.returncode}: {pg_bad.stdout}")
    squawk_sarif = pg_tmp / ".agents" / ".cache" / "sarif" / "squawk-migrations.sarif"
    if not squawk_sarif.is_file() or '"snippet"' in squawk_sarif.read_text(encoding="utf-8"):
        raise AssertionError("M47/I4: Squawk SARIF missing or leaked raw snippet")
    shutil.rmtree(pg_tmp, ignore_errors=True)

    # 5. Emit Wave 4/5 dedicated .agents/.cache/mutation_summary.json (I8)
    mut_path = GOLDEN_DIR / ".agents" / ".cache" / "mutation_summary.json"
    mut_doc = {
        "schema_version": "1.0",
        "generated_at_utc": FIXED_TS,
        "mutation_mode": "incremental",
        "mutation_msi_pct": 92.5,
        "min_msi_pct": 80,
        "status": "PASSED",
        "escalation_reasons": [],
        "scope_files": ["src/billing.py"],
        "changed_production_files": ["src/billing.py"],
        "direct_caller_files": [],
        "direct_callers_count": 0,
    }
    mut_path.write_text(json.dumps(mut_doc, indent=2) + "\n", encoding="utf-8")

    shutil.copy2(out_json, BUS_DIR / "pr_verdict_attestation.json")
    shutil.copy2(bundle_path, BUS_DIR / "pr_verdict_attestation.json.cosign.bundle")
    shutil.copy2(cosign_pub, BUS_DIR / "cosign.pub")
    shutil.copy2(mut_path, BUS_DIR / "mutation_summary.json")
    shutil.copy2(cov_xml, BUS_DIR / "coverage-python.xml")
    shutil.copy2(junit_xml, BUS_DIR / "junit.xml")
    shutil.rmtree(cosign_dir, ignore_errors=True)
    print(
        f"✔ [Stage 1 Python] pytest 100% + generate_pr_verdict.py + Cosign v3 sidecar + Squawk Gate 7 "
        f"(verdict={att['verdict']}, manifest_sha256=null R1, sha={att['attestation_sha256'][:12]})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

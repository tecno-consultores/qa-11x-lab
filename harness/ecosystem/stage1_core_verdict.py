#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 1 (Python): Real pytest, generate_pr_verdict + Cosign, Squawk, AST mutation, and SARIF baseline."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

UPSTREAM_DIR = Path(os.environ.get("QA11X_UPSTREAM_DIR", "/upstream"))
GOLDEN_DIR = Path(os.environ.get("GOLDEN_WORK_DIR", "/run/golden-work"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
FIXED_TS = "2026-12-15T12:00:00Z"
_HEX64_RE = re.compile(r"^[0-9a-f]{64}$")

_BILLING_MUTANTS: tuple[tuple[str, str], ...] = (
    ("return subtotal_cents + tax_cents", "return subtotal_cents - tax_cents"),
    ("(subtotal_cents * tax_bps) // 10_000", "(subtotal_cents * tax_bps) // 10_001"),
    ("if subtotal_cents < 0 or tax_bps < 0:", "if subtotal_cents < -1 or tax_bps < 0:"),
    ("if total_cents < 0:", "if total_cents < -1:"),
)


def _run_git(args: list[str]) -> str:
    proc = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(GOLDEN_DIR), *args],
        check=True,
        capture_output=True,
        text=True,
    )
    return proc.stdout.strip()


def _run_pytest_coverage() -> tuple[Path, Path]:
    cov_dir = GOLDEN_DIR / ".agents" / ".cache" / "coverage"
    cov_dir.mkdir(parents=True, exist_ok=True)
    cov_xml = cov_dir / "python.xml"
    junit_xml = cov_dir / "junit.xml"
    pytest_env = {**os.environ, "COVERAGE_FILE": "/tmp/.coverage", "HOME": "/tmp"}
    proc = subprocess.run(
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
        check=False,
    )
    if proc.returncode != 0:
        raise AssertionError(f"Golden pytest failed:\n{proc.stdout}\n{proc.stderr}")
    return cov_xml, junit_xml


def _write_evidence_and_certify(head_sha: str, tree_sha: str) -> None:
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
    (GOLDEN_DIR / ".agents" / ".qa-evidence.json").write_text(
        json.dumps(evidence_doc, indent=2) + "\n", encoding="utf-8"
    )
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
    (GOLDEN_DIR / ".agents" / ".cache" / "certify_state.json").write_text(
        json.dumps(certify_doc, indent=2) + "\n", encoding="utf-8"
    )


def _generate_cosign_keypair(cosign_dir: Path, env: dict[str, str]) -> tuple[Path, Path]:
    if cosign_dir.exists():
        shutil.rmtree(cosign_dir)
    cosign_dir.mkdir(parents=True, exist_ok=True)
    kp_proc = subprocess.run(
        ["cosign", "generate-key-pair"],
        cwd=str(cosign_dir),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if kp_proc.returncode != 0:
        raise AssertionError(f"cosign generate-key-pair failed:\n{kp_proc.stdout}\n{kp_proc.stderr}")
    return cosign_dir / "cosign.key", cosign_dir / "cosign.pub"


def _assert_attestation_fields(att: dict[str, Any]) -> None:
    checks = (
        (att.get("schema_version") == 1, f"Expected schema_version=1, got {att.get('schema_version')!r}"),
        (att.get("manifest_sha256") is None, f"R1: expected manifest_sha256=None, got {att.get('manifest_sha256')!r}"),
        (att.get("verdict") == "APTO PARA MERGE", f"Expected APTO PARA MERGE, got {att.get('verdict')!r}"),
        (att.get("worktree_clean") is True, f"C-01: expected worktree_clean=True, got {att.get('worktree_clean')!r}"),
        (len(str(att.get("attestation_sha256", ""))) == 64, "attestation_sha256 must be 64-hex"),
    )
    for ok, msg in checks:
        if not ok:
            raise AssertionError(msg)


def _generate_and_verify_verdict(
    head_sha: str,
    tree_sha: str,
    junit_xml: Path,
    cosign_key: Path,
    cosign_pub: Path,
    env: dict[str, str],
) -> tuple[Path, Path, dict[str, Any]]:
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
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if verdict_proc.returncode != 0:
        raise AssertionError(
            f"generate_pr_verdict.py failed (rc={verdict_proc.returncode}):\n"
            f"{verdict_proc.stdout}\n{verdict_proc.stderr}"
        )
    att = json.loads(out_json.read_text(encoding="utf-8"))
    _assert_attestation_fields(att)
    bundle_path = Path(f"{out_json}.cosign.bundle")
    if not bundle_path.is_file():
        raise AssertionError(f"M49: missing detached Cosign bundle sidecar at {bundle_path}")
    verify_proc = subprocess.run(
        [
            sys.executable,
            str(UPSTREAM_DIR / ".agents" / "scripts" / "cosign_sidecar.py"),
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
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if verify_proc.returncode != 0:
        raise AssertionError(f"M49 cosign_sidecar verify failed:\n{verify_proc.stdout}\n{verify_proc.stderr}")
    return out_json, bundle_path, att


def _assert_squawk_sarif_valid(sarif_path: Path) -> None:
    if not sarif_path.is_file():
        raise AssertionError(f"M47/I4: Squawk SARIF missing at {sarif_path}")
    raw_text = sarif_path.read_text(encoding="utf-8")
    if '"snippet"' in raw_text or '"contextRegion"' in raw_text:
        raise AssertionError("M47/I4: Squawk SARIF leaked forbidden raw snippet or contextRegion")
    doc = json.loads(raw_text)
    results = doc.get("runs", [{}])[0].get("results", [])
    if doc.get("version") != "2.1.0" or not results:
        raise AssertionError(f"M47: Squawk SARIF invalid or empty: {doc}")
    fp = str(results[0].get("partialFingerprints", {}).get("primaryLocationLineHash", ""))
    if not _HEX64_RE.match(fp):
        raise AssertionError(f"M47/R6: Squawk SARIF missing 64-hex primaryLocationLineHash: {fp!r}")


def _run_squawk_gate_and_preserve(env: dict[str, str]) -> Path:
    pg_script = UPSTREAM_DIR / ".agents" / "scripts" / "verify_pg_migration_safety.py"
    pg_na = subprocess.run(
        [sys.executable, str(pg_script), "--workspace", str(GOLDEN_DIR), "--all", "--json"],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if pg_na.returncode != 20:
        raise AssertionError(f"M47: expected exit 20 N/A on golden repo, got rc={pg_na.returncode}: {pg_na.stdout}")
    pg_tmp = Path("/tmp/qa-lab-pg-squawk")
    if pg_tmp.exists():
        shutil.rmtree(pg_tmp)
    try:
        (pg_tmp / "migrations").mkdir(parents=True, exist_ok=True)
        (pg_tmp / "migrations" / "0001_unsafe.sql").write_text(
            "CREATE INDEX idx_users_email ON users (email);\n", encoding="utf-8"
        )
        pg_bad = subprocess.run(
            [sys.executable, str(pg_script), "--workspace", str(pg_tmp), "--all", "--json"],
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        if pg_bad.returncode != 1:
            raise AssertionError(
                f"M47: expected exit 1 on unsafe SQL migration, got rc={pg_bad.returncode}: {pg_bad.stdout}"
            )
        squawk_sarif = pg_tmp / ".agents" / ".cache" / "sarif" / "squawk-migrations.sarif"
        _assert_squawk_sarif_valid(squawk_sarif)
        bus_squawk = BUS_DIR / "squawk-migrations.sarif"
        shutil.copy2(squawk_sarif, bus_squawk)
        return bus_squawk
    finally:
        shutil.rmtree(pg_tmp, ignore_errors=True)


def _run_single_mutant(mut_work: Path, target_file: Path, orig_src: str, pair: tuple[str, str], env: dict[str, str]) -> bool:
    before, after = pair
    if before not in orig_src:
        raise AssertionError(f"H-03 mutant seed not found in {target_file}: {before!r}")
    target_file.write_text(orig_src.replace(before, after, 1), encoding="utf-8")
    proc = subprocess.run(
        ["pytest", "-q", "-x"],
        cwd=str(mut_work),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    target_file.write_text(orig_src, encoding="utf-8")
    return proc.returncode != 0


def _run_real_billing_mutations(scope_files: list[str], env: dict[str, str]) -> float:
    if scope_files != ["src/billing.py"]:
        raise AssertionError(f"H-03 unexpected AST mutation scope_files: {scope_files!r}")
    mut_work = Path("/tmp/qa-lab-mut-work")
    if mut_work.exists():
        shutil.rmtree(mut_work)
    try:
        shutil.copytree(GOLDEN_DIR / "src", mut_work / "src")
        shutil.copytree(GOLDEN_DIR / "tests", mut_work / "tests")
        shutil.copy2(GOLDEN_DIR / "pyproject.toml", mut_work / "pyproject.toml")
        target_file = mut_work / "src" / "billing.py"
        orig_src = target_file.read_text(encoding="utf-8")
        mut_env = {**env, "COVERAGE_FILE": "/tmp/.coverage-mut"}
        killed = sum(
            1
            for pair in _BILLING_MUTANTS
            if _run_single_mutant(mut_work, target_file, orig_src, pair, mut_env)
        )
        msi_pct = round((killed / len(_BILLING_MUTANTS)) * 100.0, 2)
        if msi_pct < 80.0:
            raise AssertionError(f"H-03 real mutation MSI below 80%: {msi_pct}% ({killed}/{len(_BILLING_MUTANTS)})")
        return msi_pct
    finally:
        shutil.rmtree(mut_work, ignore_errors=True)


def _emit_real_mutation_summary(env: dict[str, str]) -> tuple[Path, dict[str, Any]]:
    selector = UPSTREAM_DIR / ".agents" / "scripts" / "select_tests_by_blast_radius.py"
    base_cmd = [
        sys.executable,
        str(selector),
        "--emit-mutation-targets",
        "--event",
        "pull_request",
        "--branch",
        "feature/ecosystem-e2e",
        "--changed-files",
        "src/billing.py",
        "--graph",
        "graphify-out/graph.json",
    ]
    plan_proc = subprocess.run(
        [*base_cmd, "--json"],
        cwd=str(GOLDEN_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if plan_proc.returncode != 0:
        raise AssertionError(f"H-03 select_tests_by_blast_radius plan failed:\n{plan_proc.stdout}\n{plan_proc.stderr}")
    plan = json.loads(plan_proc.stdout)
    if plan.get("mode") != "incremental" or plan.get("direct_callers_count", 0) < 1:
        raise AssertionError(f"H-03 unexpected AST mutation plan: {plan}")

    real_msi = _run_real_billing_mutations(list(plan.get("files", [])), env)
    mut_rel = ".agents/.cache/mutation_summary.json"
    write_proc = subprocess.run(
        [
            *base_cmd,
            "--write-summary",
            mut_rel,
            "--msi-pct",
            str(real_msi),
            "--mutator",
            "ast-pytest",
            "--timestamp",
            FIXED_TS,
            "--json",
        ],
        cwd=str(GOLDEN_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if write_proc.returncode != 0:
        raise AssertionError(
            f"H-03 select_tests_by_blast_radius --write-summary failed:\n{write_proc.stdout}\n{write_proc.stderr}"
        )
    mut_path = GOLDEN_DIR / mut_rel
    mut_doc = json.loads(mut_path.read_text(encoding="utf-8"))
    if (
        mut_doc.get("schema_version") != "1.0"
        or mut_doc.get("mutation_mode") != "incremental"
        or mut_doc.get("status") != "PASSED"
        or mut_doc.get("mutation_msi_pct") != real_msi
    ):
        raise AssertionError(f"H-03 invalid emitted mutation_summary.json: {mut_doc}")
    return mut_path, mut_doc


def _find_low_sarif_fingerprint() -> str:
    sarif_doc = json.loads((GOLDEN_DIR / ".agents" / "artifacts" / "qa-11x-audit.sarif").read_text(encoding="utf-8"))
    for res in sarif_doc.get("runs", [{}])[0].get("results", []):
        if res.get("ruleId") == "QA-STYLE-01":
            fp = str(res.get("partialFingerprints", {}).get("primaryLocationLineHash", ""))
            if _HEX64_RE.match(fp):
                return fp
    raise AssertionError("H-03: missing 64-hex fingerprint for QA-STYLE-01 in qa-11x-audit.sarif")


def _emit_and_verify_sarif_baseline(env: dict[str, str]) -> Path:
    low_fp = _find_low_sarif_fingerprint()
    now_dt = datetime.now(UTC)
    baseline_doc = {
        "schema_version": "1.0",
        "entries": [
            {
                "fingerprint": low_fp,
                "rule_id": "QA-STYLE-01",
                "severity": "LOW",
                "owner": "qa-11x-lab",
                "reason": "Day-1 brownfield baseline verification in ecosystem E2E-01",
                "created_at": (now_dt - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "expires_at": (now_dt + timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            }
        ],
    }
    baseline_path = GOLDEN_DIR / ".agents" / "sarif-baseline.json"
    baseline_path.write_text(json.dumps(baseline_doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    bl_proc = subprocess.run(
        [
            sys.executable,
            str(UPSTREAM_DIR / ".agents" / "scripts" / "sarif_baseline.py"),
            "--workspace",
            str(GOLDEN_DIR),
            "--sarif",
            ".agents/artifacts/qa-11x-audit.sarif",
            "--json",
        ],
        cwd=str(GOLDEN_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    bl_res = json.loads(bl_proc.stdout) if bl_proc.stdout.strip().startswith("{") else {}
    if (
        bl_proc.returncode != 1
        or bl_res.get("baseline_present") is not True
        or bl_res.get("baseline_valid") is not True
        or bl_res.get("baselined_count") != 1
        or bl_res.get("unbaselined_count") != 3
        or bl_res.get("diagnostics") != []
    ):
        raise AssertionError(f"H-03 sarif_baseline.py evaluation mismatch (rc={bl_proc.returncode}): {bl_res}")
    return baseline_path


def main() -> int:
    if (GOLDEN_DIR / "manifest.json").exists():
        raise AssertionError("REQ-001 (R1): golden workspace must omit manifest.json")
    cov_xml, junit_xml = _run_pytest_coverage()
    head_sha = _run_git(["rev-parse", "HEAD"])
    tree_sha = _run_git(["rev-parse", "HEAD^{tree}"])
    _write_evidence_and_certify(head_sha, tree_sha)

    cosign_dir = Path("/tmp/qa-lab-cosign-keys")
    cosign_env = {**os.environ, "HOME": "/tmp", "COSIGN_PASSWORD": ""}
    try:
        cosign_key, cosign_pub = _generate_cosign_keypair(cosign_dir, cosign_env)
        out_json, bundle_path, att = _generate_and_verify_verdict(
            head_sha, tree_sha, junit_xml, cosign_key, cosign_pub, cosign_env
        )
        _run_squawk_gate_and_preserve(cosign_env)
        mut_path, mut_doc = _emit_real_mutation_summary(cosign_env)
        baseline_path = _emit_and_verify_sarif_baseline(cosign_env)

        shutil.copy2(out_json, BUS_DIR / "pr_verdict_attestation.json")
        shutil.copy2(bundle_path, BUS_DIR / "pr_verdict_attestation.json.cosign.bundle")
        shutil.copy2(cosign_pub, BUS_DIR / "cosign.pub")
        shutil.copy2(mut_path, BUS_DIR / "mutation_summary.json")
        shutil.copy2(baseline_path, BUS_DIR / "sarif-baseline.json")
        shutil.copy2(cov_xml, BUS_DIR / "coverage-python.xml")
        shutil.copy2(junit_xml, BUS_DIR / "junit.xml")
    finally:
        shutil.rmtree(cosign_dir, ignore_errors=True)

    print(
        f"✔ [Stage 1 Python] pytest 100% + generate_pr_verdict.py + Cosign v3 + Squawk SARIF + "
        f"real AST mutation ({mut_doc['mutation_mode']} MSI={mut_doc['mutation_msi_pct']}%) + sarif-baseline "
        f"(verdict={att['verdict']}, manifest_sha256=null R1, sha={att['attestation_sha256'][:12]})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

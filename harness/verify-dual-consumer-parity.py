#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Opt-in dual-consumer parity smoke (no PYTHONPATH injection, incl. H-02 boundaries.json)."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

UPSTREAM = Path(os.environ.get("QA11X_UPSTREAM_DIR", "/upstream")).resolve()
SANDBOX = Path(os.environ.get("QA11X_SANDBOX_DIR", "/tmp/qa-11x-sandbox")).resolve()
SCRIPTS = UPSTREAM / ".agents" / "scripts"
MCP_CLI = UPSTREAM / "mcp-server" / "dist" / "index.js"
S12 = "12-polyglot-security-parity-and-debt"
S13 = "13-compliant-polyglot-stacks"
S19 = "19-v318-sdd-conformance-and-living-roadmap"
S20 = "20-compliant-v318-sdd-and-living-roadmap"
S21 = "21-v319-unicode-ci-rls-rsc-and-mobile"
S22 = "22-compliant-v319-asvs5-polyglot-and-mobile"

CASES: tuple[tuple[str, str, str, bool], ...] = (
    ("lint_wf:21-neg", "lint_workflows.py", f"{S21}/unicode-mcp-and-ci-trap", False),
    (
        "lint_wf:22-pos",
        "lint_workflows.py",
        f"{S22}/asvs5-web-pg17-and-ci-service",
        True,
    ),
    ("orm:12-neg", "verify_alembic_orm_parity.py", f"{S12}/django-drf-parity", False),
    ("orm:13-dotnet", "verify_alembic_orm_parity.py", f"{S13}/dotnet-service", True),
    ("orm:13-java", "verify_alembic_orm_parity.py", f"{S13}/java-service", True),
    ("orm:13-rust", "verify_alembic_orm_parity.py", f"{S13}/rust-service", True),
    (
        "spec:19-neg",
        "verify_spec_conformance.py",
        f"{S19}/sdd-approved-drift-trap",
        False,
    ),
    ("spec:20-pos", "verify_spec_conformance.py", f"{S20}/sdd-approved-service", True),
    (
        "road:19-neg",
        "verify_roadmap_consistency.py",
        f"{S19}/living-roadmap-ungraduated-trap",
        False,
    ),
    (
        "road:20-pos",
        "verify_roadmap_consistency.py",
        f"{S20}/sdd-approved-service",
        True,
    ),
)

BOUNDARY_CASES: tuple[tuple[str, bool, dict[str, Any]], ...] = (
    (
        "legacy-from-to",
        False,
        {
            "rules_sets": [
                {
                    "kind": "forbidden",
                    "rules": [
                        {
                            "from": "src/domain",
                            "to": "src/api",
                            "reason": "Legacy from/to keys must fail closed",
                        }
                    ],
                }
            ]
        },
    ),
    (
        "zero-node-layer",
        False,
        {
            "rules_sets": [
                {
                    "kind": "layers",
                    "root": "src",
                    "layers": ["api", "domain", "phantom_missing_layer"],
                }
            ]
        },
    ),
    (
        "valid-canonical",
        True,
        {
            "rules_sets": [
                {
                    "kind": "layers",
                    "root": "src",
                    "layers": ["api", "domain"],
                },
                {
                    "kind": "forbidden",
                    "rules": [
                        {
                            "source": "src/domain",
                            "forbidden": ["src/api"],
                        }
                    ],
                },
            ]
        },
    ),
)

_SYNTHETIC_GRAPH: dict[str, Any] = {
    "directed": True,
    "nodes": [
        {"id": "api_handler", "label": "handle_request", "source_file": "src/api/handler.py"},
        {"id": "domain_logic", "label": "compute_total", "source_file": "src/domain/logic.py"},
    ],
    "links": [
        {"source": "api_handler", "target": "domain_logic", "relation": "calls"},
    ],
}

_SYNTHETIC_CONFIG: dict[str, Any] = {
    "schemaVersion": 3,
    "tier": "standard",
    "tierConfirmedByUser": True,
    "lang": "en",
    "stacks": ["python"],
}


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def _seed_boundary_workspace(case_dir: Path, boundaries_doc: dict[str, Any]) -> None:
    (case_dir / "src" / "api").mkdir(parents=True, exist_ok=True)
    (case_dir / "src" / "domain").mkdir(parents=True, exist_ok=True)
    (case_dir / "src" / "api" / "handler.py").write_text(
        "def handle_request(amount: int) -> int:\n    return amount + 1\n",
        encoding="utf-8",
    )
    (case_dir / "src" / "domain" / "logic.py").write_text(
        "def compute_total(amount: int) -> int:\n    return amount * 2\n",
        encoding="utf-8",
    )
    (case_dir / "CHANGELOG.md").write_text(
        "# Changelog\n\n## [Unreleased]\n\n- Synthetic boundary parity fixture.\n",
        encoding="utf-8",
    )
    (case_dir / "TESTING.md").write_text("# Testing\n\nSynthetic fixture.\n", encoding="utf-8")
    (case_dir / "SECURITY.md").write_text("# Security\n\nSynthetic fixture.\n", encoding="utf-8")
    _write_json(case_dir / ".qa-11x.json", _SYNTHETIC_CONFIG)
    _write_json(case_dir / "graphify-out" / "graph.json", _SYNTHETIC_GRAPH)
    _write_json(case_dir / ".agents" / "boundaries.json", boundaries_doc)


def _check_find_test_polluter(clean_env: dict[str, str]) -> list[str]:
    failures: list[str] = []
    script = str(SCRIPTS / "find_test_polluter.py")
    tmp_dir = Path(tempfile.mkdtemp(prefix="qa11x-polluter-", dir=str(SANDBOX)))
    try:
        for i in range(1, 5):
            body = "from pathlib import Path\n" + (
                "Path('leaked.tmp').write_text('x')\n" if i == 3 else "pass\n"
            )
            (tmp_dir / f"test_{i}.py").write_text(body, encoding="utf-8")
        runner = (
            f"{sys.executable} -c \"import runpy,sys; "
            '[runpy.run_path(p) for p in sys.argv[1:]]" {tests}'
        )
        proc = subprocess.run(
            [
                sys.executable,
                script,
                "--root",
                str(tmp_dir),
                "--artifact",
                "leaked.tmp",
                "--glob",
                "test_*.py",
                "--cmd-template",
                runner,
                "--clean-between-runs",
                "--json",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        data = json.loads(proc.stdout) if proc.stdout.strip().startswith("{") else {}
        ok = proc.returncode == 1 and data.get("status") == "FOUND" and data.get("polluter") == "test_3.py"
        print(f"{'PASS' if ok else 'FAIL':5s} {'polluter:m42-bin':24s} rc={proc.returncode} polluter={data.get('polluter')}")
        if not ok:
            failures.append(f"polluter:m42-bin: rc={proc.returncode} {proc.stdout} {proc.stderr}")
        trav = subprocess.run(
            [
                sys.executable,
                script,
                "--root",
                str(tmp_dir),
                "--artifact",
                "../escape.tmp",
                "--glob",
                "test_*.py",
                "--json",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        ok_t = trav.returncode == 2 and "SEC-PATH-01" in trav.stdout
        print(f"{'PASS' if ok_t else 'FAIL':5s} {'polluter:sec-path':24s} rc={trav.returncode} expected=2")
        if not ok_t:
            failures.append(f"polluter:sec-path: rc={trav.returncode} {trav.stdout} {trav.stderr}")
        # v1.6.0 REQ-002: verify --victim O(log N) in-memory/DB pollution mode
        (tmp_dir / "test_victim.py").write_text(
            "from pathlib import Path\nassert not Path('mem_dirty.flag').exists()\n",
            encoding="utf-8",
        )
        (tmp_dir / "test_2.py").write_text(
            "from pathlib import Path\nPath('mem_dirty.flag').write_text('1')\n",
            encoding="utf-8",
        )
        victim_runner = (
            f"{sys.executable} -c \"import pathlib,runpy,sys; "
            "p=pathlib.Path('mem_dirty.flag'); p.unlink(missing_ok=True); "
            '[runpy.run_path(f) for f in sys.argv[1:]]" {tests}'
        )
        vic = subprocess.run(
            [
                sys.executable,
                script,
                "--root",
                str(tmp_dir),
                "--victim",
                "test_victim.py",
                "--glob",
                "test_*.py",
                "--cmd-template",
                victim_runner,
                "--json",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        vic_data = json.loads(vic.stdout) if vic.stdout.strip().startswith("{") else {}
        ok_v = vic.returncode == 1 and vic_data.get("status") == "FOUND" and vic_data.get("polluter") == "test_2.py"
        print(f"{'PASS' if ok_v else 'FAIL':5s} {'polluter:victim-bin':24s} rc={vic.returncode} polluter={vic_data.get('polluter')}")
        if not ok_v:
            failures.append(f"polluter:victim-bin: rc={vic.returncode} {vic.stdout} {vic.stderr}")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
    return failures


def _check_convergence_behavioral(clean_env: dict[str, str]) -> tuple[list[str], int]:
    """REQ-002: behavioral smoke of convergence_loop_ctl.py (override_poc, attestation, breaker-42)."""
    failures: list[str] = []
    script = str(SCRIPTS / "convergence_loop_ctl.py")
    tmp_dir = Path(tempfile.mkdtemp(prefix="qa11x-conv-", dir=str(SANDBOX)))
    checks = 0
    try:
        subprocess.run(["git", "init", "-q"], cwd=tmp_dir, check=True)
        subprocess.run(["git", "config", "user.email", "lab@qa11x.local"], cwd=tmp_dir, check=True)
        subprocess.run(["git", "config", "user.name", "QA11X Lab"], cwd=tmp_dir, check=True)
        (tmp_dir / "README.md").write_text("# Conv\n", encoding="utf-8")
        subprocess.run(["git", "add", "."], cwd=tmp_dir, check=True)
        subprocess.run(["git", "commit", "-q", "-m", "init"], cwd=tmp_dir, check=True)

        p_init = subprocess.run(
            [sys.executable, script, "init", "--workspace", str(tmp_dir), "--run-id", "lab-r1", "--json"],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        checks += 1
        ok_i = p_init.returncode == 0
        print(f"{'PASS' if ok_i else 'FAIL':5s} {'conv:init':24s} rc={p_init.returncode}")
        if not ok_i:
            failures.append(f"conv:init: rc={p_init.returncode} {p_init.stdout} {p_init.stderr}")

        p_bad_poc = subprocess.run(
            [
                sys.executable,
                script,
                "record-decision",
                "--workspace",
                str(tmp_dir),
                "--topic-key",
                "t-1",
                "--category",
                "DESIGN_TRADEOFF",
                "--decision",
                "Use A",
                "--rationale",
                "Benchmarked choice",
                "--resolver",
                "human",
                "--override-poc",
                "ok",
                "--json",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        checks += 1
        ok_p = p_bad_poc.returncode == 2
        print(f"{'PASS' if ok_p else 'FAIL':5s} {'conv:override-poc':24s} rc={p_bad_poc.returncode} expected=2")
        if not ok_p:
            failures.append(f"conv:override-poc: rc={p_bad_poc.returncode} {p_bad_poc.stdout}")

        p_no_att = subprocess.run(
            [
                sys.executable,
                script,
                "record-decision",
                "--workspace",
                str(tmp_dir),
                "--topic-key",
                "sec-1",
                "--category",
                "SECURITY_CRITICAL_WAIVER",
                "--decision",
                "Keep TLS",
                "--rationale",
                "Required control",
                "--resolver",
                "human",
                "--json",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        checks += 1
        ok_a = p_no_att.returncode == 2
        print(f"{'PASS' if ok_a else 'FAIL':5s} {'conv:human-attest':24s} rc={p_no_att.returncode} expected=2")
        if not ok_a:
            failures.append(f"conv:human-attest: rc={p_no_att.returncode} {p_no_att.stdout}")

        p_ok_dec = subprocess.run(
            [
                sys.executable,
                script,
                "record-decision",
                "--workspace",
                str(tmp_dir),
                "--topic-key",
                "sec-1",
                "--category",
                "SECURITY_CRITICAL_WAIVER",
                "--decision",
                "Keep TLS",
                "--rationale",
                "Required control",
                "--resolver",
                "human",
                "--human-attestation",
                "sec-lead-2026-approved",
                "--override-poc",
                "pytest tests/test_tls.py PASSED (sha deadbeef)",
                "--json",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        checks += 1
        ok_d = p_ok_dec.returncode == 0
        print(f"{'PASS' if ok_d else 'FAIL':5s} {'conv:record-valid':24s} rc={p_ok_dec.returncode}")
        if not ok_d:
            failures.append(f"conv:record-valid: rc={p_ok_dec.returncode} {p_ok_dec.stdout} {p_ok_dec.stderr}")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
    return failures, checks


def _check_curia_behavioral(clean_env: dict[str, str]) -> tuple[list[str], int]:
    """REQ-002: behavioral smoke of curia_tally.py (IRV consensus, tie rc=10, veto, tamper rc=2)."""
    failures: list[str] = []
    script = str(SCRIPTS / "curia_tally.py")
    tmp_dir = Path(tempfile.mkdtemp(prefix="qa11x-curia-", dir=str(SANDBOX)))
    checks = 0
    try:
        dilemma = {
            "schema_version": "1.0",
            "kind": "request",
            "payload": {
                "topic_key": "arch.cache",
                "category": "DESIGN_TRADEOFF",
                "round_number": 1,
                "summary": "Pick deterministic offline cache.",
                "options": [
                    {"id": "opt_a", "title": "Option A", "pros": ["Fast"], "cons": ["RAM"], "breaking": False},
                    {"id": "opt_b", "title": "Option B", "pros": ["Small"], "cons": ["Disk"], "breaking": False},
                ],
                "evidence": "src/cache.py:L10",
                "spec_refs": ["REQ-002"],
                "roadmap_refs": ["M52"],
                "affected_files": ["src/cache.py"],
                "requires_human_only": False,
            },
        }
        (tmp_dir / "dilemma.json").write_text(json.dumps(dilemma), encoding="utf-8")
        p_prep = subprocess.run(
            [
                sys.executable,
                script,
                "prepare-docket",
                "--workspace",
                str(tmp_dir),
                "--session-id",
                "lab-curia-1",
                "--input",
                "dilemma.json",
                "--panel-size",
                "3",
                "--subagent-capable",
                "true",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        checks += 1
        sess_dir = tmp_dir / ".agents" / ".cache" / "curia" / "lab-curia-1"
        docket = json.loads((sess_dir / "docket.json").read_text(encoding="utf-8")) if p_prep.returncode == 0 else {}
        docket_sha = str(docket.get("docket_sha256", ""))
        ok_prep = p_prep.returncode == 0 and len(docket_sha) == 64
        print(f"{'PASS' if ok_prep else 'FAIL':5s} {'curia:prepare-docket':24s} rc={p_prep.returncode}")
        if not ok_prep:
            failures.append(f"curia:prepare-docket: rc={p_prep.returncode} {p_prep.stdout} {p_prep.stderr}")
            return failures, checks

        seats = [s["seat_id"] if isinstance(s, dict) else str(s) for s in docket.get("seats", [])]
        opt_ids = [o["id"] for o in docket["dilemmas"][0]["options"]]
        ballots_doc = {
            "panel_size": 3,
            "ballots": [
                {
                    "seat_id": seat,
                    "rank_order": [opt_ids[0], opt_ids[1]],
                    "confidence": 0.9,
                    "evidence_refs": ["src/cache.py:L10"],
                    "strongest_counterargument": "Alternative is simpler.",
                    "rationale": "Deterministic choice.",
                    "blocking_objection": None,
                }
                for seat in seats
            ],
        }
        (tmp_dir / "ballots.json").write_text(json.dumps(ballots_doc), encoding="utf-8")
        p_tally = subprocess.run(
            [
                sys.executable,
                script,
                "tally",
                "--workspace",
                str(tmp_dir),
                "--session-id",
                "lab-curia-1",
                "--ballots",
                "ballots.json",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        checks += 1
        verdict_path = sess_dir / "verdict.json"
        verdict = json.loads(verdict_path.read_text(encoding="utf-8")) if verdict_path.is_file() else {}
        ok_tally = p_tally.returncode == 0 and len(str(verdict.get("session_integrity_sha256", ""))) == 64
        print(f"{'PASS' if ok_tally else 'FAIL':5s} {'curia:tally-irv':24s} rc={p_tally.returncode} status={verdict.get('status')}")
        if not ok_tally:
            failures.append(f"curia:tally-irv: rc={p_tally.returncode} {p_tally.stdout} {p_tally.stderr}")

        # Tamper verdict -> export-ledger must fail closed (rc=2)
        verdict["decision"] = "Tampered unauthorized decision"
        verdict_path.write_text(json.dumps(verdict), encoding="utf-8")
        p_tamper = subprocess.run(
            [
                sys.executable,
                script,
                "export-ledger",
                "--workspace",
                str(tmp_dir),
                "--session-id",
                "lab-curia-1",
                "--output",
                "ledger.json",
            ],
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        checks += 1
        ok_tamp = p_tamper.returncode == 2
        print(f"{'PASS' if ok_tamp else 'FAIL':5s} {'curia:tamper-reject':24s} rc={p_tamper.returncode} expected=2")
        if not ok_tamp:
            failures.append(f"curia:tamper-reject: rc={p_tamper.returncode} {p_tamper.stdout}")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
    return failures, checks


def _run_py_boundary_case(
    name: str, case_dir: Path, expect_ok: bool, clean_env: dict[str, str]
) -> tuple[dict[str, Any], list[str]]:
    cmd = [
        sys.executable,
        str(SCRIPTS / "verify_topological_health.py"),
        "--workspace",
        str(case_dir),
    ]
    proc = subprocess.run(cmd, env=clean_env, capture_output=True, text=True, check=False)
    py_passed = proc.returncode == 0
    ok = py_passed is expect_ok
    label = f"bounds-py:{name}"
    exp = "0" if expect_ok else "!=0"
    print(f"{'PASS' if ok else 'FAIL':5s} {label:24s} rc={proc.returncode} expected={exp}")
    record = {
        "name": name,
        "rel_dir": name,
        "expect_ok": expect_ok,
        "python_passed": py_passed,
        "python_rc": proc.returncode,
    }
    if ok:
        return record, []
    detail = f"{proc.stdout.strip()} {proc.stderr.strip()}".strip()
    return record, [f"{label}: rc={proc.returncode} {detail}"]


def _evaluate_ts_certify_payload(
    proc: subprocess.CompletedProcess[str], expect_ok: bool
) -> tuple[bool, bool, str]:
    raw = proc.stdout.strip()
    parsed = json.loads(raw) if raw.startswith("{") else {}
    certify = parsed.get("certify", {}) if isinstance(parsed, dict) else {}
    statuses = certify.get("check_statuses", {}) if isinstance(certify, dict) else {}
    ast_status = str(statuses.get("ast_topology_clean", "MISSING"))
    gate_passed = certify.get("gate_passed") is True
    ts_passed = proc.returncode == 0 and gate_passed and ast_status == "PASSED"
    if expect_ok:
        return ts_passed, ts_passed, ast_status
    rejected = proc.returncode != 0 and certify.get("gate_passed") is False and ast_status == "FAILED"
    return rejected, ts_passed, ast_status


def _run_ts_boundary_case(
    node_bin: str,
    fixtures_root: Path,
    record: dict[str, Any],
    clean_env: dict[str, str],
) -> list[str]:
    name = str(record["name"])
    expect_ok = bool(record["expect_ok"])
    case_dir = fixtures_root / str(record["rel_dir"])
    ts_env = {
        **clean_env,
        "HOME": "/tmp",
        "QA_BLUEPRINTS_LOCAL_PATH": str(UPSTREAM),
        "QA11X_WORKSPACE_ROOTS": str(fixtures_root),
    }
    cmd = [
        node_bin,
        str(MCP_CLI),
        "certify",
        "--dir",
        str(case_dir),
        "--offline",
        "--no-require-lint-evidence",
        "--no-require-unit-evidence",
        "--json",
    ]
    proc = subprocess.run(cmd, env=ts_env, capture_output=True, text=True, check=False)
    ok_exp, ts_passed, ast_status = _evaluate_ts_certify_payload(proc, expect_ok)
    parity_ok = ts_passed is bool(record["python_passed"])
    ok = ok_exp and parity_ok
    label = f"bounds-ts:{name}"
    print(f"{'PASS' if ok else 'FAIL':5s} {label:24s} rc={proc.returncode} ast={ast_status} parity={parity_ok}")
    if ok:
        return []
    detail = f"{proc.stdout.strip()} {proc.stderr.strip()}".strip()
    return [f"{label}: rc={proc.returncode} ast={ast_status} parity={parity_ok} {detail}"]


def _run_inline_ts_checks(
    fixtures_root: Path,
    records: list[dict[str, Any]],
    clean_env: dict[str, str],
    node_bin_arg: str | None,
) -> tuple[list[str], int]:
    node_bin = node_bin_arg or shutil.which("node")
    if not node_bin or not MCP_CLI.is_file():
        return [
            (
                "bounds-ts:unavailable: node binary or compiled mcp-server/dist/index.js not found; "
                "run via ./harness/run-lab.sh dual-consumer or pass --emit-boundaries-fixtures"
            )
        ], 0
    failures: list[str] = []
    for record in records:
        failures.extend(_run_ts_boundary_case(node_bin, fixtures_root, record, clean_env))
    return failures, len(records)


def _prepare_fixtures_root(emit_dir: Path | None) -> Path:
    if emit_dir is None:
        return Path(tempfile.mkdtemp(prefix="qa11x-bounds-", dir=str(SANDBOX)))
    if emit_dir.exists():
        shutil.rmtree(emit_dir)
    emit_dir.mkdir(parents=True, exist_ok=True)
    return emit_dir


def _check_boundaries_parity(
    clean_env: dict[str, str],
    emit_dir: Path | None,
    node_bin_arg: str | None,
) -> tuple[list[str], int]:
    fixtures_root = _prepare_fixtures_root(emit_dir)
    failures: list[str] = []
    records: list[dict[str, Any]] = []
    ts_count = 0
    try:
        for name, expect_ok, boundaries_doc in BOUNDARY_CASES:
            case_dir = fixtures_root / name
            _seed_boundary_workspace(case_dir, boundaries_doc)
            rec, errs = _run_py_boundary_case(name, case_dir, expect_ok, clean_env)
            records.append(rec)
            failures.extend(errs)
        if emit_dir is not None:
            _write_json(fixtures_root / "python-outcomes.json", {"cases": records})
        else:
            ts_errs, ts_count = _run_inline_ts_checks(
                fixtures_root, records, clean_env, node_bin_arg
            )
            failures.extend(ts_errs)
    finally:
        if emit_dir is None:
            shutil.rmtree(fixtures_root, ignore_errors=True)
    return failures, len(records) + ts_count


def _run_scenario_cases(clean_env: dict[str, str]) -> list[str]:
    failures: list[str] = []
    for label, script_name, rel_ws, expect_ok in CASES:
        ws_arg = str(SANDBOX / rel_ws)
        cmd = [sys.executable, str(SCRIPTS / script_name), "--workspace", ws_arg]
        proc = subprocess.run(cmd, env=clean_env, capture_output=True, text=True, check=False)
        ok = (proc.returncode == 0) if expect_ok else (proc.returncode != 0)
        exp = "0" if expect_ok else "!=0"
        print(f"{'PASS' if ok else 'FAIL':5s} {label:24s} rc={proc.returncode} expected={exp}")
        if not ok:
            detail = f"{proc.stdout.strip()} {proc.stderr.strip()}".strip()
            failures.append(f"{label}: rc={proc.returncode} {detail}")
    return failures


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Dual-Consumer Python/TS parity verifier without PYTHONPATH."
    )
    parser.add_argument(
        "--emit-boundaries-fixtures",
        type=Path,
        default=None,
        help="Write H-02 boundary fixtures + python-outcomes.json for sequential Node container verification.",
    )
    parser.add_argument(
        "--node-bin",
        default=None,
        help="Optional explicit path to node binary for inline TypeScript certify-gate verification.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    clean_env = {k: v for k, v in os.environ.items() if k != "PYTHONPATH"}
    failures = _run_scenario_cases(clean_env)
    failures.extend(_check_find_test_polluter(clean_env))
    conv_failures, conv_count = _check_convergence_behavioral(clean_env)
    failures.extend(conv_failures)
    curia_failures, curia_count = _check_curia_behavioral(clean_env)
    failures.extend(curia_failures)
    bound_failures, bound_count = _check_boundaries_parity(
        clean_env, args.emit_boundaries_fixtures, args.node_bin
    )
    failures.extend(bound_failures)
    if failures:
        print("\n".join(failures), file=sys.stderr)
        return 1
    total = len(CASES) + 3 + conv_count + curia_count + bound_count
    mode = "python+fixtures-emitted" if args.emit_boundaries_fixtures else "python+ts-inline"
    print(f"\nPASS  dual-consumer  checks={total}/{total} ({mode}, no PYTHONPATH)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

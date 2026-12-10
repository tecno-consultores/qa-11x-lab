#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Opt-in dual-consumer Python parity smoke (no PYTHONPATH injection)."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

UPSTREAM = Path(os.environ.get("QA11X_UPSTREAM_DIR", "/upstream")).resolve()
SANDBOX = Path(os.environ.get("QA11X_SANDBOX_DIR", "/tmp/qa-11x-sandbox")).resolve()
SCRIPTS = UPSTREAM / ".agents" / "scripts"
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


def main() -> int:
    clean_env = {k: v for k, v in os.environ.items() if k != "PYTHONPATH"}
    failures: list[str] = []
    for label, script_name, rel_ws, expect_ok in CASES:
        ws_arg = str(SANDBOX / rel_ws)
        cmd = [sys.executable, str(SCRIPTS / script_name), "--workspace", ws_arg]
        proc = subprocess.run(
            cmd, env=clean_env, capture_output=True, text=True, check=False
        )
        ok = (proc.returncode == 0) if expect_ok else (proc.returncode != 0)
        tag = "PASS" if ok else "FAIL"
        exp = "0" if expect_ok else "!=0"
        print(f"{tag:5s} {label:18s} rc={proc.returncode} expected={exp}")
        if not ok:
            detail = f"{proc.stdout.strip()} {proc.stderr.strip()}".strip()
            failures.append(f"{label}: rc={proc.returncode} {detail}")
    if failures:
        print("\n".join(failures), file=sys.stderr)
        return 1
    print(f"\nPASS  dual-consumer  checks={len(CASES)}/{len(CASES)} (no PYTHONPATH)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

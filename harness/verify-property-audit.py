#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Opt-in Property-Based & Differential Audit (Python side): _bash_lexer, sarif_baseline, pg migrations."""

from __future__ import annotations

import os
import random
import shutil
import sys
import tempfile
from datetime import UTC, datetime
from pathlib import Path

UPSTREAM = Path(os.environ.get("QA11X_UPSTREAM_DIR", "/upstream")).resolve()
SCRIPTS = UPSTREAM / ".agents" / "scripts"
sys.path.insert(0, str(SCRIPTS))

import _bash_lexer as bash_lexer
import find_test_polluter as polluter
import sarif_baseline
import verify_pg_migration_safety as pg_mig


def _verify_bash_lexer_properties(rng: random.Random) -> int:
    tokens = ["echo", "pytest", "--cov=src", "foo", "bar", "hello world", "a=1"]
    for i in range(50):
        parts = [rng.choice(tokens) for _ in range(rng.randint(2, 5))]
        cmd = " ".join(f'"{p}"' if " " in p else p for p in parts)
        marker = f"EOF_{i}"
        lines = [
            f"cat <<'{marker}' >/dev/null",
            f"body line {i} # not a command",
            f"second line {cmd}",
            marker,
            f"{cmd} # trailing comment",
        ]
        info_a = bash_lexer.scan_sh_non_traceable_info(lines)
        info_b = bash_lexer.scan_sh_non_traceable_info(lines)
        assert info_a == info_b, "scan_sh_non_traceable_info must be deterministic"
        cont = bash_lexer.compute_kcov_sq_and_heredoc_continuations(lines)
        assert 2 in cont and 3 in cont, f"Heredoc body lines must be marked continuations: {cont}"
    return 50


def _verify_diff_traversal_and_baseline_properties() -> int:
    tmp = Path(tempfile.mkdtemp(prefix="qa-prop-py-"))
    try:
        # Differential parity with TS: identical traversal payloads rejected fail-closed
        for bad in ("../etc/passwd", "a/../../escape", "sub/../../../root/.ssh/id_rsa", "null\x00byte/file.txt"):
            rejected = False
            try:
                polluter.validate_confined_relative_path(tmp, bad, "artifact")
            except ValueError:
                rejected = True
            assert rejected, f"Python confinement failed to reject traversal: {bad!r}"

        # Metamorphic: forbidden security rules can NEVER be baselined regardless of future expiry
        ws = tmp / "ws"
        ws.mkdir()
        for rule_id in ("SEC-12", "SEC-13", "SEC-17", "SEC-CI-INJECT-01", "SEC-FAIL-CLOSED-HTTP"):
            sarif_p = ws / "audit.sarif"
            sarif_p.write_text(
                '{"version":"2.1.0","runs":[{"tool":{"driver":{"name":"qa-11x"}},'
                f'"results":[{{"ruleId":"{rule_id}","level":"error","message":{{"text":"x"}},'
                '"partialFingerprints":{"primaryLocationLineHash":"' + "a" * 64 + '"}}]}]}',
                encoding="utf-8",
            )
            (ws / ".agents").mkdir(exist_ok=True)
            (ws / ".agents" / "sarif-baseline.json").write_text(
                f'{{"schema_version":"1.0","entries":[{{"rule_id":"{rule_id}","file":"a.py",'
                f'"fingerprint":"{"a" * 64}","expires_at":"2028-01-01"}}]}}',
                encoding="utf-8",
            )
            res = sarif_baseline.evaluate_sarif_baseline(
                ws, ["audit.sarif"], now_utc=datetime(2026, 12, 29, tzinfo=UTC)
            )
            assert not res.baseline_valid, f"Forbidden rule {rule_id} unexpectedly baselined"

        # Alembic AST property: empty downgrade without pragma always flags HIGH
        mig = ws / "001_m.py"
        mig.write_text("def upgrade():\n    pass\ndef downgrade():\n    pass\n", encoding="utf-8")
        findings = pg_mig._inspect_alembic_ast(mig, "001_m.py", ws, squawk_bin="squawk", config_path=None)
        assert any(f.rule_id == "missing-downgrade-implementation" for f in findings)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return 10


def main() -> int:
    rng = random.Random(20261229)
    lex_n = _verify_bash_lexer_properties(rng)
    sec_n = _verify_diff_traversal_and_baseline_properties()
    print(f"PASS  property-audit(Py)  lexer_seeds={lex_n}, diff_security_props={sec_n}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

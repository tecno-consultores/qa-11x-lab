# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Unit tests covering all 12 Python harness modules in qa-11x-lab (CON-05)."""

from __future__ import annotations

import ast
from pathlib import Path

LAB_ROOT = Path(__file__).resolve().parents[2]
HARNESS_DIR = LAB_ROOT / "harness"


def _collect_harness_py_files() -> list[Path]:
    return sorted(HARNESS_DIR.rglob("*.py"))


def test_all_harness_python_modules_compile_and_have_spdx_no_shell_true() -> None:
    """Verify every Python harness module parses cleanly, has SPDX, and forbids shell=True."""
    py_files = _collect_harness_py_files()
    assert len(py_files) >= 9, f"Expected >=9 Python harness files, found {len(py_files)}"

    for py_path in py_files:
        raw = py_path.read_text(encoding="utf-8")
        assert "SPDX-License-Identifier: MIT" in raw[:300], f"Missing SPDX in {py_path}"
        tree = ast.parse(raw, filename=str(py_path))
        for node in ast.walk(tree):
            if isinstance(node, ast.keyword) and node.arg == "shell":
                assert not (
                    isinstance(node.value, ast.Constant) and node.value.value is True
                ), f"Forbidden shell=True in {py_path}"


def test_scenario_22_deterministic_reference_date_contract() -> None:
    """CON-22: Scenario 22 declares deterministic reference_date in expected-findings.json."""
    import json

    sc22 = (
        LAB_ROOT
        / "scenarios"
        / "22-compliant-v319-asvs5-polyglot-and-mobile"
        / "expected-findings.json"
    )
    doc = json.loads(sc22.read_text(encoding="utf-8"))
    assert doc.get("reference_date") == "2026-12-15"


def test_lab_config_declares_all_three_stacks() -> None:
    """CON-05: qa-11x-lab/.qa-11x.json declares node-backend, python, and bash-scripts."""
    import json

    cfg = json.loads((LAB_ROOT / ".qa-11x.json").read_text(encoding="utf-8"))
    assert cfg["tier"] == "enterprise"
    assert set(cfg["stacks"]) >= {"node-backend", "python", "bash-scripts"}
    assert cfg["ruleZeroEphemeralDocker"] is True

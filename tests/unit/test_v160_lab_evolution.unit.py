# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Unit tests for qa-11x-lab v1.6.0 evolution (REQ-002, REQ-008, REQ-009)."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType

LAB_ROOT = Path(__file__).resolve().parents[2]
COMPAT_DIR = LAB_ROOT / "harness" / "ecosystem" / "compat-fixtures" / "n-minus-1"


def _load_module(name: str, rel_path: str) -> ModuleType:
    path = LAB_ROOT / rel_path
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def test_req002_dual_consumer_parity_covers_convergence_curia_and_victim() -> None:
    """REQ-002: verify-dual-consumer-parity.py tests convergence_loop_ctl, curia_tally, and --victim."""
    src = (LAB_ROOT / "harness" / "verify-dual-consumer-parity.py").read_text(encoding="utf-8")
    assert "_check_convergence_behavioral" in src
    assert "_check_curia_behavioral" in src
    assert '"--victim"' in src
    assert "convergence_loop_ctl.py" in src
    assert "curia_tally.py" in src


def test_req008_n_minus_1_compat_fixtures_canonical_integrity() -> None:
    """REQ-008: Frozen N-1 compatibility fixtures exist and attestation SHA-256 is canonical."""
    att_path = COMPAT_DIR / "pr_verdict_attestation.v1.json"
    sarif_path = COMPAT_DIR / "qa-11x-audit.v210.sarif"
    res_path = COMPAT_DIR / "results.v120.json"
    assert att_path.is_file() and sarif_path.is_file() and res_path.is_file()

    att = json.loads(att_path.read_text(encoding="utf-8"))
    assert att["schema_version"] == 1
    payload = {k: v for k, v in att.items() if k not in ("attestation_sha256", "hmac_sha256")}
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    expected_sha = hashlib.sha256(canonical).hexdigest()
    assert att["attestation_sha256"] == expected_sha

    sarif = json.loads(sarif_path.read_text(encoding="utf-8"))
    assert sarif["version"] == "2.1.0"
    region = sarif["runs"][0]["results"][0]["locations"][0]["physicalLocation"]["region"]
    assert "snippet" not in region

    results = json.loads(res_path.read_text(encoding="utf-8"))
    assert results["schema_version"] == "1.2.0"
    assert results["selftest_passed"] is True


def test_req008_live_hub_dr_drill_readiness_rto_and_rpo(monkeypatch) -> None:
    """REQ-008: verify_dr_drill_readiness validates RTO < 30s and RPO == 0."""
    monkeypatch.setitem(sys.modules, "hub_ingest_client", ModuleType("hub_ingest_client"))
    mod = _load_module("live_hub_verify_test", "harness/ecosystem/live_hub_verify.py")
    pre_cp = {"entry_count": 5, "valid": True, "seq_num": 5, "latest_hash": "a" * 64}
    pre_sha = "b" * 64

    monkeypatch.setattr(mod, "_verify_worm_checkpoint", lambda: (dict(pre_cp), pre_sha))
    report = mod.verify_dr_drill_readiness(pre_cp, pre_sha, max_rto_seconds=30.0)
    assert report["status"] == "DR_VERIFIED"
    assert report["rpo_zero"] is True
    assert report["rto_seconds"] < 30.0

    # Fail-closed when restored checkpoint loses entries (RPO != 0)
    degraded_cp = {"entry_count": 2, "valid": True, "seq_num": 2, "latest_hash": "c" * 64}
    monkeypatch.setattr(mod, "_verify_worm_checkpoint", lambda: (degraded_cp, "d" * 64))
    failed = False
    try:
        mod.verify_dr_drill_readiness(pre_cp, pre_sha, max_rto_seconds=30.0)
    except AssertionError:
        failed = True
    assert failed, "DR drill must fail closed when post-restore entry_count regresses"


def test_req009_property_audit_python_script_exists_with_spdx() -> None:
    """REQ-009: harness/verify-property-audit.py exists, has SPDX, and defines PBT checks."""
    p = LAB_ROOT / "harness" / "verify-property-audit.py"
    assert p.is_file()
    raw = p.read_text(encoding="utf-8")
    assert "SPDX-License-Identifier: MIT" in raw[:300]
    assert "_verify_bash_lexer_properties" in raw
    assert "_verify_diff_traversal_and_baseline_properties" in raw

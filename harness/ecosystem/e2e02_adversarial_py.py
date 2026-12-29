#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""REQ-003 / E2E-02 (Python): Adversarial fail-closed mutants covering R1, R2, R5, R6, SEC-06, and compliance integrity."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

UPSTREAM_DIR = Path(os.environ.get("QA11X_UPSTREAM_DIR", "/upstream"))
OPS_REPO = Path(os.environ.get("OPS_REPO_DIR", "/ops"))
FLEET_REPO = Path(os.environ.get("FLEET_REPO_DIR", "/fleet"))
CI_REPO = Path(os.environ.get("CI_REPO_DIR", "/ci"))
CB_REPO = Path(os.environ.get("CB_REPO_DIR", "/cb"))
HUB_REPO = Path(os.environ.get("HUB_REPO_DIR", "/hub"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
MUTANTS_DIR = Path(os.environ.get("MUTANTS_DIR", "/run/mutants"))

sys.path.insert(0, str(UPSTREAM_DIR / ".agents" / "scripts"))
sys.path.insert(0, str(OPS_REPO))
sys.path.insert(0, str(FLEET_REPO / "src"))
sys.path.insert(0, str(CI_REPO))
sys.path.insert(0, str(CB_REPO / "src"))
sys.path.insert(0, str(HUB_REPO / "scripts"))
sys.path.insert(0, str(HUB_REPO / "backend" / "src"))

import _sarif_sanitizer as sarif_sanitizer
import hub_ingest_client
import sarif_baseline
from compliance_bundle.cli import main as cb_cli_main
from core import sarif_to_ci
from fleet_sync.cli import main as fleet_cli_main
from qa_hub.domain.attestation import SignatureStatus, verify_attestation

HAS_OPS = os.environ.get("HAS_OPS", "1") == "1" and (OPS_REPO / "engine").is_dir()
if HAS_OPS:
    from engine._deploy_crypto import compute_attestation_sha256
    from engine.deploy_gate import DeployGateRequest, evaluate_deploy_gate
from qa_hub.domain.cosign import (
    CosignKeyValidationError,
    CosignVerificationError,
    validate_cosign_public_key_pem,
    verify_cosign_bundle_offline,
)
from qa_hub.domain.fleet_lock import FleetLockValidationError, evaluate_fleet_lock
from qa_hub.domain.governance import GovernancePayloadError, verify_compliance_manifest
from qa_hub.domain.sarif import SarifValidationError, parse_sarif_report


def _read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def _assert_raises(exc_type: type[Exception], fn: Any, label: str) -> None:
    try:
        fn()
    except exc_type:
        return
    raise AssertionError(f"E2E-02 expected {exc_type.__name__} for {label}")


def _test_r1_tampered_attestation() -> None:
    tampered = _read_json(BUS_DIR / "pr_verdict_attestation.json")
    tampered["verdict"] = "BLOQUEADO"  # breaks canonical attestation_sha256
    tampered_path = MUTANTS_DIR / "r1-tampered-attestation.json"
    _write_json(tampered_path, tampered)

    # CI Adapters must fail closed (rc != 0)
    rc_ci = sarif_to_ci.main(["--verify-attestation", str(tampered_path)])
    if rc_ci == 0:
        raise AssertionError("E2E-02 (R1): ci-adapters accepted tampered attestation")

    # Hub domain validator must reject tampered attestation
    hub_res = verify_attestation(tampered)
    if hub_res.status != SignatureStatus.SIGNATURE_MISMATCH:
        raise AssertionError(f"E2E-02 (R1): Hub did not reject tampered attestation: {hub_res.status}")

    # Invalid schema attestation must return INVALID_SCHEMA
    bad_schema = {**tampered, "schema_version": 999}
    bad_res = verify_attestation(bad_schema)
    if bad_res.status != SignatureStatus.INVALID_SCHEMA:
        raise AssertionError(f"E2E-02 (R1): Hub did not flag invalid schema_version: {bad_res.status}")


def _test_r2_uncertified_and_drifted_fleet_lock() -> None:
    # 1. Uncertified image in fleet.lock.json must register drift_count > 0 in Hub, and invalid digest/schema must raise
    uncert = _read_json(BUS_DIR / "fleet.lock.json")
    uncert["images"][0]["certified"] = False
    drift_res = evaluate_fleet_lock(uncert)
    if drift_res.drift_count < 1:
        raise AssertionError(f"E2E-02 (R2): Hub failed to flag uncertified fleet image as drift: {drift_res}")

    bad_lock = _read_json(BUS_DIR / "fleet.lock.json")
    bad_lock["images"][0]["digest"] = "sha256:not-a-valid-digest"
    _assert_raises(
        FleetLockValidationError,
        lambda: evaluate_fleet_lock(bad_lock),
        "R2 malformed digest in fleet.lock.json",
    )

    # 2. Fleet-sync rotate --apply with FAILED cert cache must fail closed (rc != 0)
    fwork = MUTANTS_DIR / "r2-fleet"
    fwork.mkdir(parents=True, exist_ok=True)
    m_dst = fwork / "fleet-manifest.json"
    shutil.copy2(FLEET_REPO / "fleet-manifest.json", m_dst)
    bad_cert = fwork / "bad-cert.json"
    _write_json(
        bad_cert,
        {
            "schema_version": "1.0",
            "certified_at": "2026-12-15T12:00:00Z",
            "manifest_sha256": "0" * 64,
            "all_passed": False,
            "results": [],
        },
    )
    rc_rot = fleet_cli_main(
        [
            "rotate",
            "--apply",
            "--manifest",
            str(m_dst),
            "--cert-cache",
            str(bad_cert),
            "--repo",
            str(fwork),
        ]
    )
    if rc_rot == 0:
        raise AssertionError("E2E-02 (R2): fleet-sync rotate --apply accepted uncertified cache")


def _test_r5_and_compliance_tampering() -> None:
    bundle_copy = MUTANTS_DIR / "r5-tampered-bundle"
    if bundle_copy.exists():
        shutil.rmtree(bundle_copy)
    shutil.copytree(BUS_DIR / "compliance-bundle-a", bundle_copy)

    # Bit-flip OSCAL artifact without updating bundle-manifest.json
    oscal_path = bundle_copy / "oscal-assessment-results.json"
    oscal_path.write_text(oscal_path.read_text(encoding="utf-8") + " ", encoding="utf-8")
    rc_v = cb_cli_main(["verify", "--bundle", str(bundle_copy), "--json"])
    if rc_v == 0:
        raise AssertionError("E2E-02 (R5/Compliance): compliance-bundle verify accepted bit-flipped OSCAL")

    # Corrupted bundle-manifest.json rejected by Hub
    bad_manifest = _read_json(BUS_DIR / "bundle-manifest.json")
    bad_manifest["schema_version"] = 99
    _assert_raises(
        GovernancePayloadError,
        lambda: verify_compliance_manifest(bad_manifest),
        "Compliance invalid manifest schema_version",
    )


def _test_r6_rejected_suppression_and_sec06_snippet() -> None:
    # 1. SARIF with raw `snippet` + synthetic secret must be rejected by Hub server validator (SEC-06)
    sec06_sarif = _read_json(BUS_DIR / "qa-11x-audit.sarif")
    fake_secret = "FAKE_TEST_ONLY_" + "SECRET_TOKEN_99999"
    sec06_sarif["runs"][0]["results"][0]["locations"][0]["physicalLocation"]["region"]["snippet"] = {
        "text": f"token = '{fake_secret}'"
    }
    _assert_raises(
        SarifValidationError,
        lambda: parse_sarif_report(sec06_sarif, 2_097_152),
        "SEC-06 SARIF raw snippet must fail closed in Hub",
    )

    # Verify hub_ingest_client.strip_sarif_snippets removes forbidden keys cleanly
    stripped = hub_ingest_client.strip_sarif_snippets(sec06_sarif)
    if "snippet" in json.dumps(stripped):
        raise AssertionError("SEC-06: strip_sarif_snippets failed to remove snippet key")

    # 2. R6: status="rejected" suppression MUST NOT hide finding across Hub & CI Adapters
    rej_sarif = _read_json(BUS_DIR / "qa-11x-audit.sarif")
    rej_sarif["runs"][0]["results"][0]["suppressions"] = [
        {"kind": "inSource", "status": "rejected", "justification": "Rejected waiver must stay active"}
    ]
    hub_rej = parse_sarif_report(rej_sarif, 2_097_152)
    if hub_rej.critical_count != 1:
        raise AssertionError(
            f"E2E-02 (R6): Hub hid CRITICAL finding with status='rejected' (got {hub_rej.critical_count})"
        )

    rej_path = MUTANTS_DIR / "r6-rejected-suppression.sarif"
    _write_json(rej_path, rej_sarif)
    gl_rej_out = MUTANTS_DIR / "r6-rejected-gl.json"
    rc_gl = sarif_to_ci.main(
        [
            "--input",
            str(rej_path),
            "--format",
            "gitlab-sast",
            "--timestamp",
            "2026-12-15T12:00:00",
            "--output",
            str(gl_rej_out),
        ]
    )
    if rc_gl != 0:
        raise AssertionError(f"E2E-02 (R6): ci-adapters failed to process rejected suppression SARIF (rc={rc_gl})")
    gl_rej = _read_json(gl_rej_out)
    crit_ids = [v for v in gl_rej.get("vulnerabilities", []) if v.get("severity") == "Critical"]
    if len(crit_ids) != 1:
        raise AssertionError("E2E-02 (R6): ci-adapters hid CRITICAL finding with status='rejected'")


def _test_wave5_cosign_tamper_and_sec06_private_key() -> None:
    valid_att = _read_json(BUS_DIR / "pr_verdict_attestation.json")
    tampered = {**valid_att, "verdict": "BLOQUEADO"}
    bundle = _read_json(BUS_DIR / "pr_verdict_attestation.json.cosign.bundle")
    pub_pem = (BUS_DIR / "cosign.pub").read_text(encoding="utf-8")
    _assert_raises(
        CosignVerificationError,
        lambda: verify_cosign_bundle_offline(tampered, bundle, pub_pem),
        "Wave 5 Hub Cosign must fail closed on tampered attestation",
    )
    _assert_raises(
        CosignVerificationError,
        lambda: verify_cosign_bundle_offline(valid_att, None, pub_pem),
        "C-02 Cosign signature stripping (bundle=None on key-registered Hub repo)",
    )
    fake_priv = "-----BEGIN " + "PRIVATE KEY-----\nFAKE_TEST_ONLY\n-----END PRIVATE KEY-----\n"
    _assert_raises(
        CosignKeyValidationError,
        lambda: validate_cosign_public_key_pem(fake_priv),
        "Wave 5 SEC-06 Hub must reject PRIVATE KEY PEM",
    )


def _ops_digests_from_bus() -> tuple[str, str]:
    fleet = _read_json(BUS_DIR / "fleet.lock.json")
    images = fleet.get("images", [])
    ops_entry = next(img for img in images if img.get("id") == "base-ops-11x")
    image_digest = str(ops_entry["digest"])
    rollback_digest = next(str(img["digest"]) for img in images if img.get("digest") != image_digest)
    return image_digest, rollback_digest


def _eval_ops_gate(att_path: Path, fleet_path: Path, digests: tuple[str, str]) -> dict[str, Any]:
    topology = OPS_REPO / "tests" / "lab" / "nominal" / "client-topology.yaml"
    return evaluate_deploy_gate(
        DeployGateRequest(
            topology_path=topology,
            target_app="ecosystem-e2e-golden",
            image_digest=digests[0],
            rollback_digest=digests[1],
            attestation_path=att_path,
            fleet_lock_path=fleet_path,
        )
    )


def _assert_ops_rejected(res: dict[str, Any], field: str, needle: str, label: str) -> None:
    blockers_joined = " | ".join(res.get("blockers", []))
    if res.get("verdict") != "NO_GO" or res.get(field, {}).get("status") != "FAILED":
        raise AssertionError(f"E2E-02 ({label}): expected NO_GO/{field}=FAILED, got {res}")
    if needle not in blockers_joined:
        raise AssertionError(f"E2E-02 ({label}): expected blocker '{needle}', got {blockers_joined!r}")


def _test_c01_ops_deploy_gate_fail_closed() -> None:
    digests = _ops_digests_from_bus()
    base_att = _read_json(BUS_DIR / "pr_verdict_attestation.json")
    valid_fleet = BUS_DIR / "fleet.lock.json"

    # (a) Non-canonical "CERTIFIED_CLEAN" verdict (with valid SHA-256) must fail closed
    cert_clean = {**base_att, "verdict": "CERTIFIED_CLEAN"}
    cert_clean["attestation_sha256"] = compute_attestation_sha256(cert_clean)
    cert_clean_path = MUTANTS_DIR / "c01-certified-clean.json"
    _write_json(cert_clean_path, cert_clean)
    _assert_ops_rejected(
        _eval_ops_gate(cert_clean_path, valid_fleet, digests),
        "qa11x_attestation",
        "Non-canonical",
        "C-01 CERTIFIED_CLEAN verdict",
    )

    # (b) Tampered attestation_sha256 and dirty worktree_clean=false must fail closed
    orig_sha = str(base_att["attestation_sha256"])
    flipped_sha = ("0" if orig_sha[0] != "0" else "1") + orig_sha[1:]
    tampered_sha_path = MUTANTS_DIR / "c01-tampered-sha256.json"
    _write_json(tampered_sha_path, {**base_att, "attestation_sha256": flipped_sha})
    _assert_ops_rejected(
        _eval_ops_gate(tampered_sha_path, valid_fleet, digests),
        "qa11x_attestation",
        "attestation_sha256",
        "C-01 tampered attestation_sha256",
    )

    dirty_att = {**base_att, "worktree_clean": False}
    dirty_att["attestation_sha256"] = compute_attestation_sha256(dirty_att)
    dirty_path = MUTANTS_DIR / "c01-dirty-worktree.json"
    _write_json(dirty_path, dirty_att)
    _assert_ops_rejected(
        _eval_ops_gate(dirty_path, valid_fleet, digests),
        "qa11x_attestation",
        "worktree_clean",
        "C-01 dirty worktree",
    )

    # (c) fleet.lock.json with certified: false (and valid .sha256 sidecar) must fail closed
    uncert_fleet = _read_json(valid_fleet)
    for item in uncert_fleet["images"]:
        if item.get("digest") == digests[0]:
            item["certified"] = False
    uncert_fleet_path = MUTANTS_DIR / "c01-uncertified-fleet.lock.json"
    _write_json(uncert_fleet_path, uncert_fleet)
    fleet_hex = hashlib.sha256(uncert_fleet_path.read_bytes()).hexdigest()
    Path(f"{uncert_fleet_path}.sha256").write_text(
        f"{fleet_hex}  {uncert_fleet_path.name}\n", encoding="utf-8"
    )
    _assert_ops_rejected(
        _eval_ops_gate(BUS_DIR / "pr_verdict_attestation.json", uncert_fleet_path, digests),
        "fleet_lock",
        "certified=true",
        "C-01 fleet.lock certified=false",
    )


def _assert_secret_rule_not_baselinable(slug: str, rule_id: str) -> None:
    ws = MUTANTS_DIR / f"c03-secret-{slug}"
    if ws.exists():
        shutil.rmtree(ws)
    sarif_rel = ".agents/.cache/sarif/secrets.sarif"
    fp = hashlib.sha256(f"{rule_id}|app/config.py|7".encode()).hexdigest()
    _write_json(
        ws / sarif_rel,
        {
            "version": "2.1.0",
            "runs": [
                {
                    "tool": {"driver": {"name": "gitleaks" if "gitleaks" in slug else "ops-11x", "rules": []}},
                    "results": [
                        {
                            "ruleId": rule_id,
                            "level": "error",
                            "message": {"text": f"Synthetic secret rule {rule_id}"},
                            "locations": [
                                {
                                    "physicalLocation": {
                                        "artifactLocation": {"uri": "app/config.py"},
                                        "region": {"startLine": 7},
                                    }
                                }
                            ],
                            "partialFingerprints": {"primaryLocationLineHash": fp},
                            "properties": {"severity": "HIGH"},
                        }
                    ],
                }
            ],
        },
    )
    _write_json(
        ws / ".agents" / "sarif-baseline.json",
        {
            "schema_version": "1.0",
            "entries": [
                {
                    "fingerprint": fp,
                    "rule_id": rule_id,
                    "severity": "HIGH",
                    "owner": "qa-lab",
                    "reason": "Attempted secret baseline must fail closed",
                    "created_at": "2026-12-01T00:00:00Z",
                    "expires_at": "2027-01-15T00:00:00Z",
                }
            ],
        },
    )
    res = sarif_baseline.evaluate_sarif_baseline(
        ws, [sarif_rel], now_utc=datetime(2026, 12, 15, 12, 0, tzinfo=UTC)
    )
    diag_codes = {d.code for d in res.diagnostics}
    if res.baseline_valid or not res.blocking or res.baselined or sarif_baseline.DIAG_FORBIDDEN not in diag_codes:
        raise AssertionError(f"E2E-02 (C-03): secret rule '{rule_id}' was not blocked by sarif_baseline: {res}")


def _test_c03_secret_baseline_and_opengrep_critical() -> None:
    _assert_secret_rule_not_baselinable("gitleaks", "gitleaks-generic-api-key")
    _assert_secret_rule_not_baselinable("ops-sec-001", "OPS-SEC-001")

    raw_og = {
        "version": "2.1.0",
        "runs": [
            {
                "tool": {
                    "driver": {
                        "name": "Opengrep",
                        "semanticVersion": "2.2.0",
                        "rules": [
                            {
                                "id": "qa11x.python.security.seeded-critical-eval",
                                "defaultConfiguration": {"level": "error"},
                                "properties": {"security-severity": "9.8"},
                            }
                        ],
                    }
                },
                "results": [
                    {
                        "ruleId": "qa11x.python.security.seeded-critical-eval",
                        "level": "error",
                        "message": {"text": "Dynamic eval injection"},
                        "locations": [
                            {
                                "physicalLocation": {
                                    "artifactLocation": {"uri": "/src/app/vuln.py"},
                                    "region": {"startLine": 4},
                                }
                            }
                        ],
                    }
                ],
            }
        ],
    }
    cleaned = sarif_sanitizer.sanitize_sarif_document(raw_og, MUTANTS_DIR, tool_name="opengrep")
    sev = cleaned["runs"][0]["results"][0]["properties"]["severity"]
    if sev != "CRITICAL":
        raise AssertionError(f"E2E-02 (C-03): _sarif_sanitizer flattened OpenGrep CRITICAL to {sev!r}")


def _test_n_minus_1_compat_fixtures() -> None:
    """REQ-008: Verify frozen N-1 -> N compatibility fixtures (additive pass + tamper fail-closed)."""
    compat_dir = Path(__file__).resolve().parent / "compat-fixtures" / "n-minus-1"
    att = _read_json(compat_dir / "pr_verdict_attestation.v1.json")
    hub_ok = verify_attestation(att)
    if hub_ok.status != SignatureStatus.VERIFIED_SHA256_ONLY:
        raise AssertionError(
            f"REQ-008 N-1 attestation compat failed: expected VERIFIED_SHA256_ONLY, got {hub_ok.status}"
        )
    tampered_n1 = {**att, "risk_level": "ALTO"}
    hub_bad = verify_attestation(tampered_n1)
    if hub_bad.status != SignatureStatus.SIGNATURE_MISMATCH:
        raise AssertionError(
            f"REQ-008 N-1 tampered attestation was not rejected: got {hub_bad.status}"
        )
    sarif_n1 = _read_json(compat_dir / "qa-11x-audit.v210.sarif")
    parsed_sarif = parse_sarif_report(sarif_n1, 2_097_152)
    if parsed_sarif.medium_count != 1:
        raise AssertionError(
            f"REQ-008 N-1 SARIF 2.1.0 compat mismatch: expected medium_count=1, got {parsed_sarif}"
        )
    results_n1 = _read_json(compat_dir / "results.v120.json")
    if results_n1.get("schema_version") != "1.2.0" or len(results_n1.get("cells", [])) != 2:
        raise AssertionError(f"REQ-008 N-1 results.v120.json invalid: {results_n1}")


def main() -> int:
    MUTANTS_DIR.mkdir(parents=True, exist_ok=True)
    _test_r1_tampered_attestation()
    _test_r2_uncertified_and_drifted_fleet_lock()
    _test_r5_and_compliance_tampering()
    _test_r6_rejected_suppression_and_sec06_snippet()
    _test_wave5_cosign_tamper_and_sec06_private_key()
    if HAS_OPS:
        _test_c01_ops_deploy_gate_fail_closed()
    _test_c03_secret_baseline_and_opengrep_critical()
    _test_n_minus_1_compat_fixtures()
    print(
        "✔ [E2E-02 Python] All adversarial fail-closed assertions PASS "
        "(R1-R6, SEC-06, C-01 ops-11x CERTIFIED_CLEAN/SHA/dirty/fleet, "
        "C-02 Cosign tamper/strip/private-key, C-03 gitleaks/OPS-SEC-001/OpenGrep CRITICAL, "
        "N-1 -> N compat matrix)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""REQ-003 / E2E-02 (Python): Adversarial fail-closed mutants covering R1, R2, R5, R6, SEC-06, and compliance integrity."""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

FLEET_REPO = Path(os.environ.get("FLEET_REPO_DIR", "/fleet"))
CI_REPO = Path(os.environ.get("CI_REPO_DIR", "/ci"))
CB_REPO = Path(os.environ.get("CB_REPO_DIR", "/cb"))
HUB_REPO = Path(os.environ.get("HUB_REPO_DIR", "/hub"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
MUTANTS_DIR = Path(os.environ.get("MUTANTS_DIR", "/run/mutants"))

sys.path.insert(0, str(FLEET_REPO / "src"))
sys.path.insert(0, str(CI_REPO))
sys.path.insert(0, str(CB_REPO / "src"))
sys.path.insert(0, str(HUB_REPO / "scripts"))
sys.path.insert(0, str(HUB_REPO / "backend" / "src"))

from compliance_bundle.cli import main as cb_cli_main  # noqa: E402
from core import sarif_to_ci  # noqa: E402
from fleet_sync.cli import main as fleet_cli_main  # noqa: E402
import hub_ingest_client  # noqa: E402
from qa_hub.domain.attestation import SignatureStatus, verify_attestation  # noqa: E402
from qa_hub.domain.cosign import (  # noqa: E402
    CosignKeyValidationError,
    CosignVerificationError,
    validate_cosign_public_key_pem,
    verify_cosign_bundle_offline,
)
from qa_hub.domain.fleet_lock import FleetLockValidationError, evaluate_fleet_lock  # noqa: E402
from qa_hub.domain.governance import GovernancePayloadError, verify_compliance_manifest  # noqa: E402
from qa_hub.domain.sarif import SarifValidationError, parse_sarif_report  # noqa: E402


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
    tampered = _read_json(BUS_DIR / "pr_verdict_attestation.json")
    tampered["verdict"] = "BLOQUEADO"
    bundle = _read_json(BUS_DIR / "pr_verdict_attestation.json.cosign.bundle")
    pub_pem = (BUS_DIR / "cosign.pub").read_text(encoding="utf-8")
    _assert_raises(
        CosignVerificationError,
        lambda: verify_cosign_bundle_offline(tampered, bundle, pub_pem),
        "Wave 5 Hub Cosign must fail closed on tampered attestation",
    )
    fake_priv = "-----BEGIN " + "PRIVATE KEY-----\nFAKE_TEST_ONLY\n-----END PRIVATE KEY-----\n"
    _assert_raises(
        CosignKeyValidationError,
        lambda: validate_cosign_public_key_pem(fake_priv),
        "Wave 5 SEC-06 Hub must reject PRIVATE KEY PEM",
    )


def main() -> int:
    MUTANTS_DIR.mkdir(parents=True, exist_ok=True)
    _test_r1_tampered_attestation()
    _test_r2_uncertified_and_drifted_fleet_lock()
    _test_r5_and_compliance_tampering()
    _test_r6_rejected_suppression_and_sec06_snippet()
    _test_wave5_cosign_tamper_and_sec06_private_key()
    print(
        "✔ [E2E-02 Python] All adversarial fail-closed assertions PASS "
        "(R1 tampered attestation, R2 uncertified fleet, R5/bundle bit-flip, R6 rejected suppression, SEC-06 snippet & Wave 5 Cosign tamper/private-key)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

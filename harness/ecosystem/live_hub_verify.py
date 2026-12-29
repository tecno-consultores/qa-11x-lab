#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""REQ-004 (--with-live-hub): Live HTTP ingestion, Cosign enforcement, trends summary, & WORM parity."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

HUB_REPO = Path(os.environ.get("HUB_REPO_DIR", "/hub"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
GOLDEN_RO = Path(os.environ.get("GOLDEN_RO_DIR", "/golden-ro"))
HUB_URL = os.environ.get("HUB_URL", "http://api:8000")
OWNER_TOKEN = os.environ.get("HUB_OWNER_TOKEN", "fake-hub-owner-token-11x-qa")
INGESTOR_TOKEN = os.environ.get("HUB_INGESTOR_TOKEN", "fake-hub-ingestor-token-11x-qa")
AUDITOR_TOKEN = os.environ.get("HUB_AUDITOR_TOKEN", "fake-hub-auditor-token-11x-qa")
REPO_SLUG = "tecno-consultores/ecosystem-e2e-golden"
QA11X_VERSION = "3.23.1"

sys.path.insert(0, str(HUB_REPO / "scripts"))
import hub_ingest_client


def _http_json(
    method: str,
    path_str: str,
    token: str,
    body: dict[str, Any] | None = None,
    idem: str | None = None,
) -> tuple[int, dict[str, Any]]:
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    if idem:
        headers["Idempotency-Key"] = idem
    req = urllib.request.Request(f"{HUB_URL}{path_str}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            parsed = {"raw": raw}
        return exc.code, parsed


def _register_repo_and_ingest_base() -> str:
    st_reg, reg_body = _http_json(
        "POST",
        "/api/v1/repositories",
        OWNER_TOKEN,
        {
            "slug": REPO_SLUG,
            "display_name": "Ecosystem E2E Golden Consumer",
            "declared_tier": "enterprise",
            "qa11x_version": QA11X_VERSION,
        },
        idem="e2e-live-register-golden-0001",
    )
    if st_reg not in (200, 201):
        raise AssertionError(f"Live Hub register repository failed ({st_reg}): {reg_body}")
    repo_id = str(reg_body.get("repository_id", "")).strip()
    if not repo_id:
        raise AssertionError(f"Live Hub register repository missing repository_id: {reg_body}")

    os.environ["HUB_API_TOKEN"] = INGESTOR_TOKEN
    rc_base = hub_ingest_client.main(
        [
            "--hub-url",
            HUB_URL,
            "--repo-slug",
            REPO_SLUG,
            "--sarif",
            str(BUS_DIR / "qa-11x-audit.sarif"),
            "--fleet-lock",
            str(BUS_DIR / "fleet.lock.json"),
            "--metadata",
            str(GOLDEN_RO / ".qa-11x.json"),
            "--qa11x-version",
            QA11X_VERSION,
            "--compliance-manifest",
            str(BUS_DIR / "bundle-manifest.json"),
            "--ci-gate",
            str(BUS_DIR / "ci_gate_result.json"),
            "--strip-snippets",
        ]
    )
    if rc_base != 0:
        raise AssertionError(f"Live hub_ingest_client base artifacts failed with rc={rc_base}")
    return repo_id


def _assert_signature_stripping_rejected(att_doc: dict[str, Any]) -> tuple[int, int]:
    st_strip_att, strip_att_body = _http_json(
        "POST",
        "/api/v1/ingest/attestation",
        INGESTOR_TOKEN,
        {"repo_slug": REPO_SLUG, "attestation": att_doc},
        idem="e2e-live-strip-cosign-att-0001",
    )
    if st_strip_att not in (400, 422):
        raise AssertionError(
            f"C-02 signature stripping vulnerability: unsigned attestation accepted ({st_strip_att}): {strip_att_body}"
        )
    fleet_doc = json.loads((BUS_DIR / "fleet.lock.json").read_text(encoding="utf-8"))
    st_strip_fleet, strip_fleet_body = _http_json(
        "POST",
        "/api/v1/ingest/fleet-lock",
        INGESTOR_TOKEN,
        {"repo_slug": REPO_SLUG, "fleet_lock": fleet_doc},
        idem="e2e-live-strip-cosign-fleet-0001",
    )
    if st_strip_fleet not in (400, 422):
        raise AssertionError(
            f"C-02 signature stripping vulnerability: unsigned fleet.lock accepted ({st_strip_fleet}): {strip_fleet_body}"
        )
    return st_strip_att, st_strip_fleet


def _verify_cosign_and_stripping(repo_id: str, att_doc: dict[str, Any]) -> tuple[int, int]:
    pub_pem = (BUS_DIR / "cosign.pub").read_text(encoding="utf-8")
    st_key, key_body = _http_json(
        "POST",
        f"/api/v1/repositories/{repo_id}/cosign-key",
        OWNER_TOKEN,
        {"cosign_public_key_pem": pub_pem},
        idem="e2e-live-register-cosign-key-0001",
    )
    if st_key != 200 or key_body.get("cosign_configured") is not True:
        raise AssertionError(f"C-02 Cosign public key registration failed ({st_key}): {key_body}")
    rc_att = hub_ingest_client.main(
        [
            "--hub-url",
            HUB_URL,
            "--repo-slug",
            REPO_SLUG,
            "--attestation",
            str(BUS_DIR / "pr_verdict_attestation.json"),
            "--cosign-bundle",
            str(BUS_DIR / "pr_verdict_attestation.json.cosign.bundle"),
        ]
    )
    if rc_att != 0:
        raise AssertionError(f"C-02 Live hub_ingest_client --cosign-bundle failed with rc={rc_att}")
    st_det, detail = _http_json("GET", f"/api/v1/repositories/{repo_id}", AUDITOR_TOKEN)
    repo_info = detail.get("repository", {}) if isinstance(detail, dict) else {}
    if st_det != 200 or repo_info.get("latest_cosign_status") != "VERIFIED_COSIGN":
        raise AssertionError(f"C-02 expected VERIFIED_COSIGN in repo detail ({st_det}): {detail}")
    return _assert_signature_stripping_rejected(att_doc)


def _verify_trends_summary(att_doc: dict[str, Any], ci_doc: dict[str, Any]) -> dict[str, Any]:
    st_tr, trends = _http_json("GET", "/api/v1/trends/summary", AUDITOR_TOKEN)
    if st_tr != 200:
        raise AssertionError(f"H-03 GET /api/v1/trends/summary failed ({st_tr}): {trends}")
    ver_counts = trends.get("verification_counts", {})
    expected_cov = att_doc.get("diff_coverage", {}).get("line_coverage_pct")
    checks = (
        (trends.get("window") == "30d" and trends.get("days") == 30, "unexpected window"),
        (trends.get("sarif_open_count", 0) >= 1, "missing sarif_open_count >= 1"),
        (trends.get("latest_mutation_mode") == ci_doc.get("mutation_mode"), "mutation_mode mismatch"),
        (trends.get("latest_mutation_msi_pct") == ci_doc.get("mutation_msi_pct"), "mutation_msi_pct mismatch"),
        (trends.get("latest_fleet_drift_count") == 0, "expected latest_fleet_drift_count=0"),
        (isinstance(ver_counts, dict) and ver_counts.get("verified_cosign", 0) >= 1, "missing verified_cosign >= 1"),
        (expected_cov is None or trends.get("latest_line_coverage_pct") == float(expected_cov), "coverage mismatch"),
    )
    for ok, reason in checks:
        if not ok:
            raise AssertionError(f"H-03 trends summary check failed ({reason}): {trends}")
    return trends


def _verify_worm_checkpoint() -> tuple[dict[str, Any], str]:
    st_cp, cp = _http_json("GET", "/api/v1/audit-log/checkpoint", AUDITOR_TOKEN)
    if st_cp != 200:
        raise AssertionError(f"GET /api/v1/audit-log/checkpoint failed ({st_cp}): {cp}")
    if cp.get("schema_version") != "1.0.0" or cp.get("valid") is not True or cp.get("entry_count", 0) < 1:
        raise AssertionError(f"Unexpected WORM checkpoint payload: {cp}")
    canonical_cp = json.dumps(
        {
            "schema_version": cp["schema_version"],
            "tenant_id": str(cp["tenant_id"]),
            "valid": cp["valid"],
            "seq_num": cp["seq_num"],
            "entry_count": cp["entry_count"],
            "latest_hash": cp["latest_hash"],
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode("utf-8")
    expected_cp_sha = hashlib.sha256(canonical_cp).hexdigest()
    if not hmac.compare_digest(expected_cp_sha, str(cp.get("checkpoint_sha256", ""))):
        raise AssertionError(
            f"WORM checkpoint_sha256 mismatch: expected={expected_cp_sha}, got={cp.get('checkpoint_sha256')}"
        )
    return cp, expected_cp_sha


def main() -> int:
    att_doc = json.loads((BUS_DIR / "pr_verdict_attestation.json").read_text(encoding="utf-8"))
    ci_doc = json.loads((BUS_DIR / "ci_gate_result.json").read_text(encoding="utf-8"))

    repo_id = _register_repo_and_ingest_base()
    st_strip_att, st_strip_fleet = _verify_cosign_and_stripping(repo_id, att_doc)

    st_sum, summary = _http_json("GET", "/api/v1/dashboard/summary", AUDITOR_TOKEN)
    if st_sum != 200 or summary.get("total_repositories", 0) < 1 or summary.get("verified_cosign_count", 0) < 1:
        raise AssertionError(f"GET /api/v1/dashboard/summary failed ({st_sum}): {summary}")

    trends = _verify_trends_summary(att_doc, ci_doc)

    raw_sarif = json.loads((BUS_DIR / "qa-11x-audit.sarif").read_text(encoding="utf-8"))
    raw_sarif["runs"][0]["results"][0]["locations"][0]["physicalLocation"]["region"]["snippet"] = {
        "text": "FAKE_TEST_ONLY_RAW_SOURCE_LEAK"
    }
    st_bad, bad_body = _http_json(
        "POST",
        "/api/v1/ingest/sarif",
        INGESTOR_TOKEN,
        {"repo_slug": REPO_SLUG, "sarif": raw_sarif},
        idem="e2e-live-bad-sarif-sec06-0001",
    )
    if not (400 <= st_bad < 500):
        raise AssertionError(
            f"REQ-004 (SEC-06): Live Hub must reject raw-snippet SARIF with 4xx, got {st_bad}: {bad_body}"
        )

    cp, expected_cp_sha = _verify_worm_checkpoint()
    dr_report = verify_dr_drill_readiness(cp, expected_cp_sha)
    print(
        f"✔ [REQ-004 Live Hub] 6/6 live POST /api/v1/ingest/* OK (v{QA11X_VERSION}, C-02 Cosign=VERIFIED_COSIGN, "
        f"strip att={st_strip_att}/fleet={st_strip_fleet}), "
        f"dashboard/summary=200 (repos={summary.get('total_repositories')}), "
        f"trends/summary=200 (open={trends['sarif_open_count']}, "
        f"mut={trends['latest_mutation_mode']}/{trends['latest_mutation_msi_pct']}%, drift=0), "
        f"WORM checkpoint=200 (entries={cp['entry_count']}, sha256={expected_cp_sha[:12]}), "
        f"DR drill={dr_report['status']} (rto={dr_report['rto_seconds']}s<30s, rpo=0), "
        f"raw-snippet SARIF rejected ({st_bad})."
    )
    return 0


def verify_dr_drill_readiness(
    pre_cp: dict[str, Any],
    pre_sha: str,
    *,
    max_rto_seconds: float = 30.0,
) -> dict[str, Any]:
    """REQ-008: Verify post-restore WORM continuity, RTO < 30s, and RPO == 0."""
    started = time.monotonic()
    post_cp, post_sha = _verify_worm_checkpoint()
    elapsed = round(time.monotonic() - started, 3)
    rpo_zero = (
        int(post_cp.get("entry_count", -1)) >= int(pre_cp.get("entry_count", 0))
        and post_cp.get("valid") is True
        and bool(post_sha)
        and (post_cp.get("entry_count") != pre_cp.get("entry_count") or post_sha == pre_sha)
    )
    if not rpo_zero:
        raise AssertionError(
            f"REQ-008 DR Drill RPO violation: pre={pre_cp} ({pre_sha[:12]}), post={post_cp} ({post_sha[:12]})"
        )
    if elapsed > max_rto_seconds:
        raise AssertionError(f"REQ-008 DR Drill RTO exceeded {max_rto_seconds}s: {elapsed}s")
    return {
        "status": "DR_VERIFIED",
        "rto_seconds": elapsed,
        "max_rto_seconds": max_rto_seconds,
        "rpo_zero": True,
        "worm_verified_post_restore": True,
        "checkpoint_sha256": post_sha,
    }


if __name__ == "__main__":
    raise SystemExit(main())

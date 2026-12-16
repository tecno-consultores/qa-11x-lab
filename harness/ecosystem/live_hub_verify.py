#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""REQ-004 (--with-live-hub): Live HTTP ingestion & dashboard parity on internal:true Compose network."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import sys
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

sys.path.insert(0, str(HUB_REPO / "scripts"))
import hub_ingest_client  # noqa: E402


def _http_json(method: str, path_str: str, token: str, body: dict[str, Any] | None = None, idem: str | None = None) -> tuple[int, dict[str, Any]]:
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


def main() -> int:
    # 1. Register repository with OWNER token
    st_reg, reg_body = _http_json(
        "POST",
        "/api/v1/repositories",
        OWNER_TOKEN,
        {
            "slug": REPO_SLUG,
            "display_name": "Ecosystem E2E Golden Consumer",
            "declared_tier": "enterprise",
            "qa11x_version": "3.21.0",
        },
        idem="e2e-live-register-golden-0001",
    )
    if st_reg not in (200, 201):
        raise AssertionError(f"Live Hub register repository failed ({st_reg}): {reg_body}")

    # 2. Execute real hub_ingest_client.py against live API over all 6 bus artifacts
    os.environ["HUB_API_TOKEN"] = INGESTOR_TOKEN
    rc = hub_ingest_client.main(
        [
            "--hub-url",
            HUB_URL,
            "--repo-slug",
            REPO_SLUG,
            "--attestation",
            str(BUS_DIR / "pr_verdict_attestation.json"),
            "--sarif",
            str(BUS_DIR / "qa-11x-audit.sarif"),
            "--fleet-lock",
            str(BUS_DIR / "fleet.lock.json"),
            "--metadata",
            str(GOLDEN_RO / ".qa-11x.json"),
            "--qa11x-version",
            "3.21.0",
            "--compliance-manifest",
            str(BUS_DIR / "bundle-manifest.json"),
            "--ci-gate",
            str(BUS_DIR / "ci_gate_result.json"),
            "--strip-snippets",
        ]
    )
    if rc != 0:
        raise AssertionError(f"Live hub_ingest_client failed with rc={rc}")

    # 3. Verify GET /api/v1/dashboard/summary parity with AUDITOR token
    st_sum, summary = _http_json("GET", "/api/v1/dashboard/summary", AUDITOR_TOKEN)
    if st_sum != 200:
        raise AssertionError(f"GET /api/v1/dashboard/summary failed ({st_sum}): {summary}")
    if summary.get("total_repositories", 0) < 1:
        raise AssertionError(f"Live Hub summary missing registered repo: {summary}")

    # 4. Verify live server-side 4xx rejection of raw-snippet SEC-06 SARIF payload (no --strip-snippets)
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
        raise AssertionError(f"REQ-004 (SEC-06): Live Hub must reject raw-snippet SARIF with 4xx, got {st_bad}: {bad_body}")

    # 5. Verify v1.0.0 WORM checkpoint endpoint GET /api/v1/audit-log/checkpoint + independent SHA-256 recomputation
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
        raise AssertionError(f"WORM checkpoint_sha256 mismatch: expected={expected_cp_sha}, got={cp.get('checkpoint_sha256')}")

    print(
        f"✔ [REQ-004 Live Hub] 6/6 live POST /api/v1/ingest/* OK, "
        f"dashboard/summary=200 (repos={summary.get('total_repositories')}), "
        f"WORM checkpoint=200 (entries={cp['entry_count']}, sha256={expected_cp_sha[:12]}), "
        f"raw-snippet SARIF rejected ({st_bad})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 9 (C-01): ops-11x deploy_gate.py offline bridge with Stage 1 attestation & Stage 2 fleet.lock."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import shutil
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

OPS_REPO = Path(os.environ.get("OPS_REPO_DIR", "/ops"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))
OPS_WORK = Path(os.environ.get("OPS_WORK_DIR", "/run/ops-work"))

sys.path.insert(0, str(OPS_REPO))

from engine import deploy_gate
from engine._deploy_sidecars import compute_attestation_hmac

_STAGE9_SYNTHETIC_HMAC_KEY = "FAKE_TEST_ONLY_STAGE9_HMAC_KEY_32B"


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)


def _load_json(path: Path) -> dict[str, Any]:
    parsed = json.loads(path.read_text(encoding="utf-8"))
    _require(isinstance(parsed, dict), f"Expected JSON object in {path}")
    assert isinstance(parsed, dict)
    return parsed


def _assert_stage1_inputs(att_path: Path) -> dict[str, Any]:
    att = _load_json(att_path)
    _require(att.get("verdict") == "APTO PARA MERGE", f"Stage 9 expects APTO PARA MERGE, got {att.get('verdict')!r}")
    _require(att.get("worktree_clean") is True, "Stage 9 requires Stage 1 attestation worktree_clean=true")
    _require(len(str(att.get("attestation_sha256", ""))) == 64, "Stage 9 requires 64-hex attestation_sha256")
    cosign_sidecar = Path(f"{att_path}.cosign.bundle")
    _require(cosign_sidecar.is_file(), f"Stage 9 missing detached Cosign sidecar: {cosign_sidecar}")
    return att


def _find_ops_entry(images: list[Any]) -> dict[str, Any]:
    for item in images:
        if isinstance(item, dict) and item.get("id") == "base-ops-11x":
            return item
    raise AssertionError("Stage 9 missing base-ops-11x entry in fleet.lock.json")


def _find_rollback_digest(images: list[Any], target_digest: str) -> str:
    for item in images:
        if isinstance(item, dict) and str(item.get("digest", "")) != target_digest:
            return str(item["digest"])
    raise AssertionError("Stage 9 requires distinct rollback digest in fleet.lock.json")


def _select_certified_digests(fleet_path: Path) -> tuple[str, str]:
    fleet = _load_json(fleet_path)
    images = fleet.get("images")
    _require(isinstance(images, list) and len(images) >= 2, "Stage 9 requires >= 2 images in fleet.lock.json")
    assert isinstance(images, list)
    ops_entry = _find_ops_entry(images)
    _require(ops_entry.get("certified") is True, "Stage 9 requires certified base-ops-11x in fleet.lock.json")
    image_digest = str(ops_entry["digest"])
    rollback_digest = _find_rollback_digest(images, image_digest)
    _require(Path(f"{fleet_path}.sha256").is_file(), "Stage 9 missing fleet.lock.json.sha256 sidecar")
    return image_digest, rollback_digest


def _assert_deploy_verdict(verdict_doc: dict[str, Any]) -> None:
    _require(verdict_doc.get("schema_version") == "1.0.0", f"Unexpected schema: {verdict_doc.get('schema_version')!r}")
    _require(verdict_doc.get("verdict") == "GO", f"Stage 9 deploy_gate returned NO_GO: {verdict_doc.get('blockers')}")
    _require(verdict_doc.get("qa11x_attestation", {}).get("status") == "PASSED", "Stage 9 attestation check failed")
    _require(verdict_doc.get("fleet_lock", {}).get("status") == "PASSED", "Stage 9 fleet_lock check failed")
    _require(not verdict_doc.get("blockers"), f"Stage 9 unexpected blockers: {verdict_doc.get('blockers')}")


def main() -> int:
    att_path = BUS_DIR / "pr_verdict_attestation.json"
    fleet_path = BUS_DIR / "fleet.lock.json"
    topology_path = OPS_REPO / "tests" / "lab" / "nominal" / "client-topology.yaml"
    _require(topology_path.is_file(), f"Stage 9 missing ops-11x nominal topology: {topology_path}")

    att = _assert_stage1_inputs(att_path)
    image_digest, rollback_digest = _select_certified_digests(fleet_path)

    OPS_WORK.mkdir(parents=True, exist_ok=True)
    # ops-11x v2.1+ requires HMAC verification fail-closed on production topologies:
    # seal disposable Stage 9 copies inside OPS_WORK without mutating shared BUS_DIR artifacts.
    sealed_att_path = OPS_WORK / "pr_verdict_attestation.json"
    sealed_att = {**att, "hmac_sha256": compute_attestation_hmac(att, _STAGE9_SYNTHETIC_HMAC_KEY)}
    sealed_att_path.write_text(json.dumps(sealed_att, indent=2) + "\n", encoding="utf-8")

    sealed_fleet_path = OPS_WORK / "fleet.lock.json"
    fleet_bytes = fleet_path.read_bytes()
    sealed_fleet_path.write_bytes(fleet_bytes)
    shutil.copy2(Path(f"{fleet_path}.sha256"), Path(f"{sealed_fleet_path}.sha256"))
    fleet_hmac = hmac.new(
        _STAGE9_SYNTHETIC_HMAC_KEY.encode("utf-8"), fleet_bytes, hashlib.sha256
    ).hexdigest()
    Path(f"{sealed_fleet_path}.hmac").write_text(f"{fleet_hmac}  fleet.lock.json\n", encoding="utf-8")

    os.environ["QA11X_ATTESTATION_HMAC_KEY"] = _STAGE9_SYNTHETIC_HMAC_KEY
    os.environ["FLEET_SIGNING_KEY"] = _STAGE9_SYNTHETIC_HMAC_KEY

    dr_receipt_path = OPS_WORK / "dr_receipt.json"
    dr_receipt_path.write_text(
        json.dumps(
            {
                "status": "PASSED",
                "dry_run": False,
                "backup_sha256": hashlib.sha256(fleet_bytes).hexdigest(),
                "generated_at_utc": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    out_path = OPS_WORK / "ops_deploy_verdict.json"
    rc = deploy_gate.main(
        [
            "--topology",
            str(topology_path),
            "--target-app",
            "ecosystem-e2e-golden",
            "--image-digest",
            image_digest,
            "--rollback-digest",
            rollback_digest,
            "--attestation",
            str(sealed_att_path),
            "--fleet-lock",
            str(sealed_fleet_path),
            "--backup-verified",
            "--dr-receipt",
            str(dr_receipt_path),
            "--output",
            str(out_path),
        ]
    )
    if rc != 0 and out_path.is_file():
        raise AssertionError(f"Stage 9 ops-11x deploy_gate.py failed (rc={rc}): {out_path.read_text(encoding='utf-8')}")
    _require(rc == 0, f"Stage 9 ops-11x deploy_gate.py failed with rc={rc}")
    _assert_deploy_verdict(_load_json(out_path))

    print(
        f"✔ [Stage 9 ops-11x] deploy_gate.py GO "
        f"(verdict={att['verdict']}, worktree_clean=true, sha={att['attestation_sha256'][:12]}, "
        f"cosign+sha256 sidecars=OK, fleet certified=true, :ro Zero-Footprint)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

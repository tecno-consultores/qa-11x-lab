#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 2: qa-11x-fleet-sync offline rotate --apply + export-lock (R2 re-anchoring)."""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path

FLEET_REPO = Path(os.environ.get("FLEET_REPO_DIR", "/fleet"))
WORK_DIR = Path(os.environ.get("FLEET_WORK_DIR", "/run/fleet-work"))
GOLDEN_DIR = Path(os.environ.get("GOLDEN_WORK_DIR", "/run/golden-work"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))

sys.path.insert(0, str(FLEET_REPO / "src"))

from fleet_sync.cli import main as fleet_cli_main  # noqa: E402
from fleet_sync.contracts import ImageCertification, write_certification_report  # noqa: E402
from fleet_sync.lockfile import sidecar_sha256_path, verify_lockfile_sidecars  # noqa: E402
from fleet_sync.manifest import compute_manifest_sha256, load_manifest  # noqa: E402


def main() -> int:
    if WORK_DIR.exists():
        shutil.rmtree(WORK_DIR)
    WORK_DIR.mkdir(parents=True, exist_ok=True)

    manifest_src = FLEET_REPO / "fleet-manifest.json"
    manifest_dst = WORK_DIR / "fleet-manifest.json"
    shutil.copy2(manifest_src, manifest_dst)

    manifest = load_manifest(manifest_dst)
    manifest_sha = compute_manifest_sha256(manifest_dst)
    target_img = manifest.images[0]
    rotated_digest = "sha256:" + ("e" * 64)

    # Create a tiny sandboxed consumer repo referencing target_img
    target_repo = WORK_DIR / "target-repo"
    target_repo.mkdir(parents=True, exist_ok=True)
    compose_file = target_repo / "docker-compose.qa.yml"
    compose_file.write_text(
        f"services:\n  qa:\n    image: {target_img.repo}:{target_img.tag}@{target_img.digest}\n",
        encoding="utf-8",
    )

    # Write canonical PASSED certification cache via fleet_sync.contracts.write_certification_report
    cert_cache = WORK_DIR / ".agents" / ".cache" / "fleet-certification.json"
    certs = [
        ImageCertification(
            id=img.id,
            repo=img.repo,
            tag=img.tag,
            digest=rotated_digest if img.id == target_img.id else img.digest,
            status="PASSED",
            non_root_ok=True,
            probes_passed=1,
            probes_total=1,
            trivy_high=0,
            trivy_critical=0,
            trivy_ok=True,
        )
        for img in manifest.images
    ]
    write_certification_report(cert_cache, manifest_sha, certs)

    # 1. Execute real `rotate --apply` verifying R2 manifest_sha256 re-anchoring
    rc_rot = fleet_cli_main(
        [
            "rotate",
            "--apply",
            "--manifest",
            str(manifest_dst),
            "--cert-cache",
            str(cert_cache),
            "--repo",
            str(target_repo),
            "--json",
        ]
    )
    if rc_rot != 0:
        raise AssertionError(f"R2: fleet-sync rotate --apply failed with rc={rc_rot}")
    if rotated_digest not in compose_file.read_text(encoding="utf-8"):
        raise AssertionError("R2: rotated digest not applied to sandboxed target repo")

    # 2. Immediately run real `export-lock` after `rotate --apply` -> must preserve certified: true
    lock_path = WORK_DIR / "dist" / "fleet.lock.json"
    rc_lock = fleet_cli_main(
        [
            "export-lock",
            "--manifest",
            str(manifest_dst),
            "--cert-cache",
            str(cert_cache),
            "--output",
            str(lock_path),
            "--json",
        ]
    )
    if rc_lock != 0:
        raise AssertionError(f"R2: fleet-sync export-lock failed with rc={rc_lock}")

    lock_doc = json.loads(lock_path.read_text(encoding="utf-8"))
    if lock_doc.get("schema_version") != "1.0":
        raise AssertionError(f"Expected fleet.lock schema_version 1.0, got {lock_doc.get('schema_version')!r}")
    images_list = lock_doc.get("images", [])
    if len(images_list) != 36:
        raise AssertionError(f"Expected 36 Wave 5 catalog images (incl. Hub + OpenGrep), got {len(images_list)}")
    image_ids = {item.get("id") for item in images_list}
    for req_id in ("qa-11x-hub-api-1.0.0", "qa-11x-hub-web-1.0.0", "sast-opengrep"):
        if req_id not in image_ids:
            raise AssertionError(f"Missing Wave 5 catalog image '{req_id}' in fleet.lock.json")
    if not lock_doc.get("certified_at") or not all(item.get("certified") is True for item in images_list):
        raise AssertionError("R2 regression: export-lock after rotate --apply lost certified=true")

    verified_sha, _ = verify_lockfile_sidecars(lock_path)
    sidecar_src = sidecar_sha256_path(lock_path)

    shutil.copy2(lock_path, BUS_DIR / "fleet.lock.json")
    shutil.copy2(sidecar_src, BUS_DIR / "fleet.lock.json.sha256")
    artifacts_dir = GOLDEN_DIR / ".agents" / "artifacts"
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(lock_path, artifacts_dir / "fleet.lock.json")
    shutil.copy2(sidecar_src, artifacts_dir / "fleet.lock.json.sha256")

    print(
        f"✔ [Stage 2 Fleet] rotate --apply -> export-lock "
        f"(schema={lock_doc['schema_version']}, certified=true R2, images={len(images_list)}, "
        f"sidecar=.sha256 {verified_sha[:19]})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

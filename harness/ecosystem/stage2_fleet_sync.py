#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
"""Stage 2: qa-11x-fleet-sync offline rotate --apply + export-lock (R2 re-anchoring, 53 imgs / 8 ops-11x)."""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

FLEET_REPO = Path(os.environ.get("FLEET_REPO_DIR", "/fleet"))
WORK_DIR = Path(os.environ.get("FLEET_WORK_DIR", "/run/fleet-work"))
GOLDEN_DIR = Path(os.environ.get("GOLDEN_WORK_DIR", "/run/golden-work"))
BUS_DIR = Path(os.environ.get("BUS_DIR", "/run/bus"))

EXPECTED_TOTAL_IMAGES = 53
EXPECTED_OPS_IMAGES = 8
REQUIRED_REPO_TAGS: tuple[tuple[str, str], ...] = (
    ("sinfallas/qa-11x-hub-api", "1.2.2"),
    ("sinfallas/qa-11x-hub-web", "1.2.2"),
    ("sinfallas/base-python-poetry", "3.15"),
    ("sinfallas/base-sast-opengrep", "2.2.0"),
    ("sinfallas/base-opentofu", "1.13"),
    ("sinfallas/base-terraform", "1.17"),
    ("sinfallas/base-c-cpp", "15"),
    ("sinfallas/base-linux-kernel", "15"),
    ("sinfallas/base-ops-11x", "2.1.1"),
)

sys.path.insert(0, str(FLEET_REPO / "src"))

from fleet_sync.cli import main as fleet_cli_main
from fleet_sync.contracts import ImageCertification, write_certification_report
from fleet_sync.lockfile import sidecar_sha256_path, verify_lockfile_sidecars
from fleet_sync.manifest import compute_manifest_sha256, load_manifest


def _assert_required_repo_tags(images_list: list[dict[str, Any]]) -> None:
    repo_tags = {(item.get("repo"), item.get("tag")) for item in images_list}
    for req_repo, req_tag in REQUIRED_REPO_TAGS:
        if (req_repo, req_tag) not in repo_tags:
            raise AssertionError(
                f"Missing Wave 5.5 catalog image '{req_repo}:{req_tag}' in fleet.lock.json"
            )


def _assert_full_lock_catalog(lock_doc: dict[str, Any]) -> list[dict[str, Any]]:
    if lock_doc.get("schema_version") != "1.0":
        raise AssertionError(f"Expected fleet.lock schema_version 1.0, got {lock_doc.get('schema_version')!r}")
    images_list = lock_doc.get("images", [])
    if len(images_list) != EXPECTED_TOTAL_IMAGES:
        raise AssertionError(
            f"Expected {EXPECTED_TOTAL_IMAGES} Wave 5.5+ catalog images "
            f"(45 qa-11x/third-party + {EXPECTED_OPS_IMAGES} ops-11x), got {len(images_list)}"
        )
    _assert_required_repo_tags(images_list)
    ops_entry = next((item for item in images_list if item.get("id") == "base-ops-11x"), None)
    if ops_entry is None or ops_entry.get("group") != "ops-11x" or ops_entry.get("certified") is not True:
        raise AssertionError(f"C-01: base-ops-11x must be certified in group ops-11x, got {ops_entry}")
    if not lock_doc.get("certified_at") or not all(item.get("certified") is True for item in images_list):
        raise AssertionError("R2 regression: export-lock after rotate --apply lost certified=true")
    return images_list


def _assert_ops_group_lock(ops_lock_doc: dict[str, Any]) -> None:
    ops_images = ops_lock_doc.get("images", [])
    if len(ops_images) != EXPECTED_OPS_IMAGES:
        raise AssertionError(
            f"H-03/H-04: expected {EXPECTED_OPS_IMAGES} images in --group ops-11x lockfile, got {len(ops_images)}"
        )
    ops_ids = {item.get("id") for item in ops_images}
    if "base-ops-11x" not in ops_ids:
        raise AssertionError(f"C-01: missing base-ops-11x in --group ops-11x lockfile: {sorted(ops_ids)}")
    if not all(item.get("group") == "ops-11x" and item.get("certified") is True for item in ops_images):
        raise AssertionError(f"C-01: non-ops-11x or uncertified entry in --group ops-11x lockfile: {ops_images}")


def _seed_fleet_sandbox() -> tuple[Path, Path, Path, Path, str]:
    if WORK_DIR.exists():
        shutil.rmtree(WORK_DIR)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    manifest_dst = WORK_DIR / "fleet-manifest.json"
    shutil.copy2(FLEET_REPO / "fleet-manifest.json", manifest_dst)

    manifest = load_manifest(manifest_dst)
    manifest_sha = compute_manifest_sha256(manifest_dst)
    target_img = manifest.images[0]
    rotated_digest = "sha256:" + ("e" * 64)

    target_repo = WORK_DIR / "target-repo"
    target_repo.mkdir(parents=True, exist_ok=True)
    compose_file = target_repo / "docker-compose.qa.yml"
    compose_file.write_text(
        f"services:\n  qa:\n    image: {target_img.repo}:{target_img.tag}@{target_img.digest}\n",
        encoding="utf-8",
    )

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
    return manifest_dst, cert_cache, target_repo, compose_file, rotated_digest


def main() -> int:
    manifest_dst, cert_cache, target_repo, compose_file, rotated_digest = _seed_fleet_sandbox()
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
    if rc_rot != 0 or rotated_digest not in compose_file.read_text(encoding="utf-8"):
        raise AssertionError(f"R2: fleet-sync rotate --apply failed or digest not applied (rc={rc_rot})")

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
    images_list = _assert_full_lock_catalog(lock_doc)

    ops_lock_path = WORK_DIR / "dist" / "fleet-ops.lock.json"
    rc_ops_lock = fleet_cli_main(
        [
            "export-lock",
            "--group",
            "ops-11x",
            "--manifest",
            str(manifest_dst),
            "--cert-cache",
            str(cert_cache),
            "--output",
            str(ops_lock_path),
            "--json",
        ]
    )
    if rc_ops_lock != 0:
        raise AssertionError(f"C-01: fleet-sync export-lock --group ops-11x failed with rc={rc_ops_lock}")
    _assert_ops_group_lock(json.loads(ops_lock_path.read_text(encoding="utf-8")))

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
        f"ops-11x={EXPECTED_OPS_IMAGES}, sidecar=.sha256 {verified_sha[:19]})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

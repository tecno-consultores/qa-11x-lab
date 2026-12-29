#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Opt-in sequential polyglot runtime verifier (Rule Zero: 1 container at a time, --network none, --read-only).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
LAB_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd -P)"
QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS:-1}"
QA_NODE_IMAGE="${QA_NODE_IMAGE:-sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9}"
QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE:-sinfallas/base-python-uv:3.15@sha256:b7b2fe03853e3e26229d3f61bb0a92ccfae3251b450eb402cd5f9c57e0e530f7}"
QA_BASH_IMAGE="${QA_BASH_IMAGE:-sinfallas/base-bash-qa:latest@sha256:9aa9aff39303b33268917378585f1706cfec079a02aaabc6bf29c8df2cd5059d}"
DOCKER_UID="$(id -u)"
DOCKER_GID="$(id -g)"

if [ "${QA_MAX_CONCURRENT_CONTAINERS}" != "1" ]; then
  echo "ERROR: Rule Zero requires QA_MAX_CONCURRENT_CONTAINERS=1." >&2
  exit 2
fi

run_stack_check() {
  local label="$1"
  local image="$2"
  local src_dir="$3"
  shift 3
  if ! docker image inspect "${image}" >/dev/null 2>&1; then
    echo "SKIP  runtime-stack:${label} (image not cached locally)"
    return 0
  fi
  docker run --rm --restart=no --network none \
    --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,nodev \
    --tmpfs /var/tmp/qa-exec:rw,exec,nosuid,nodev,size=512m \
    --cpus=2.0 --memory=2g --pids-limit=256 \
    --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp -e NO_COLOR=1 -e TERM=dumb -e PYTHONDONTWRITEBYTECODE=1 -e PYTHONPATH=/work \
    -e COVERAGE_FILE=/tmp/.coverage -e GOTMPDIR=/var/tmp/qa-exec -e CARGO_TARGET_DIR=/var/tmp/qa-exec/cargo \
    -v "${src_dir}:/work:ro" -w /work \
    "${image}" "$@"
  echo "PASS  runtime-stack:${label}"
}

run_stack_check "python-s07" "${QA_PYTHON_IMAGE}" \
  "${LAB_ROOT}/scenarios/07-compliant-enterprise-11x" \
  pytest -q -p no:deepeval -o cache_dir=/tmp/pytest-cache --import-mode=importlib tests/

run_stack_check "python-s23" "${QA_PYTHON_IMAGE}" \
  "${LAB_ROOT}/scenarios/23-ecosystem-e2e-golden" \
  pytest -q -p no:deepeval -o cache_dir=/tmp/pytest-cache --import-mode=importlib tests/

run_stack_check "python-s27-l14" "${QA_PYTHON_IMAGE}" \
  "${LAB_ROOT}/scenarios/27-l14-pbt-order-evolution-and-traces/enterprise-l14-compliant" \
  pytest -q -p no:deepeval -o cache_dir=/tmp/pytest-cache --import-mode=importlib tests/

run_stack_check "bash-s04" "${QA_BASH_IMAGE}" \
  "${LAB_ROOT}/scenarios/04-python-cli-and-bash/ops-scripts" \
  bash -c 'shopt -s nullglob; files=(*.sh); [ "${#files[@]}" -eq 0 ] || shellcheck -x "${files[@]}"'

run_stack_check "node-syntax-s28" "${QA_NODE_IMAGE}" \
  "${LAB_ROOT}/scenarios/28-frontend-vrt-wcag22-i18n-rtl-dst/ui-i18n-rtl-good" \
  node -e 'const fs=require("node:fs"); JSON.parse(fs.readFileSync("package.json","utf8")); JSON.parse(fs.readFileSync("locales/ar.json","utf8"));'

echo "PASS  runtime-stacks  all cached sequential polyglot runtime checks verified (Rule Zero)"

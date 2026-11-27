#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copies qa-11x-lab scenarios into a disposable polyrepo sandbox with independent
# per-subproject .git repositories to prove Zero-Footprint (:ro) guarantees.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SCENARIOS_ROOT="${LAB_ROOT}/scenarios"

DEST="/tmp/qa-11x-sandbox"
SELECTED_SCENARIO=""

usage() {
  cat <<'EOF'
Usage: spawn-sandbox.sh [--dest <path>] [--scenario <scenario-dir-name>]
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dest)
      if [ "$#" -lt 2 ]; then
        echo "ERROR: --dest requires a path argument" >&2
        exit 2
      fi
      DEST="$2"
      shift 2
      ;;
    --scenario)
      if [ "$#" -lt 2 ]; then
        echo "ERROR: --scenario requires a scenario directory name" >&2
        exit 2
      fi
      SELECTED_SCENARIO="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

validate_dest() {
  local raw="$1"
  if [ -z "${raw}" ] || [ "${raw}" = "/" ] || [ "${raw}" = "/tmp" ] || [ "${raw}" = "${HOME:-}" ]; then
    echo "ERROR: Refusing unsafe sandbox destination: '${raw}'" >&2
    exit 1
  fi
  if [[ "${raw}" == *".."* ]]; then
    echo "ERROR: Refusing path traversal in destination: '${raw}'" >&2
    exit 1
  fi
  if [[ "${raw}" != /tmp/* ]] && [[ "${raw}" != "${LAB_ROOT}/.sandbox"* ]]; then
    echo "ERROR: Sandbox destination must live under /tmp/ or ${LAB_ROOT}/.sandbox: '${raw}'" >&2
    exit 1
  fi
}

init_git_repo() {
  local repo_dir="$1"
  rm -rf "${repo_dir}/.git"
  git -C "${repo_dir}" init -q -b main 2>/dev/null || git -C "${repo_dir}" init -q
  git -C "${repo_dir}" config user.email "lab@qa11x.local"
  git -C "${repo_dir}" config user.name "QA11X Lab"
  git -C "${repo_dir}" add -A
  git -C "${repo_dir}" commit -q -m "chore: initial client drop"
}

spawn_single_scenario() {
  local scenario_name="$1"
  local src_dir="${SCENARIOS_ROOT}/${scenario_name}"
  local dst_dir="${DEST}/${scenario_name}"

  if [ ! -d "${src_dir}" ]; then
    echo "ERROR: Scenario not found: '${scenario_name}' (expected ${src_dir})" >&2
    exit 1
  fi

  rm -rf "${dst_dir}"
  mkdir -p "${dst_dir}"
  cp -a "${src_dir}/." "${dst_dir}/"

  # Ensure umbrella scenario root never carries a .git directory for multi-project setups
  rm -rf "${dst_dir}/.git"

  case "${scenario_name}" in
    01-*|02-*|03-*)
      # Multi-project polyrepo ecosystem: .git strictly inside each sibling child project
      for child in "${dst_dir}"/*; do
        [ -d "${child}" ] || continue
        local child_name
        child_name="$(basename "${child}")"
        if [ "${child_name}" = "analisis" ]; then
          continue
        fi
        init_git_repo "${child}"
      done
      mkdir -p "${dst_dir}/analisis"
      ;;
    04-*|06-*)
      # Umbrella folder without .git; each child subproject gets its own .git repo
      for child in "${dst_dir}"/*; do
        [ -d "${child}" ] || continue
        init_git_repo "${child}"
      done
      ;;
    *)
      # Single-project scenario (e.g. 05-ai-evals-rag)
      init_git_repo "${dst_dir}"
      ;;
  esac

  echo "  [SANDBOX] Spawned ${scenario_name} -> ${dst_dir}"
}

validate_dest "${DEST}"
mkdir -p "${DEST}"

if [ -n "${SELECTED_SCENARIO}" ]; then
  spawn_single_scenario "${SELECTED_SCENARIO}"
else
  for entry in "${SCENARIOS_ROOT}"/*; do
    [ -d "${entry}" ] || continue
    spawn_single_scenario "$(basename "${entry}")"
  done
fi

echo "Sandbox ready at: ${DEST}"

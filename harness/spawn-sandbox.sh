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
    -h | --help)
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

# shellcheck source=_sandbox-path-guard.sh
source "${SCRIPT_DIR}/_sandbox-path-guard.sh"

normalize_and_validate_dest() {
  local raw="$1"
  resolve_and_validate_sandbox_dest "${raw}" "${LAB_ROOT}" DEST "sandbox destination" || exit 1
}

validate_scenario_name() {
  local name="$1"
  if [ -z "${name}" ] || [ "${name}" = "." ] || [ "${name}" = ".." ] || [[ "${name}" == *"/"* ]] || [[ "${name}" == *".."* ]]; then
    echo "ERROR: Invalid scenario name: '${name}'" >&2
    exit 2
  fi
  if ! [[ "${name}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
    echo "ERROR: Invalid scenario name: '${name}'" >&2
    exit 2
  fi
}

init_git_repo() {
  local repo_dir="$1"
  if [ -f "${repo_dir}/.gitignore.fixture" ]; then
    mv -f "${repo_dir}/.gitignore.fixture" "${repo_dir}/.gitignore"
  fi
  if [ -f "${repo_dir}/session_checkpoint.fixture.json" ]; then
    mkdir -p "${repo_dir}/.agents/.cache"
    mv -f "${repo_dir}/session_checkpoint.fixture.json" "${repo_dir}/.agents/.cache/session_checkpoint.json"
  fi
  rm -rf "${repo_dir}/.git"
  git -C "${repo_dir}" init -q -b main 2>/dev/null || git -C "${repo_dir}" init -q
  git -C "${repo_dir}" config user.email "lab@qa11x.local"
  git -C "${repo_dir}" config user.name "QA11X Lab"
  git -C "${repo_dir}" config commit.gpgsign false
  git -C "${repo_dir}" config tag.gpgsign false
  git -C "${repo_dir}" config core.hooksPath /dev/null
  git -C "${repo_dir}" add -A
  git -C "${repo_dir}" -c commit.gpgsign=false -c tag.gpgsign=false -c core.hooksPath=/dev/null commit -q --no-verify -m "chore: initial client drop"
}

detect_scenario_layout() {
  local src_dir="$1"
  local manifest="${src_dir}/expected-findings.json"
  if [ ! -f "${manifest}" ]; then
    echo "ERROR: Missing expected-findings.json in '${src_dir}'" >&2
    exit 1
  fi
  if grep -q '"kind"[[:space:]]*:[[:space:]]*"ecosystem"' "${manifest}"; then
    printf '%s' "ecosystem"
  elif grep -q '"\."[[:space:]]*:[[:space:]]*{' "${manifest}"; then
    printf '%s' "single"
  else
    printf '%s' "umbrella"
  fi
}

spawn_single_scenario() {
  local scenario_name="$1"
  validate_scenario_name "${scenario_name}"
  local src_dir="${SCENARIOS_ROOT}/${scenario_name}"
  local dst_dir="${DEST}/${scenario_name}"

  if [ ! -d "${src_dir}" ]; then
    echo "ERROR: Scenario not found: '${scenario_name}' (expected ${src_dir})" >&2
    exit 1
  fi

  rm -rf "${dst_dir}"
  mkdir -p "${dst_dir}"
  cp -a "${src_dir}/." "${dst_dir}/"

  # Exclude Ground-Truth manifest from disposable client sandboxes (verifier reads it from scenarios/)
  rm -f "${dst_dir}/expected-findings.json"

  # Ensure umbrella scenario root never carries a .git directory for multi-project setups
  rm -rf "${dst_dir}/.git"

  local layout
  layout="$(detect_scenario_layout "${src_dir}")"
  case "${layout}" in
    ecosystem)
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
    umbrella)
      # Umbrella folder without .git; each child subproject gets its own .git repo
      for child in "${dst_dir}"/*; do
        [ -d "${child}" ] || continue
        init_git_repo "${child}"
      done
      ;;
    single)
      # Single-project scenario (e.g. 05-ai-evals-rag, 07, 08, 09)
      init_git_repo "${dst_dir}"
      ;;
    *)
      echo "ERROR: Unsupported scenario layout '${layout}' for '${scenario_name}'" >&2
      exit 1
      ;;
  esac

  echo "  [SANDBOX] Spawned ${scenario_name} -> ${dst_dir}"
}

assert_no_ignored_scenario_artifacts() {
  if [ -e "${LAB_ROOT}/.git" ]; then
    local ignored_list
    ignored_list="$(git -C "${LAB_ROOT}" ls-files --others --ignored --exclude-standard scenarios/)"
    if [ -n "${ignored_list}" ]; then
      echo "ERROR: Untracked git-ignored files found under scenarios/ (would break clean clones):" >&2
      echo "${ignored_list}" >&2
      exit 1
    fi
  fi
}

assert_no_ignored_scenario_artifacts
normalize_and_validate_dest "${DEST}"
mkdir -p "${DEST}"

if [ -n "${SELECTED_SCENARIO}" ]; then
  validate_scenario_name "${SELECTED_SCENARIO}"
  spawn_single_scenario "${SELECTED_SCENARIO}"
else
  for entry in "${SCENARIOS_ROOT}"/*; do
    [ -d "${entry}" ] || continue
    spawn_single_scenario "$(basename "${entry}")"
  done
fi

echo "Sandbox ready at: ${DEST}"

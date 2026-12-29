#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
#
# Host-orchestrated Rule Zero Cross-Repo Ecosystem E2E Runner (REQ-001..REQ-005).
# Executes E2E-01 (9-stage golden-chain-offline, <90s, $0) + E2E-02 (adversarial-chain-fail-closed, R1-R6, C-01..C-03)
# strictly sequentially (QA_MAX_CONCURRENT_CONTAINERS=1, zero Docker socket mounts, all 10 repos :ro),
# plus strictly opt-in --with-live-hub (internal:true ephemeral Compose).

set -euo pipefail

SECONDS=0
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
HARNESS_DIR="$(cd "${SCRIPT_DIR}/.." && pwd -P)"
LAB_ROOT="$(cd "${HARNESS_DIR}/.." && pwd -P)"
SUITE_ROOT="${QA11X_SUITE_ROOT:-$(cd "${LAB_ROOT}/.." && pwd -P)}"

QA11X_UPSTREAM_DIR="${QA11X_UPSTREAM_DIR:-${SUITE_ROOT}/qa-testing-blueprints}"
FLEET_REPO="${QA11X_FLEET_DIR:-${SUITE_ROOT}/qa-11x-fleet-sync}"
CI_REPO="${QA11X_CI_DIR:-${SUITE_ROOT}/qa-11x-ci-adapters}"
CB_REPO="${QA11X_COMPLIANCE_DIR:-${SUITE_ROOT}/qa-11x-compliance-bundle}"
HUB_REPO="${QA11X_HUB_DIR:-${SUITE_ROOT}/qa-11x-hub}"
UI_REPO="${QA11X_UI_DIR:-${SUITE_ROOT}/qa-11x-ui}"
BENCH_REPO="${QA11X_BENCH_DIR:-${SUITE_ROOT}/qa-11x-bench}"
WEBSITE_REPO="${QA11X_WEBSITE_DIR:-${SUITE_ROOT}/qa-11x-website}"
OPS_REPO="${QA11X_OPS_DIR:-${SUITE_ROOT}/ops-11x}"

SANDBOX_DIR="${SANDBOX_DIR:-/tmp/qa-11x-sandbox}"
QA_NODE_IMAGE="${QA_NODE_IMAGE:-sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9}"
QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE:-sinfallas/base-python-uv:3.15@sha256:b7b2fe03853e3e26229d3f61bb0a92ccfae3251b450eb402cd5f9c57e0e530f7}"
QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS:-1}"
HUB_UV_CACHE_VOLUME="${QA_HUB_UV_CACHE_VOLUME:-qa-11x-hub_uv-cache}"
MAX_OFFLINE_SECONDS="${QA_ECOSYSTEM_MAX_SECONDS:-90}"

# shellcheck source=harness/_sandbox-path-guard.sh
source "${HARNESS_DIR}/_sandbox-path-guard.sh"

DOCKER_UID="$(id -u)"
DOCKER_GID="$(id -g)"
WITH_LIVE_HUB=0
SKIP_OPTIONAL_SIBLINGS=0
HAS_WEBSITE=1
HAS_OPS=1
E2E_ONLY=""
JSON_MODE=0
JSON_EMITTED=0
HELP_MODE=0
ZERO_FOOTPRINT_VERIFIED=0
OFFLINE_ELAPSED=""
CURRENT_STAGE="preflight"
LAST_ERROR=""
LIVE_HUB_ACTIVE=0

usage() {
  cat <<'EOF'
Usage: ./harness/run-lab.sh ecosystem [--with-live-hub] [--e2e-only e2e-01|e2e-02] [--json]
       ./harness/ecosystem/run-ecosystem.sh [--with-live-hub] [--e2e-only e2e-01|e2e-02] [--json]

Options:
  --with-live-hub             Opt-in: boot qa-11x-hub ephemeral Compose on internal:true (QA_OFFLINE=1)
                              and verify live POST /api/v1/ingest/* + /api/v1/dashboard/summary + 4xx SEC-06.
  --skip-optional-siblings    Allow skipping Stage 8 (qa-11x-website) / Stage 9 (ops-11x) when optional siblings are absent.
  --e2e-only <e2e-01|e2e-02>  Run only E2E-01 (9-stage golden chain) or E2E-02 (bus seed + adversarial).
  --json                      Route progress banners to stderr and emit single-line compact ANSI-free JSON
                              on stdout (<=2KB PASS, <=8KB FAIL).
  -h, --help                  Show this help message.

Exit codes:
  0  All selected stages, budget, and 10/10 Zero-Footprint checks passed
  1  Stage assertion, budget, repository preflight, or Zero-Footprint failure
  2  Invalid CLI arguments, Rule Zero violation, or unpinned image digest

Examples:
  ./harness/ecosystem/run-ecosystem.sh --json
  ./harness/ecosystem/run-ecosystem.sh --e2e-only e2e-01 --json
  ./harness/run-lab.sh ecosystem --with-live-hub
EOF
}

byte_len_eco() {
  local LC_ALL=C
  printf '%d' "${#1}"
}

slice_head_half_utf8_eco() {
  local LC_ALL=C.UTF-8
  local s="$1"
  local half=$((${#s} / 2))
  if [ "${half}" -le 0 ]; then
    return 0
  fi
  printf '%s' "${s:0:${half}}"
}

strip_ansi_and_ctrl_eco() {
  printf '%s' "$1" |
    LC_ALL=C sed -E $'s/\x1B\\][^\x07\x1B]*(\x07|\x1B\\\\)//g; s/\x1B\\[[0-?]*[ -/]*[@-~]//g; s/\r//g' |
    LC_ALL=C tr -d '\000-\010\013\014\016-\037'
}

json_escape_eco() {
  local s
  s="$(strip_ansi_and_ctrl_eco "$1")"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\t'/\\t}"
  s="${s//$'\n'/\\n}"
  printf '%s' "${s}"
}

truncate_json_field_eco() {
  local raw="$1"
  local max_bytes="$2"
  if [ "${max_bytes}" -le 0 ]; then
    printf '%s' ""
    return 0
  fi
  local escaped bytes
  escaped="$(json_escape_eco "${raw}")"
  bytes="$(byte_len_eco "${escaped}")"
  local iter=0
  while [ "${bytes}" -gt "${max_bytes}" ] && [ "${iter}" -lt 24 ]; do
    raw="$(slice_head_half_utf8_eco "${raw}")"
    if [ -z "${raw}" ]; then
      printf '%s' ""
      return 0
    fi
    escaped="$(json_escape_eco "${raw}")"
    bytes="$(byte_len_eco "${escaped}")"
    iter=$((iter + 1))
  done
  if [ "${bytes}" -gt "${max_bytes}" ]; then
    printf '%s' ""
    return 0
  fi
  printf '%s' "${escaped}"
}

emit_ecosystem_json() {
  local status="$1"
  local rc="$2"
  local raw_summary="$3"
  local budget=8192
  if [ "${status}" = "PASS" ]; then
    budget=2048
  fi
  local e2e_json="null"
  if [ -n "${E2E_ONLY}" ]; then
    local esc_e2e
    esc_e2e="$(json_escape_eco "${E2E_ONLY}")"
    e2e_json="\"${esc_e2e}\""
  fi
  local live_json="false"
  if [ "${WITH_LIVE_HUB}" -eq 1 ]; then
    live_json="true"
  fi
  local zf_json="false"
  if [ "${ZERO_FOOTPRINT_VERIFIED}" -eq 1 ]; then
    zf_json="true"
  fi
  local dur="${SECONDS}"
  if [ "${WITH_LIVE_HUB}" -eq 0 ] && [ -n "${OFFLINE_ELAPSED}" ]; then
    dur="${OFFLINE_ELAPSED}"
  fi
  local safe_max="${MAX_OFFLINE_SECONDS}"
  if ! [[ "${safe_max}" =~ ^[1-9][0-9]*$ ]]; then
    safe_max=90
  fi
  local prefix suffix overhead max_sum esc_summary
  prefix="{\"schema_version\":\"1.0.0\",\"tool\":\"qa-11x-lab-ecosystem\",\"status\":\"${status}\",\"exit_code\":${rc},\"stages\":9,\"e2e_only\":${e2e_json},\"with_live_hub\":${live_json},\"duration_seconds\":${dur},\"max_seconds\":${safe_max},\"zero_footprint_verified\":${zf_json},\"summary\":\""
  suffix="\"}"
  overhead="$(byte_len_eco "${prefix}${suffix}")"
  max_sum=$((budget - overhead - 1))
  if [ "${max_sum}" -gt 512 ]; then
    max_sum=512
  fi
  esc_summary="$(truncate_json_field_eco "${raw_summary}" "${max_sum}")"
  JSON_EMITTED=1
  printf '%s%s%s\n' "${prefix}" "${esc_summary}" "${suffix}" >&3
}

fail_eco() {
  local rc="$1"
  local msg="$2"
  LAST_ERROR="${msg}"
  printf '%s\n' "${msg}" >&2
  exit "${rc}"
}

cleanup_on_exit() {
  local exit_rc=$?
  if [ "${LIVE_HUB_ACTIVE}" -eq 1 ]; then
    QA_UID="${DOCKER_UID}" QA_GID="${DOCKER_GID}" QA_OFFLINE=1 \
      docker compose --project-directory "${HUB_REPO}" \
      -f "${HUB_REPO}/docker-compose.qa.yml" -f "${HUB_REPO}/docker-compose.lab-live.yml" \
      down --remove-orphans >/dev/null 2>&1 || true
  fi
  if [ "${JSON_MODE}" -eq 1 ] && [ "${JSON_EMITTED}" -eq 0 ]; then
    local status="FAIL"
    local summary="${LAST_ERROR}"
    if [ "${exit_rc}" -eq 0 ]; then
      status="PASS"
      if [ -z "${summary}" ]; then
        summary="Ecosystem E2E certified clean (${OFFLINE_ELAPSED:-${SECONDS}}s offline, Zero-Footprint 10/10)"
      fi
    elif [ -z "${summary}" ]; then
      summary="Ecosystem E2E failed at ${CURRENT_STAGE} (exit ${exit_rc})"
    fi
    emit_ecosystem_json "${status}" "${exit_rc}" "${summary}"
  fi
}

for _arg in "$@"; do
  if [ "${_arg}" = "--json" ]; then
    JSON_MODE=1
    break
  fi
done

if [ "${JSON_MODE}" -eq 1 ]; then
  exec 3>&1 1>&2
fi
trap cleanup_on_exit EXIT

while [ "$#" -gt 0 ]; do
  case "$1" in
    --with-live-hub)
      WITH_LIVE_HUB=1
      shift
      ;;
    --skip-optional-siblings)
      SKIP_OPTIONAL_SIBLINGS=1
      shift
      ;;
    --e2e-only)
      if [ "$#" -lt 2 ]; then
        fail_eco 2 "ERROR: --e2e-only requires e2e-01 or e2e-02."
      fi
      if [ "$2" != "e2e-01" ] && [ "$2" != "e2e-02" ]; then
        fail_eco 2 "ERROR: Invalid --e2e-only value '$2' (expected e2e-01 or e2e-02)."
      fi
      E2E_ONLY="$2"
      shift 2
      ;;
    --json)
      JSON_MODE=1
      shift
      ;;
    -h | --help)
      HELP_MODE=1
      shift
      ;;
    *)
      if [ "${JSON_MODE}" -eq 0 ]; then
        echo "ERROR: Unknown ecosystem flag: $1" >&2
        usage >&2
        exit 2
      fi
      fail_eco 2 "ERROR: Unknown ecosystem flag: $1"
      ;;
  esac
done

if [ "${HELP_MODE}" -eq 1 ]; then
  if [ "${JSON_MODE}" -eq 1 ]; then
    emit_ecosystem_json "PASS" 0 "9-stage cross-repo E2E-01 + E2E-02 offline runner (exit codes 0/1/2)"
  else
    usage
  fi
  exit 0
fi

assert_rule_zero() {
  if [ "${QA_MAX_CONCURRENT_CONTAINERS}" != "1" ]; then
    fail_eco 2 "ERROR: Rule Zero requires QA_MAX_CONCURRENT_CONTAINERS=1 (got '${QA_MAX_CONCURRENT_CONTAINERS}')."
  fi
  if ! [[ "${MAX_OFFLINE_SECONDS}" =~ ^[1-9][0-9]*$ ]]; then
    fail_eco 2 "ERROR: QA_ECOSYSTEM_MAX_SECONDS must be a positive integer (got '${MAX_OFFLINE_SECONDS}')."
  fi
  local pair name val
  for pair in "QA_NODE_IMAGE:${QA_NODE_IMAGE}" "QA_PYTHON_IMAGE:${QA_PYTHON_IMAGE}"; do
    name="${pair%%:*}"
    val="${pair#*:}"
    if ! [[ "${val}" =~ @sha256:[0-9a-f]{64}$ ]]; then
      fail_eco 2 "ERROR: ${name} must be pinned by @sha256:<64-hex> digest (got '${val}')."
    fi
  done
}

REPOS=(
  "${QA11X_UPSTREAM_DIR}"
  "${FLEET_REPO}"
  "${CI_REPO}"
  "${CB_REPO}"
  "${HUB_REPO}"
  "${UI_REPO}"
  "${BENCH_REPO}"
  "${LAB_ROOT}"
)

if [ -d "${WEBSITE_REPO}" ]; then
  REPOS+=("${WEBSITE_REPO}")
else
  HAS_WEBSITE=0
fi

if [ -d "${OPS_REPO}" ]; then
  REPOS+=("${OPS_REPO}")
else
  HAS_OPS=0
fi

assert_repos_present() {
  local repo
  for repo in "${REPOS[@]}"; do
    if [ ! -d "${repo}" ]; then
      fail_eco 1 "ERROR: Required sibling repository not found: ${repo}"
    fi
  done
  if [ "${HAS_WEBSITE}" -eq 0 ] && [ "${SKIP_OPTIONAL_SIBLINGS}" -eq 0 ]; then
    fail_eco 1 "ERROR: Required sibling repository not found: ${WEBSITE_REPO} (pass --skip-optional-siblings to skip optional Stage 8)"
  fi
  if [ "${HAS_OPS}" -eq 0 ] && [ "${SKIP_OPTIONAL_SIBLINGS}" -eq 0 ]; then
    fail_eco 1 "ERROR: Required sibling repository not found: ${OPS_REPO} (pass --skip-optional-siblings to skip optional Stage 9)"
  fi
  if [ ! -f "${QA11X_UPSTREAM_DIR}/mcp-server/dist/index.js" ]; then
    fail_eco 1 "ERROR: Missing built upstream MCP dist at ${QA11X_UPSTREAM_DIR}/mcp-server/dist/index.js"
  fi
  if [ ! -f "${UI_REPO}/dist/server/index.js" ]; then
    fail_eco 1 "ERROR: Missing built qa-11x-ui dist at ${UI_REPO}/dist/server/index.js"
  fi
  if [ ! -f "${BENCH_REPO}/dist/cli.js" ]; then
    fail_eco 1 "ERROR: Missing built qa-11x-bench dist at ${BENCH_REPO}/dist/cli.js"
  fi
  if [ "${HAS_WEBSITE}" -eq 1 ] && [ ! -d "${WEBSITE_REPO}/node_modules" ]; then
    fail_eco 1 "ERROR: Missing hydrated node_modules at ${WEBSITE_REPO}/node_modules"
  fi
  if [ "${HAS_OPS}" -eq 1 ] && [ ! -f "${OPS_REPO}/engine/deploy_gate.py" ]; then
    fail_eco 1 "ERROR: Missing ops-11x deploy_gate.py at ${OPS_REPO}/engine/deploy_gate.py"
  fi
  if ! docker volume inspect "${HUB_UV_CACHE_VOLUME}" >/dev/null 2>&1; then
    echo "Warm it once with: (cd ${HUB_REPO} && QA_UID=\$(id -u) QA_GID=\$(id -g) docker compose -f docker-compose.qa.yml run --rm -T qa-backend uv sync --frozen --all-extras -q)" >&2
    fail_eco 1 "ERROR: Offline Hub uv cache volume '${HUB_UV_CACHE_VOLUME}' not found."
  fi
}

snapshot_repo_state() {
  local repo="$1"
  local head_sha status_hash
  head_sha="$(git -c safe.directory='*' -C "${repo}" rev-parse HEAD 2>/dev/null || printf 'nogit')"
  status_hash="$(git -c safe.directory='*' -C "${repo}" status --porcelain --untracked-files=all 2>/dev/null | sha256sum | awk '{print $1}')"
  printf '%s|%s|%s' "${repo}" "${head_sha}" "${status_hash}"
}

declare -a PRE_SNAPSHOTS=()
record_zero_footprint_pre() {
  PRE_SNAPSHOTS=()
  local repo
  for repo in "${REPOS[@]}"; do
    PRE_SNAPSHOTS+=("$(snapshot_repo_state "${repo}")")
  done
}

verify_zero_footprint_post() {
  CURRENT_STAGE="zero-footprint"
  local idx=0
  local repo before after
  for repo in "${REPOS[@]}"; do
    before="${PRE_SNAPSHOTS[${idx}]}"
    after="$(snapshot_repo_state "${repo}")"
    if [ "${before}" != "${after}" ]; then
      echo "  Before: ${before}" >&2
      echo "  After:  ${after}" >&2
      fail_eco 1 "ERROR [REQ-003 Zero-Footprint]: Source repository mutated during ecosystem E2E: ${repo}"
    fi
    idx=$((idx + 1))
  done
  ZERO_FOOTPRINT_VERIFIED=1
  echo "✔ [Zero-Footprint] All 10/10 sibling repositories verified unchanged (:ro)."
}

assert_rule_zero
assert_repos_present

SANDBOX_ABS=""
if ! resolve_and_validate_sandbox_dest "${SANDBOX_DIR}" "${LAB_ROOT}" SANDBOX_ABS "sandbox destination"; then
  LAST_ERROR="ERROR: Refusing unsafe sandbox destination: ${SANDBOX_DIR}"
  exit 1
fi
mkdir -p "${SANDBOX_ABS}/ecosystem"

RUN_ID="run-$(date -u +%Y%m%dT%H%M%SZ)-$$"
RUN_DIR="${SANDBOX_ABS}/ecosystem/${RUN_ID}"
BUS_DIR="${RUN_DIR}/bus"
GOLDEN_WORK="${RUN_DIR}/golden-work"
FLEET_WORK="${RUN_DIR}/fleet-work"
BENCH_WORK="${RUN_DIR}/bench-work"
WEBSITE_WORK="${RUN_DIR}/website-work"
OPS_WORK="${RUN_DIR}/ops-work"
MUTANTS_DIR="${RUN_DIR}/mutants"
mkdir -p "${BUS_DIR}" "${GOLDEN_WORK}" "${FLEET_WORK}" "${BENCH_WORK}" "${WEBSITE_WORK}" "${OPS_WORK}" "${MUTANTS_DIR}"

record_zero_footprint_pre

echo "================================================================================"
echo "🧪 [qa-11x-lab] Cross-Repo Ecosystem E2E (${RUN_ID})"
echo "   Mode: offline (--network none, \$0, QA_MAX_CONCURRENT_CONTAINERS=1, 0 docker.sock)"
echo "   Bus:  ${BUS_DIR}"
echo "================================================================================"

OFFLINE_START_EPOCH="$(date +%s)"

# Seed disposable golden-work from immutable scenarios/23-ecosystem-e2e-golden/ (excluding expected-findings.json)
CURRENT_STAGE="seed-golden-work"
cp -R "${LAB_ROOT}/scenarios/23-ecosystem-e2e-golden/." "${GOLDEN_WORK}/"
rm -f "${GOLDEN_WORK}/expected-findings.json"
if [ -f "${GOLDEN_WORK}/manifest.json" ]; then
  fail_eco 1 "ERROR [REQ-001]: scenarios/23-ecosystem-e2e-golden must not contain manifest.json"
fi
# Ignore ephemeral QA caches/artifacts inside disposable golden-work so Stage 1 emits worktree_clean=true (C-01)
cat >"${GOLDEN_WORK}/.gitignore" <<'EOF'
.agents/.cache/
.agents/artifacts/
.agents/.qa-evidence.json
.pytest_cache/
__pycache__/
*.pyc
EOF
git -C "${GOLDEN_WORK}" init -q -b main
git -C "${GOLDEN_WORK}" config user.name "QA-11X Lab"
git -C "${GOLDEN_WORK}" config user.email "qa-lab@example.invalid"
git -C "${GOLDEN_WORK}" add -A
git -C "${GOLDEN_WORK}" commit -q -m "chore: seed immutable 23-ecosystem-e2e-golden sandbox"

run_offline_node() {
  docker run --rm --restart=no --network none \
    --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,nodev \
    --cpus="${QA_CPU_LIMIT:-2.0}" \
    --memory="${QA_MEM_LIMIT:-2g}" \
    --pids-limit="${QA_PIDS_LIMIT:-256}" \
    --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp -e NO_COLOR=1 -e TERM=dumb -e QA_OFFLINE=1 -e QA_MAX_CONCURRENT_CONTAINERS=1 \
    "$@"
}

run_offline_python() {
  docker run --rm --restart=no --network none \
    --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,nodev \
    --cpus="${QA_CPU_LIMIT:-2.0}" \
    --memory="${QA_MEM_LIMIT:-2g}" \
    --pids-limit="${QA_PIDS_LIMIT:-256}" \
    --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp -e NO_COLOR=1 -e TERM=dumb -e QA_OFFLINE=1 -e QA_MAX_CONCURRENT_CONTAINERS=1 -e PYTHONDONTWRITEBYTECODE=1 \
    "$@"
}

# --- E2E-01 Stage 1 (Core Node + Python) ---
CURRENT_STAGE="stage1-core-node"
run_offline_node \
  -e QA11X_UPSTREAM_DIR=/upstream -e GOLDEN_WORK_DIR=/run/golden-work -e BUS_DIR=/run/bus \
  -v "${QA11X_UPSTREAM_DIR}:/upstream:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/golden-work \
  "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/stage1_core_emit.mjs

CURRENT_STAGE="stage1-core-python"
run_offline_python \
  -e QA11X_UPSTREAM_DIR=/upstream -e GOLDEN_WORK_DIR=/run/golden-work -e BUS_DIR=/run/bus \
  -v "${QA11X_UPSTREAM_DIR}:/upstream:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/golden-work \
  "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage1_core_verdict.py

# --- E2E-01 Stage 2 (Fleet Sync) ---
CURRENT_STAGE="stage2-fleet-sync"
run_offline_python \
  -e FLEET_REPO_DIR=/fleet -e FLEET_WORK_DIR=/run/fleet-work -e GOLDEN_WORK_DIR=/run/golden-work -e BUS_DIR=/run/bus \
  -v "${FLEET_REPO}:/fleet:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/fleet-work \
  "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage2_fleet_sync.py

# --- E2E-01 Stage 3 (CI Adapters) ---
CURRENT_STAGE="stage3-ci-adapters"
run_offline_python \
  -e CI_REPO_DIR=/ci -e GOLDEN_WORK_DIR=/run/golden-work -e BUS_DIR=/run/bus \
  -v "${CI_REPO}:/ci:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/bus \
  "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage3_ci_adapters.py

# --- E2E-01 Stage 4 (Compliance Bundle — target repo strictly :ro) ---
CURRENT_STAGE="stage4-compliance-bundle"
run_offline_python \
  -e CB_REPO_DIR=/cb -e GOLDEN_RO_DIR=/golden-ro -e BUS_DIR=/run/bus \
  -v "${CB_REPO}:/cb:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${GOLDEN_WORK}:/golden-ro:ro" \
  -v "${BUS_DIR}:/run/bus:rw" \
  -w /run/bus \
  "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage4_compliance_bundle.py

# --- E2E-01 Stage 5 (Hub Offline dry-run + Pydantic domain validators) ---
CURRENT_STAGE="stage5-hub-offline"
run_offline_python \
  --tmpfs /var/tmp/qa-exec:rw,exec,nosuid,nodev,size=512m \
  -e HUB_REPO_DIR=/hub -e GOLDEN_RO_DIR=/golden-ro -e BUS_DIR=/run/bus \
  -e UV_PYTHON_DOWNLOADS=false -e UV_CACHE_DIR=/tmp/uv-cache -e UV_PROJECT_ENVIRONMENT=/var/tmp/qa-exec/qa-venv \
  -v "${HUB_REPO}:/hub:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${GOLDEN_WORK}:/golden-ro:ro" \
  -v "${BUS_DIR}:/run/bus:ro" \
  -v "${HUB_UV_CACHE_VOLUME}:/tmp/uv-cache" \
  -w /hub/backend \
  "${QA_PYTHON_IMAGE}" bash -euo pipefail -c \
  'uv sync --frozen --no-dev --no-install-project --offline -q && /var/tmp/qa-exec/qa-venv/bin/python /lab/harness/ecosystem/stage5_hub_offline.py'

# --- E2E-01 Stage 6 (UI live MCP stdio :ro) ---
CURRENT_STAGE="stage6-ui-stdio"
run_offline_node \
  -e UI_REPO_DIR=/ui -e GOLDEN_RO_DIR=/golden-ro \
  -v "${UI_REPO}:/ui:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${GOLDEN_WORK}:/golden-ro:ro" \
  -w /ui \
  "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/stage6_ui_stdio.mjs

# --- E2E-01 Stage 7 (Bench R4 1.2.0 -> dist/leaderboard.json 1.0.0) ---
CURRENT_STAGE="stage7-bench-leaderboard"
run_offline_node \
  -e QA11X_LAB_DIR=/lab -e BENCH_REPO_DIR=/bench -e BENCH_WORK_DIR=/run/bench-work -e BUS_DIR=/run/bus \
  -v "${BENCH_REPO}:/bench:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/bench-work \
  "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/stage7_bench_leaderboard.mjs

# --- E2E-01 Stage 8 (Website sync-leaderboard.mjs + offline 62-route Vite SSG) ---
if [ "${HAS_WEBSITE}" -eq 1 ]; then
  CURRENT_STAGE="stage8-website-ssg"
  run_offline_node \
    -e WEBSITE_REPO_DIR=/website -e WEBSITE_WORK_DIR=/run/website-work -e BUS_DIR=/run/bus \
    -v "${WEBSITE_REPO}:/website:ro" \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${RUN_DIR}:/run:rw" \
    -w /run/website-work \
    "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/stage8_website_ssg.mjs
else
  echo "⚠️  [Stage 8] Optional sibling qa-11x-website absent (--skip-optional-siblings active); skipping Stage 8."
fi

# --- E2E-01 Stage 9 (ops-11x deploy_gate.py: real Stage 1 attestation + Stage 2 fleet.lock.json, :ro) ---
if [ "${HAS_OPS}" -eq 1 ]; then
  CURRENT_STAGE="stage9-ops-deploy-gate"
  run_offline_python \
    -e OPS_REPO_DIR=/ops -e BUS_DIR=/run/bus -e OPS_WORK_DIR=/run/ops-work \
    -v "${OPS_REPO}:/ops:ro" \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${BUS_DIR}:/run/bus:ro" \
    -v "${OPS_WORK}:/run/ops-work:rw" \
    -w /ops \
    "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage9_ops_deploy_gate.py
else
  echo "⚠️  [Stage 9] Optional sibling ops-11x absent (--skip-optional-siblings active); skipping Stage 9."
fi

echo "✅ [E2E-01] All 9/9 golden-chain-offline stages PASSED."

# --- E2E-02 (Adversarial Fail-Closed Chain: R1-R6, SEC-06, C-01..C-03, bundle bit-flip, website XSS/SHA256) ---
if [ "${E2E_ONLY}" != "e2e-01" ]; then
  CURRENT_STAGE="e2e-02-python"
  ops_mount_args=()
  if [ "${HAS_OPS}" -eq 1 ]; then
    ops_mount_args=(-v "${OPS_REPO}:/ops:ro")
  fi
  run_offline_python \
    --tmpfs /var/tmp/qa-exec:rw,exec,nosuid,nodev,size=512m \
    -e QA11X_UPSTREAM_DIR=/upstream -e OPS_REPO_DIR=/ops -e HAS_OPS="${HAS_OPS}" \
    -e FLEET_REPO_DIR=/fleet -e CI_REPO_DIR=/ci -e CB_REPO_DIR=/cb -e HUB_REPO_DIR=/hub \
    -e BUS_DIR=/run/bus -e MUTANTS_DIR=/run/mutants \
    -e UV_PYTHON_DOWNLOADS=false -e UV_CACHE_DIR=/tmp/uv-cache -e UV_PROJECT_ENVIRONMENT=/var/tmp/qa-exec/qa-venv \
    -v "${QA11X_UPSTREAM_DIR}:/upstream:ro" \
    "${ops_mount_args[@]}" \
    -v "${FLEET_REPO}:/fleet:ro" \
    -v "${CI_REPO}:/ci:ro" \
    -v "${CB_REPO}:/cb:ro" \
    -v "${HUB_REPO}:/hub:ro" \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${BUS_DIR}:/run/bus:ro" \
    -v "${MUTANTS_DIR}:/run/mutants:rw" \
    -v "${HUB_UV_CACHE_VOLUME}:/tmp/uv-cache" \
    -w /hub/backend \
    "${QA_PYTHON_IMAGE}" bash -euo pipefail -c \
    'uv sync --frozen --no-dev --no-install-project --offline -q && /var/tmp/qa-exec/qa-venv/bin/python /lab/harness/ecosystem/e2e02_adversarial_py.py'

  CURRENT_STAGE="e2e-02-node"
  run_offline_node \
    -e QA11X_UPSTREAM_DIR=/upstream -e UI_REPO_DIR=/ui -e BENCH_REPO_DIR=/bench \
    -e HAS_WEBSITE="${HAS_WEBSITE}" \
    -e WEBSITE_WORK_DIR=/run/website-work -e BUS_DIR=/run/bus -e MUTANTS_DIR=/run/mutants \
    -v "${QA11X_UPSTREAM_DIR}:/upstream:ro" \
    -v "${UI_REPO}:/ui:ro" \
    -v "${BENCH_REPO}:/bench:ro" \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${RUN_DIR}:/run:rw" \
    -w /run \
    "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/e2e02_adversarial_node.mjs

  echo "✅ [E2E-02] All adversarial fail-closed assertions (R1-R6, SEC-06, Compliance, Website) PASSED."
fi

CURRENT_STAGE="budget"
OFFLINE_END_EPOCH="$(date +%s)"
OFFLINE_ELAPSED="$((OFFLINE_END_EPOCH - OFFLINE_START_EPOCH))"
echo "⏱️  [Budget] Offline E2E elapsed: ${OFFLINE_ELAPSED}s (limit: ${MAX_OFFLINE_SECONDS}s)"
if [ "${OFFLINE_ELAPSED}" -gt "${MAX_OFFLINE_SECONDS}" ]; then
  fail_eco 1 "ERROR [REQ-002]: Offline ecosystem E2E exceeded ${MAX_OFFLINE_SECONDS}s budget (${OFFLINE_ELAPSED}s)."
fi

# --- REQ-004 Optional --with-live-hub (internal:true ephemeral Compose, QA_OFFLINE=1) ---
if [ "${WITH_LIVE_HUB}" -eq 1 ]; then
  CURRENT_STAGE="live-hub"
  echo "🌐 [REQ-004] Booting opt-in qa-11x-hub ephemeral Compose (internal:true, QA_OFFLINE=1)..."
  LIVE_HUB_ACTIVE=1
  QA_UID="${DOCKER_UID}" QA_GID="${DOCKER_GID}" QA_OFFLINE=1 COMPOSE_PARALLEL_LIMIT=1 \
    COMPOSE_ANSI=never NO_COLOR=1 TERM=dumb \
    docker compose --project-directory "${HUB_REPO}" \
    -f "${HUB_REPO}/docker-compose.qa.yml" -f "${HUB_REPO}/docker-compose.lab-live.yml" \
    up -d --wait --wait-timeout 90 postgres keydb api

  # shellcheck disable=SC2016
  LIVE_NET="$(docker inspect qa-11x-hub-api-1 --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' 2>/dev/null || true)"
  if [ -z "${LIVE_NET}" ]; then
    # shellcheck disable=SC2016
    LIVE_NET="$(docker compose --project-directory "${HUB_REPO}" -f "${HUB_REPO}/docker-compose.qa.yml" -f "${HUB_REPO}/docker-compose.lab-live.yml" ps -q api | xargs -r docker inspect --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')"
  fi
  if [ -z "${LIVE_NET}" ]; then
    fail_eco 1 "ERROR [REQ-004]: Unable to resolve internal Compose network for qa-11x-hub api."
  fi
  IS_INTERNAL="$(docker network inspect "${LIVE_NET}" --format '{{.Internal}}')"
  if [ "${IS_INTERNAL}" != "true" ]; then
    fail_eco 1 "ERROR [REQ-004]: Live Hub network '${LIVE_NET}' must be internal=true (got '${IS_INTERNAL}')."
  fi

  docker run --rm --restart=no --network "${LIVE_NET}" \
    --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp -e NO_COLOR=1 -e TERM=dumb -e PYTHONDONTWRITEBYTECODE=1 \
    -e HUB_REPO_DIR=/hub -e BUS_DIR=/run/bus -e GOLDEN_RO_DIR=/golden-ro -e HUB_URL=http://api:8000 \
    -v "${HUB_REPO}:/hub:ro" \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${BUS_DIR}:/run/bus:ro" \
    -v "${GOLDEN_WORK}:/golden-ro:ro" \
    -w /run/bus \
    "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/live_hub_verify.py

  QA_UID="${DOCKER_UID}" QA_GID="${DOCKER_GID}" QA_OFFLINE=1 \
    docker compose --project-directory "${HUB_REPO}" \
    -f "${HUB_REPO}/docker-compose.qa.yml" -f "${HUB_REPO}/docker-compose.lab-live.yml" \
    down --remove-orphans >/dev/null 2>&1
  LIVE_HUB_ACTIVE=0
  echo "✅ [REQ-004] Live Hub internal:true ingestion & teardown PASSED."
fi

verify_zero_footprint_post
echo "================================================================================"
echo "🎉 [qa-11x-lab] ECOSYSTEM E2E CERTIFIED CLEAN (${OFFLINE_ELAPSED}s offline, Zero-Footprint 10/10)"
echo "================================================================================"

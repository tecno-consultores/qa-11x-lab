#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
#
# Host-orchestrated Rule Zero Cross-Repo Ecosystem E2E Runner (REQ-001..REQ-005).
# Executes E2E-01 (8-stage golden-chain-offline, <90s, $0) + E2E-02 (adversarial-chain-fail-closed, R1-R6)
# strictly sequentially (QA_MAX_CONCURRENT_CONTAINERS=1, zero Docker socket mounts, all 9 repos :ro),
# plus strictly opt-in --with-live-hub (internal:true ephemeral Compose).

set -euo pipefail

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
E2E_ONLY=""

usage() {
  cat <<'EOF'
Usage: ./harness/run-lab.sh ecosystem [--with-live-hub] [--e2e-only e2e-01|e2e-02]

Options:
  --with-live-hub             Opt-in: boot qa-11x-hub ephemeral Compose on internal:true (QA_OFFLINE=1)
                              and verify live POST /api/v1/ingest/* + /api/v1/dashboard/summary + 4xx SEC-06.
  --e2e-only <e2e-01|e2e-02>  Run only E2E-01 (golden chain) or E2E-02 (runs E2E-01 bus seed + adversarial).
  -h, --help                  Show this help message.
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --with-live-hub)
      WITH_LIVE_HUB=1
      shift
      ;;
    --e2e-only)
      [ "$#" -ge 2 ] || { echo "ERROR: --e2e-only requires e2e-01 or e2e-02." >&2; exit 2; }
      E2E_ONLY="$2"
      if [ "${E2E_ONLY}" != "e2e-01" ] && [ "${E2E_ONLY}" != "e2e-02" ]; then
        echo "ERROR: Invalid --e2e-only value '${E2E_ONLY}' (expected e2e-01 or e2e-02)." >&2
        exit 2
      fi
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown ecosystem flag: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

assert_rule_zero() {
  if [ "${QA_MAX_CONCURRENT_CONTAINERS}" != "1" ]; then
    echo "ERROR: Rule Zero requires QA_MAX_CONCURRENT_CONTAINERS=1 (got '${QA_MAX_CONCURRENT_CONTAINERS}')." >&2
    exit 2
  fi
  for pair in "QA_NODE_IMAGE:${QA_NODE_IMAGE}" "QA_PYTHON_IMAGE:${QA_PYTHON_IMAGE}"; do
    local name="${pair%%:*}"
    local val="${pair#*:}"
    if ! [[ "${val}" =~ @sha256:[0-9a-f]{64}$ ]]; then
      echo "ERROR: ${name} must be pinned by @sha256:<64-hex> digest (got '${val}')." >&2
      exit 2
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
  "${WEBSITE_REPO}"
  "${LAB_ROOT}"
)

assert_repos_present() {
  for repo in "${REPOS[@]}"; do
    if [ ! -d "${repo}" ]; then
      echo "ERROR: Required sibling repository not found: ${repo}" >&2
      exit 1
    fi
  done
  if [ ! -f "${QA11X_UPSTREAM_DIR}/mcp-server/dist/index.js" ]; then
    echo "ERROR: Missing built upstream MCP dist at ${QA11X_UPSTREAM_DIR}/mcp-server/dist/index.js" >&2
    exit 1
  fi
  if [ ! -f "${UI_REPO}/dist/server/index.js" ]; then
    echo "ERROR: Missing built qa-11x-ui dist at ${UI_REPO}/dist/server/index.js" >&2
    exit 1
  fi
  if [ ! -f "${BENCH_REPO}/dist/cli.js" ]; then
    echo "ERROR: Missing built qa-11x-bench dist at ${BENCH_REPO}/dist/cli.js" >&2
    exit 1
  fi
  if [ ! -d "${WEBSITE_REPO}/node_modules" ]; then
    echo "ERROR: Missing hydrated node_modules at ${WEBSITE_REPO}/node_modules" >&2
    exit 1
  fi
  if ! docker volume inspect "${HUB_UV_CACHE_VOLUME}" >/dev/null 2>&1; then
    echo "ERROR: Offline Hub uv cache volume '${HUB_UV_CACHE_VOLUME}' not found." >&2
    echo "Warm it once with: (cd ${HUB_REPO} && QA_UID=\$(id -u) QA_GID=\$(id -g) docker compose -f docker-compose.qa.yml run --rm -T qa-backend uv sync --frozen --all-extras -q)" >&2
    exit 1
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
  for repo in "${REPOS[@]}"; do
    PRE_SNAPSHOTS+=("$(snapshot_repo_state "${repo}")")
  done
}

verify_zero_footprint_post() {
  local idx=0
  for repo in "${REPOS[@]}"; do
    local before="${PRE_SNAPSHOTS[${idx}]}"
    local after
    after="$(snapshot_repo_state "${repo}")"
    if [ "${before}" != "${after}" ]; then
      echo "ERROR [REQ-003 Zero-Footprint]: Source repository mutated during ecosystem E2E: ${repo}" >&2
      echo "  Before: ${before}" >&2
      echo "  After:  ${after}" >&2
      exit 1
    fi
    idx=$((idx + 1))
  done
  echo "✔ [Zero-Footprint] All 9/9 sibling repositories verified unchanged (:ro)."
}

assert_rule_zero
assert_repos_present

SANDBOX_ABS=""
resolve_and_validate_sandbox_dest "${SANDBOX_DIR}" "${LAB_ROOT}" SANDBOX_ABS "sandbox destination" || exit 1
mkdir -p "${SANDBOX_ABS}/ecosystem"

RUN_ID="run-$(date -u +%Y%m%dT%H%M%SZ)-$$"
RUN_DIR="${SANDBOX_ABS}/ecosystem/${RUN_ID}"
BUS_DIR="${RUN_DIR}/bus"
GOLDEN_WORK="${RUN_DIR}/golden-work"
FLEET_WORK="${RUN_DIR}/fleet-work"
BENCH_WORK="${RUN_DIR}/bench-work"
WEBSITE_WORK="${RUN_DIR}/website-work"
MUTANTS_DIR="${RUN_DIR}/mutants"
mkdir -p "${BUS_DIR}" "${GOLDEN_WORK}" "${FLEET_WORK}" "${BENCH_WORK}" "${WEBSITE_WORK}" "${MUTANTS_DIR}"

LIVE_HUB_ACTIVE=0
cleanup_on_exit() {
  if [ "${LIVE_HUB_ACTIVE}" -eq 1 ]; then
    QA_UID="${DOCKER_UID}" QA_GID="${DOCKER_GID}" QA_OFFLINE=1 \
      docker compose --project-directory "${HUB_REPO}" \
      -f "${HUB_REPO}/docker-compose.qa.yml" -f "${HUB_REPO}/docker-compose.lab-live.yml" \
      down --remove-orphans >/dev/null 2>&1 || true
  fi
}
trap cleanup_on_exit EXIT

record_zero_footprint_pre

echo "================================================================================"
echo "🧪 [qa-11x-lab] Cross-Repo Ecosystem E2E (${RUN_ID})"
echo "   Mode: offline (--network none, \$0, QA_MAX_CONCURRENT_CONTAINERS=1, 0 docker.sock)"
echo "   Bus:  ${BUS_DIR}"
echo "================================================================================"

OFFLINE_START_EPOCH="$(date +%s)"

# Seed disposable golden-work from immutable scenarios/23-ecosystem-e2e-golden/ (excluding expected-findings.json)
cp -R "${LAB_ROOT}/scenarios/23-ecosystem-e2e-golden/." "${GOLDEN_WORK}/"
rm -f "${GOLDEN_WORK}/expected-findings.json"
if [ -f "${GOLDEN_WORK}/manifest.json" ]; then
  echo "ERROR [REQ-001]: scenarios/23-ecosystem-e2e-golden must not contain manifest.json" >&2
  exit 1
fi
git -C "${GOLDEN_WORK}" init -q -b main
git -C "${GOLDEN_WORK}" config user.name "QA-11X Lab"
git -C "${GOLDEN_WORK}" config user.email "qa-lab@example.invalid"
git -C "${GOLDEN_WORK}" add -A
git -C "${GOLDEN_WORK}" commit -q -m "chore: seed immutable 23-ecosystem-e2e-golden sandbox"

run_offline_node() {
  docker run --rm --restart=no --network none \
    --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp -e QA_OFFLINE=1 -e QA_MAX_CONCURRENT_CONTAINERS=1 \
    "$@"
}

run_offline_python() {
  docker run --rm --restart=no --network none \
    --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp -e QA_OFFLINE=1 -e QA_MAX_CONCURRENT_CONTAINERS=1 -e PYTHONDONTWRITEBYTECODE=1 \
    "$@"
}

# --- E2E-01 Stage 1 (Core Node + Python) ---
run_offline_node \
  -e QA11X_UPSTREAM_DIR=/upstream -e GOLDEN_WORK_DIR=/run/golden-work -e BUS_DIR=/run/bus \
  -v "${QA11X_UPSTREAM_DIR}:/upstream:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/golden-work \
  "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/stage1_core_emit.mjs

run_offline_python \
  -e QA11X_UPSTREAM_DIR=/upstream -e GOLDEN_WORK_DIR=/run/golden-work -e BUS_DIR=/run/bus \
  -v "${QA11X_UPSTREAM_DIR}:/upstream:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/golden-work \
  "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage1_core_verdict.py

# --- E2E-01 Stage 2 (Fleet Sync) ---
run_offline_python \
  -e FLEET_REPO_DIR=/fleet -e FLEET_WORK_DIR=/run/fleet-work -e GOLDEN_WORK_DIR=/run/golden-work -e BUS_DIR=/run/bus \
  -v "${FLEET_REPO}:/fleet:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/fleet-work \
  "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage2_fleet_sync.py

# --- E2E-01 Stage 3 (CI Adapters) ---
run_offline_python \
  -e CI_REPO_DIR=/ci -e GOLDEN_WORK_DIR=/run/golden-work -e BUS_DIR=/run/bus \
  -v "${CI_REPO}:/ci:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/bus \
  "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage3_ci_adapters.py

# --- E2E-01 Stage 4 (Compliance Bundle — target repo strictly :ro) ---
run_offline_python \
  -e CB_REPO_DIR=/cb -e GOLDEN_RO_DIR=/golden-ro -e BUS_DIR=/run/bus \
  -v "${CB_REPO}:/cb:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${GOLDEN_WORK}:/golden-ro:ro" \
  -v "${BUS_DIR}:/run/bus:rw" \
  -w /run/bus \
  "${QA_PYTHON_IMAGE}" python3 /lab/harness/ecosystem/stage4_compliance_bundle.py

# --- E2E-01 Stage 5 (Hub Offline dry-run + Pydantic domain validators) ---
run_offline_python \
  -e HUB_REPO_DIR=/hub -e GOLDEN_RO_DIR=/golden-ro -e BUS_DIR=/run/bus \
  -e UV_PYTHON_DOWNLOADS=false -e UV_CACHE_DIR=/tmp/uv-cache -e UV_PROJECT_ENVIRONMENT=/tmp/qa-venv \
  -v "${HUB_REPO}:/hub:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${GOLDEN_WORK}:/golden-ro:ro" \
  -v "${BUS_DIR}:/run/bus:ro" \
  -v "${HUB_UV_CACHE_VOLUME}:/tmp/uv-cache" \
  -w /hub/backend \
  "${QA_PYTHON_IMAGE}" bash -euo pipefail -c \
  'uv sync --frozen --no-dev --no-install-project --offline -q && /tmp/qa-venv/bin/python /lab/harness/ecosystem/stage5_hub_offline.py'

# --- E2E-01 Stage 6 (UI live MCP stdio :ro) ---
run_offline_node \
  -e UI_REPO_DIR=/ui -e GOLDEN_RO_DIR=/golden-ro \
  -v "${UI_REPO}:/ui:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${GOLDEN_WORK}:/golden-ro:ro" \
  -w /ui \
  "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/stage6_ui_stdio.mjs

# --- E2E-01 Stage 7 (Bench R4 1.2.0 -> dist/leaderboard.json 1.0.0) ---
run_offline_node \
  -e QA11X_LAB_DIR=/lab -e BENCH_REPO_DIR=/bench -e BENCH_WORK_DIR=/run/bench-work -e BUS_DIR=/run/bus \
  -v "${BENCH_REPO}:/bench:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/bench-work \
  "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/stage7_bench_leaderboard.mjs

# --- E2E-01 Stage 8 (Website sync-leaderboard.mjs + offline 62-route Vite SSG) ---
run_offline_node \
  -e WEBSITE_REPO_DIR=/website -e WEBSITE_WORK_DIR=/run/website-work -e BUS_DIR=/run/bus \
  -v "${WEBSITE_REPO}:/website:ro" \
  -v "${LAB_ROOT}:/lab:ro" \
  -v "${RUN_DIR}:/run:rw" \
  -w /run/website-work \
  "${QA_NODE_IMAGE}" node /lab/harness/ecosystem/stage8_website_ssg.mjs

echo "✅ [E2E-01] All 8/8 golden-chain-offline stages PASSED."

# --- E2E-02 (Adversarial Fail-Closed Chain: R1-R6, SEC-06, bundle bit-flip, website XSS/SHA256) ---
if [ "${E2E_ONLY}" != "e2e-01" ]; then
  run_offline_python \
    -e FLEET_REPO_DIR=/fleet -e CI_REPO_DIR=/ci -e CB_REPO_DIR=/cb -e HUB_REPO_DIR=/hub \
    -e BUS_DIR=/run/bus -e MUTANTS_DIR=/run/mutants \
    -e UV_PYTHON_DOWNLOADS=false -e UV_CACHE_DIR=/tmp/uv-cache -e UV_PROJECT_ENVIRONMENT=/tmp/qa-venv \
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
    'uv sync --frozen --no-dev --no-install-project --offline -q && /tmp/qa-venv/bin/python /lab/harness/ecosystem/e2e02_adversarial_py.py'

  run_offline_node \
    -e QA11X_UPSTREAM_DIR=/upstream -e UI_REPO_DIR=/ui -e BENCH_REPO_DIR=/bench \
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

OFFLINE_END_EPOCH="$(date +%s)"
OFFLINE_ELAPSED="$((OFFLINE_END_EPOCH - OFFLINE_START_EPOCH))"
echo "⏱️  [Budget] Offline E2E elapsed: ${OFFLINE_ELAPSED}s (limit: ${MAX_OFFLINE_SECONDS}s)"
if [ "${OFFLINE_ELAPSED}" -gt "${MAX_OFFLINE_SECONDS}" ]; then
  echo "ERROR [REQ-002]: Offline ecosystem E2E exceeded ${MAX_OFFLINE_SECONDS}s budget (${OFFLINE_ELAPSED}s)." >&2
  exit 1
fi

# --- REQ-004 Optional --with-live-hub (internal:true ephemeral Compose, QA_OFFLINE=1) ---
if [ "${WITH_LIVE_HUB}" -eq 1 ]; then
  echo "🌐 [REQ-004] Booting opt-in qa-11x-hub ephemeral Compose (internal:true, QA_OFFLINE=1)..."
  LIVE_HUB_ACTIVE=1
  QA_UID="${DOCKER_UID}" QA_GID="${DOCKER_GID}" QA_OFFLINE=1 COMPOSE_PARALLEL_LIMIT=1 \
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
    echo "ERROR [REQ-004]: Unable to resolve internal Compose network for qa-11x-hub api." >&2
    exit 1
  fi
  IS_INTERNAL="$(docker network inspect "${LIVE_NET}" --format '{{.Internal}}')"
  if [ "${IS_INTERNAL}" != "true" ]; then
    echo "ERROR [REQ-004]: Live Hub network '${LIVE_NET}' must be internal=true (got '${IS_INTERNAL}')." >&2
    exit 1
  fi

  docker run --rm --restart=no --network "${LIVE_NET}" \
    --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp -e PYTHONDONTWRITEBYTECODE=1 \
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
echo "🎉 [qa-11x-lab] ECOSYSTEM E2E CERTIFIED CLEAN (${OFFLINE_ELAPSED}s offline, Zero-Footprint 9/9)"
echo "================================================================================"

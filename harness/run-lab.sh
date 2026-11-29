#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Zero-dependency Rule Zero runner for qa-11x-lab (works without host `make`).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

QA11X_UPSTREAM_DIR="${QA11X_UPSTREAM_DIR:-${LAB_ROOT}/../qa-testing-blueprints}"
SANDBOX_DIR="${SANDBOX_DIR:-/tmp/qa-11x-sandbox}"
QA_NODE_IMAGE="${QA_NODE_IMAGE:-sinfallas/base-node-ionic:26}"
QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS:-1}"

UPSTREAM_ABS="$(cd "${QA11X_UPSTREAM_DIR}" 2>/dev/null && pwd || printf '%s' "${QA11X_UPSTREAM_DIR}")"
SANDBOX_ABS="$(mkdir -p "$(dirname "${SANDBOX_DIR}")" >/dev/null 2>&1 && cd "$(dirname "${SANDBOX_DIR}")" && printf '%s/%s' "$(pwd)" "$(basename "${SANDBOX_DIR}")")"
DOCKER_BIN="${DOCKER_BIN:-$(command -v docker 2>/dev/null || echo /usr/bin/docker)}"
DOCKER_UID="$(id -u)"
DOCKER_GID="$(id -g)"
DOCKER_GROUP_ID="$(stat -c '%g' /var/run/docker.sock 2>/dev/null || echo 0)"

usage() {
  cat <<'EOF'
Usage: ./harness/run-lab.sh <command> [options]

Commands:
  sandbox [--scenario <name>]       Copy scenarios into sandbox with per-subproject .git repos
  local [--scenario <name>]         Spawn sandbox and run read-only MCP verification
  scenario <name>                   Alias for: local --scenario <name>
  graphs [--scenario <name>]        Run MCP verification with live Graphify AST builds
  mutations                         Run read-only + mutating/governance MCP suite
  mutations-only                    Run mutating/governance MCP suite only
  resources                         Run MCP resources (13/13) & --toolset (core|auto|full) checks
  cli                               Run @sinfallas/mcp-qa-11x CLI subcommand E2E suite
  images [--strict-present]         Verify offline contracts of cached sinfallas/* Docker images
  reverse-specs-selftest            Run deterministic reverse-specs output grader self-test
  benchmark-selftest                Run opt-in agentic A/B benchmark offline self-tests
  all                               Run full lab verification sequentially (MCP + CLI + grader)
  clean                             Safely purge sandbox directory
  help                              Show this help message
EOF
}

spawn_sandbox() {
  local scenario_name="${1:-}"
  if [ -n "${scenario_name}" ]; then
    "${SCRIPT_DIR}/spawn-sandbox.sh" --dest "${SANDBOX_ABS}" --scenario "${scenario_name}"
  else
    "${SCRIPT_DIR}/spawn-sandbox.sh" --dest "${SANDBOX_ABS}"
  fi
}

run_docker_node() {
  docker run --rm --restart=no --network none \
    --security-opt=no-new-privileges:true \
    --cap-drop=ALL \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp \
    -e QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS}" \
    -e QA11X_UPSTREAM_DIR=/upstream \
    -e QA11X_SANDBOX_DIR="${SANDBOX_ABS}" \
    -e QA11X_LAB_DIR=/lab \
    -e QA11X_LAB_HOST_DIR="${LAB_ROOT}" \
    -v "${UPSTREAM_ABS}:/upstream:ro" \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${SANDBOX_ABS}:${SANDBOX_ABS}:rw" \
    -w "${SANDBOX_ABS}" \
    "${QA_NODE_IMAGE}" \
    node "$@"
}

run_docker_node_with_sock() {
  if [ ! -S /var/run/docker.sock ]; then
    echo "ERROR: /var/run/docker.sock not found; required for graphs." >&2
    exit 1
  fi
  if [ ! -x "${DOCKER_BIN}" ]; then
    echo "ERROR: Host docker CLI binary not found at '${DOCKER_BIN}'." >&2
    exit 1
  fi
  docker run --rm --restart=no --network none \
    --security-opt=no-new-privileges:true \
    --cap-drop=ALL \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    --group-add "${DOCKER_GROUP_ID}" \
    -e HOME=/tmp \
    -e QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS}" \
    -e QA11X_UPSTREAM_DIR=/upstream \
    -e QA11X_SANDBOX_DIR="${SANDBOX_ABS}" \
    -e QA11X_LAB_DIR=/lab \
    -e QA11X_LAB_HOST_DIR="${LAB_ROOT}" \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "${DOCKER_BIN}:/usr/local/bin/docker:ro" \
    -v "${UPSTREAM_ABS}:/upstream:ro" \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${SANDBOX_ABS}:${SANDBOX_ABS}:rw" \
    -w "${SANDBOX_ABS}" \
    "${QA_NODE_IMAGE}" \
    node "$@"
}

parse_optional_scenario() {
  if [ "$#" -eq 0 ]; then
    return 0
  fi
  if [ "$#" -eq 2 ] && [ "$1" = "--scenario" ] && [ -n "$2" ]; then
    printf '%s' "$2"
    return 0
  fi
  echo "ERROR: Expected [--scenario <name>], got: $*" >&2
  exit 2
}

CMD="${1:-help}"
if [ "$#" -gt 0 ]; then
  shift
fi

case "${CMD}" in
  help|-h|--help)
    usage
    ;;
  sandbox)
    SCENARIO_ARG="$(parse_optional_scenario "$@")"
    spawn_sandbox "${SCENARIO_ARG}"
    ;;
  local)
    SCENARIO_ARG="$(parse_optional_scenario "$@")"
    spawn_sandbox "${SCENARIO_ARG}"
    if [ -n "${SCENARIO_ARG}" ]; then
      run_docker_node /lab/harness/verify-local-mcp.mjs --scenario "${SCENARIO_ARG}"
    else
      run_docker_node /lab/harness/verify-local-mcp.mjs
    fi
    ;;
  scenario)
    if [ "$#" -ne 1 ] || [ -z "${1:-}" ]; then
      echo "ERROR: 'scenario' requires a scenario directory name." >&2
      exit 2
    fi
    spawn_sandbox "$1"
    run_docker_node /lab/harness/verify-local-mcp.mjs --scenario "$1"
    ;;
  graphs)
    SCENARIO_ARG="$(parse_optional_scenario "$@")"
    spawn_sandbox "${SCENARIO_ARG}"
    if [ -n "${SCENARIO_ARG}" ]; then
      run_docker_node_with_sock /lab/harness/verify-local-mcp.mjs --with-graphs --scenario "${SCENARIO_ARG}"
    else
      run_docker_node_with_sock /lab/harness/verify-local-mcp.mjs --with-graphs
    fi
    ;;
  mutations)
    spawn_sandbox
    run_docker_node /lab/harness/verify-local-mcp.mjs --with-mutations
    ;;
  mutations-only)
    spawn_sandbox
    run_docker_node /lab/harness/verify-local-mcp.mjs --mutations-only
    ;;
  resources)
    spawn_sandbox
    run_docker_node /lab/harness/verify-local-mcp.mjs --resources-only
    ;;
  cli)
    if [ ! -f "${SCRIPT_DIR}/verify-cli.mjs" ]; then
      echo "ERROR: ${SCRIPT_DIR}/verify-cli.mjs does not exist yet." >&2
      exit 1
    fi
    spawn_sandbox
    run_docker_node /lab/harness/verify-cli.mjs
    ;;
  images)
    spawn_sandbox
    run_docker_node_with_sock /lab/harness/verify-docker-images.mjs "$@"
    ;;
  reverse-specs-selftest)
    if [ ! -f "${SCRIPT_DIR}/verify-reverse-specs-output.mjs" ]; then
      echo "ERROR: ${SCRIPT_DIR}/verify-reverse-specs-output.mjs does not exist yet." >&2
      exit 1
    fi
    spawn_sandbox
    run_docker_node /lab/harness/verify-reverse-specs-output.mjs --self-test --sandbox "${SANDBOX_ABS}"
    ;;
  benchmark-selftest)
    mkdir -p "${SANDBOX_ABS}"
    run_docker_node /lab/benchmarks/agentic/run.mjs --selftest
    run_docker_node /lab/benchmarks/agentic/compare.mjs --selftest
    ;;
  all)
    spawn_sandbox
    run_docker_node /lab/harness/verify-local-mcp.mjs --all
    if [ -f "${SCRIPT_DIR}/verify-cli.mjs" ]; then
      spawn_sandbox
      run_docker_node /lab/harness/verify-cli.mjs
    fi
    if [ -f "${SCRIPT_DIR}/verify-reverse-specs-output.mjs" ]; then
      spawn_sandbox
      run_docker_node /lab/harness/verify-reverse-specs-output.mjs --self-test --sandbox "${SANDBOX_ABS}"
    fi
    ;;
  clean)
    "${SCRIPT_DIR}/clean-sandbox.sh" --dest "${SANDBOX_ABS}"
    ;;
  *)
    echo "ERROR: Unknown command '${CMD}'." >&2
    usage >&2
    exit 2
    ;;
esac

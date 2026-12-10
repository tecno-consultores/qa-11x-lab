#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Zero-dependency Rule Zero runner for qa-11x-lab (works without host `make`).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

QA11X_UPSTREAM_DIR="${QA11X_UPSTREAM_DIR:-${LAB_ROOT}/../qa-testing-blueprints}"
SANDBOX_DIR="${SANDBOX_DIR:-/tmp/qa-11x-sandbox}"
QA_NODE_IMAGE="${QA_NODE_IMAGE:-sinfallas/base-node-ionic:26}"
QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE:-sinfallas/base-python-uv:3.15}"
QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS:-1}"

# shellcheck source=_sandbox-path-guard.sh
source "${SCRIPT_DIR}/_sandbox-path-guard.sh"

UPSTREAM_ABS="$(cd "${QA11X_UPSTREAM_DIR}" 2>/dev/null && pwd || printf '%s' "${QA11X_UPSTREAM_DIR}")"
SANDBOX_ABS=""
DOCKER_BIN="${DOCKER_BIN:-$(command -v docker 2>/dev/null || echo /usr/bin/docker)}"
DOCKER_UID="$(id -u)"
DOCKER_GID="$(id -g)"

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
  grade-reverse-specs --scenario <name> --analysis-dir <dir> [--sandbox-dir <dir>]
                                    Grade reverse-specs deliverables in ephemeral Docker
  dual-consumer                     Opt-in Python dual-consumer smoke without PYTHONPATH
  benchmark-selftest                Run opt-in agentic A/B benchmark offline self-tests
  all                               Run full lab verification sequentially (MCP + CLI + grader)
  clean                             Safely purge sandbox directory
  help                              Show this help message
EOF
}

resolve_sandbox_abs() {
  if [ -z "${SANDBOX_ABS}" ]; then
    resolve_and_validate_sandbox_dest "${SANDBOX_DIR}" "${LAB_ROOT}" SANDBOX_ABS "sandbox destination" || exit 1
  fi
}

ensure_sandbox_dir() {
  resolve_sandbox_abs
  mkdir -p "${SANDBOX_ABS}"
}

assert_no_extra_args() {
  local cmd_name="$1"
  shift
  if [ "$#" -gt 0 ]; then
    echo "ERROR: '${cmd_name}' does not accept extra arguments: $*" >&2
    exit 2
  fi
}

spawn_sandbox() {
  resolve_sandbox_abs
  local scenario_name="${1:-}"
  if [ -n "${scenario_name}" ]; then
    "${SCRIPT_DIR}/spawn-sandbox.sh" --dest "${SANDBOX_ABS}" --scenario "${scenario_name}"
  else
    "${SCRIPT_DIR}/spawn-sandbox.sh" --dest "${SANDBOX_ABS}"
  fi
}

run_docker_node() {
  ensure_sandbox_dir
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

run_docker_python() {
  ensure_sandbox_dir
  docker run --rm --restart=no --network none \
    --security-opt=no-new-privileges:true \
    --cap-drop=ALL \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp \
    -e PYTHONDONTWRITEBYTECODE=1 \
    -e QA11X_UPSTREAM_DIR=/upstream \
    -e QA11X_SANDBOX_DIR="${SANDBOX_ABS}" \
    -e QA11X_LAB_DIR=/lab \
    -v "${UPSTREAM_ABS}:/upstream:ro" \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${SANDBOX_ABS}:${SANDBOX_ABS}:rw" \
    -w "${SANDBOX_ABS}" \
    "${QA_PYTHON_IMAGE}" \
    python3 "$@"
}

run_docker_node_with_sock() {
  ensure_sandbox_dir
  if [ ! -S /var/run/docker.sock ]; then
    echo "ERROR: /var/run/docker.sock not found; required for Docker-socket checks." >&2
    exit 1
  fi
  if [ ! -x "${DOCKER_BIN}" ]; then
    echo "ERROR: Host docker CLI binary not found at '${DOCKER_BIN}'." >&2
    exit 1
  fi
  local docker_group_id
  docker_group_id="$(stat -c '%g' /var/run/docker.sock 2>/dev/null || stat -f '%g' /var/run/docker.sock 2>/dev/null || true)"
  if ! [[ "${docker_group_id}" =~ ^[0-9]+$ ]]; then
    echo "ERROR: Could not determine numeric group ID for /var/run/docker.sock." >&2
    exit 1
  fi
  if [ "${DOCKER_UID}" -ne 0 ] && [ "${docker_group_id}" -eq 0 ]; then
    echo "ERROR: Refusing --group-add 0 from /var/run/docker.sock for non-root UID ${DOCKER_UID}." >&2
    exit 1
  fi
  docker run --rm --restart=no --network none \
    --security-opt=no-new-privileges:true \
    --cap-drop=ALL \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    --group-add "${docker_group_id}" \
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
    assert_no_extra_args "${CMD}" "$@"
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
    assert_no_extra_args "${CMD}" "$@"
    spawn_sandbox
    run_docker_node /lab/harness/verify-local-mcp.mjs --with-mutations
    ;;
  mutations-only)
    assert_no_extra_args "${CMD}" "$@"
    spawn_sandbox
    run_docker_node /lab/harness/verify-local-mcp.mjs --mutations-only
    ;;
  resources)
    assert_no_extra_args "${CMD}" "$@"
    spawn_sandbox
    run_docker_node /lab/harness/verify-local-mcp.mjs --resources-only
    ;;
  cli)
    assert_no_extra_args "${CMD}" "$@"
    if [ ! -f "${SCRIPT_DIR}/verify-cli.mjs" ]; then
      echo "ERROR: ${SCRIPT_DIR}/verify-cli.mjs does not exist yet." >&2
      exit 1
    fi
    spawn_sandbox
    run_docker_node /lab/harness/verify-cli.mjs
    ;;
  images)
    ensure_sandbox_dir
    run_docker_node_with_sock /lab/harness/verify-docker-images.mjs "$@"
    ;;
  reverse-specs-selftest)
    assert_no_extra_args "${CMD}" "$@"
    if [ ! -f "${SCRIPT_DIR}/verify-reverse-specs-output.mjs" ]; then
      echo "ERROR: ${SCRIPT_DIR}/verify-reverse-specs-output.mjs does not exist yet." >&2
      exit 1
    fi
    ensure_sandbox_dir
    run_docker_node /lab/harness/verify-reverse-specs-output.mjs --self-test --sandbox "${SANDBOX_ABS}"
    ;;
  grade-reverse-specs)
    GRADE_SCENARIO=""
    GRADE_ANALYSIS=""
    GRADE_SANDBOX=""
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --scenario)
          [ "$#" -ge 2 ] || { echo "ERROR: Missing value for $1" >&2; exit 2; }
          GRADE_SCENARIO="$2"
          shift 2
          ;;
        --analysis-dir)
          [ "$#" -ge 2 ] || { echo "ERROR: Missing value for $1" >&2; exit 2; }
          GRADE_ANALYSIS="$2"
          shift 2
          ;;
        --sandbox|--sandbox-dir)
          [ "$#" -ge 2 ] || { echo "ERROR: Missing value for $1" >&2; exit 2; }
          GRADE_SANDBOX="$2"
          shift 2
          ;;
        *)
          echo "ERROR: Unknown flag for grade-reverse-specs: $1" >&2
          exit 2
          ;;
      esac
    done
    if [ -z "${GRADE_SCENARIO}" ] || [ -z "${GRADE_ANALYSIS}" ]; then
      echo "ERROR: Usage: ./harness/run-lab.sh grade-reverse-specs --scenario <name> --analysis-dir <dir> [--sandbox-dir <dir>]" >&2
      exit 2
    fi
    if [ ! -d "${GRADE_ANALYSIS}" ]; then
      echo "ERROR: Analysis directory not found: ${GRADE_ANALYSIS}" >&2
      exit 1
    fi
    GRADE_ANALYSIS_ABS="$(cd "${GRADE_ANALYSIS}" && pwd)"
    DOCKER_MOUNTS=(-v "${LAB_ROOT}:/lab:ro" -v "${GRADE_ANALYSIS_ABS}:/analysis:ro")
    GRADER_ARGS=(/lab/harness/verify-reverse-specs-output.mjs --scenario "${GRADE_SCENARIO}" --analysis-dir /analysis)
    if [ -n "${GRADE_SANDBOX}" ]; then
      if [ ! -d "${GRADE_SANDBOX}" ]; then
        echo "ERROR: Sandbox directory not found: ${GRADE_SANDBOX}" >&2
        exit 1
      fi
      GRADE_SANDBOX_ABS="$(cd "${GRADE_SANDBOX}" && pwd)"
      DOCKER_MOUNTS+=(-v "${GRADE_SANDBOX_ABS}:/sandbox-target:ro")
      GRADER_ARGS+=(--sandbox-dir /sandbox-target)
    fi
    docker run --rm --restart=no --network none \
      --security-opt=no-new-privileges:true \
      --cap-drop=ALL \
      -u "${DOCKER_UID}:${DOCKER_GID}" \
      -e HOME=/tmp \
      -e QA11X_LAB_DIR=/lab \
      "${DOCKER_MOUNTS[@]}" \
      -w /analysis \
      "${QA_NODE_IMAGE}" \
      node "${GRADER_ARGS[@]}"
    ;;
  dual-consumer)
    assert_no_extra_args "${CMD}" "$@"
    spawn_sandbox
    run_docker_python /lab/harness/verify-dual-consumer-parity.py
    ;;
  benchmark-selftest)
    assert_no_extra_args "${CMD}" "$@"
    ensure_sandbox_dir
    run_docker_node /lab/benchmarks/agentic/run.mjs --selftest
    run_docker_node /lab/benchmarks/agentic/compare.mjs --selftest
    ;;
  all)
    assert_no_extra_args "${CMD}" "$@"
    spawn_sandbox
    run_docker_node /lab/harness/verify-local-mcp.mjs --all
    run_docker_node /lab/harness/verify-cli.mjs
    run_docker_node /lab/harness/verify-reverse-specs-output.mjs --self-test --sandbox "${SANDBOX_ABS}"
    ;;
  clean)
    assert_no_extra_args "${CMD}" "$@"
    resolve_sandbox_abs
    "${SCRIPT_DIR}/clean-sandbox.sh" --dest "${SANDBOX_ABS}"
    ;;
  *)
    echo "ERROR: Unknown command '${CMD}'." >&2
    usage >&2
    exit 2
    ;;
esac

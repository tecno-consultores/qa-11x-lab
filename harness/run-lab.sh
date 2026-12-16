#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Zero-dependency Rule Zero runner for qa-11x-lab (works without host `make`).
# REQ-001 / REQ-002: Strictly serialized single-container orchestration from host Bash with @sha256: pinned images.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

QA11X_UPSTREAM_DIR="${QA11X_UPSTREAM_DIR:-${LAB_ROOT}/../qa-testing-blueprints}"
SANDBOX_DIR="${SANDBOX_DIR:-/tmp/qa-11x-sandbox}"
QA_NODE_IMAGE="${QA_NODE_IMAGE:-sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9}"
QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE:-sinfallas/base-python-uv:3.15@sha256:b7b2fe03853e3e26229d3f61bb0a92ccfae3251b450eb402cd5f9c57e0e530f7}"
QA_GRAPHIFY_IMAGE="${QA_GRAPHIFY_IMAGE:-sinfallas/remote-graphify:latest@sha256:25519c837d7a772de97928565ea9765ad3b87230a7c2d5160dc3f87e6065692c}"
QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS:-1}"

# shellcheck source=_sandbox-path-guard.sh
source "${SCRIPT_DIR}/_sandbox-path-guard.sh"

UPSTREAM_ABS="$(cd "${QA11X_UPSTREAM_DIR}" 2>/dev/null && pwd || printf '%s' "${QA11X_UPSTREAM_DIR}")"
SANDBOX_ABS=""
DOCKER_UID="$(id -u)"
DOCKER_GID="$(id -g)"

usage() {
  cat <<'EOF'
Usage: ./harness/run-lab.sh <command> [options]

Commands:
  sandbox [--scenario <name>]       Copy scenarios into sandbox with per-subproject .git repos
  local [--scenario <name>]         Spawn sandbox and run read-only MCP verification
  scenario <name>                   Alias for: local --scenario <name>
  graphs [--scenario <name>]        Pre-build Graphify AST caches (:ro) on host and run MCP verification
  mutations                         Run read-only + mutating/governance MCP suite
  mutations-only                    Run mutating/governance MCP suite only
  resources                         Run MCP resources (13/13) & --toolset (core|auto|full) checks
  cli                               Run @sinfallas/mcp-qa-11x CLI subcommand E2E suite
  images [--strict-present]         Verify offline contracts of cached sinfallas/* Docker images sequentially
  reverse-specs-selftest            Run deterministic reverse-specs output grader self-test
  grade-reverse-specs --scenario <name> --analysis-dir <dir> [--sandbox-dir <dir>]
                                    Grade reverse-specs deliverables in ephemeral Docker
  dual-consumer                     Opt-in Python dual-consumer smoke without PYTHONPATH
  benchmark-selftest                Run opt-in agentic A/B benchmark offline self-tests
  ecosystem [--with-live-hub]       Run 8-stage cross-repo E2E-01 + E2E-02 offline (<90s, :ro)
  all                               Run full lab verification sequentially (MCP + CLI + grader)
  clean                             Safely purge sandbox directory
  help                              Show this help message
EOF
}

assert_rule_zero_concurrency() {
  if [ "${QA_MAX_CONCURRENT_CONTAINERS}" != "1" ]; then
    echo "ERROR: Rule Zero requires QA_MAX_CONCURRENT_CONTAINERS=1 (got '${QA_MAX_CONCURRENT_CONTAINERS}')." >&2
    exit 2
  fi
}

assert_pinned_digest() {
  local var_name="$1"
  local img_ref="$2"
  if ! [[ "${img_ref}" =~ @sha256:[0-9a-f]{64}$ ]]; then
    echo "ERROR: ${var_name} must be pinned by immutable @sha256:<64-hex> digest (got '${img_ref}')." >&2
    exit 2
  fi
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
  assert_rule_zero_concurrency
  assert_pinned_digest "QA_NODE_IMAGE" "${QA_NODE_IMAGE}"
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
  assert_rule_zero_concurrency
  assert_pinned_digest "QA_PYTHON_IMAGE" "${QA_PYTHON_IMAGE}"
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

precompute_scenario_graphs() {
  local scenario_name="$1"
  local manifest="${LAB_ROOT}/scenarios/${scenario_name}/expected-findings.json"
  if [ ! -f "${manifest}" ] || ! grep -q '"kind"[[:space:]]*:[[:space:]]*"ecosystem"' "${manifest}"; then
    return 0
  fi

  assert_rule_zero_concurrency
  assert_pinned_digest "QA_GRAPHIFY_IMAGE" "${QA_GRAPHIFY_IMAGE}"
  local scenario_dir="${SANDBOX_ABS}/${scenario_name}"
  local graphs_root="${scenario_dir}/analisis/.graphs"
  mkdir -p "${graphs_root}"

  local child slug out_dir
  for child in "${scenario_dir}"/*; do
    [ -d "${child}" ] || continue
    slug="$(basename "${child}")"
    if [ "${slug}" = "analisis" ]; then
      continue
    fi
    out_dir="${graphs_root}/${slug}"
    mkdir -p "${out_dir}"
    echo "  [GRAPHIFY] Building AST graph for ${scenario_name}/${slug} (:ro)..."
    docker run --rm --restart=no --network none \
      --security-opt=no-new-privileges:true \
      --cap-drop=ALL \
      --memory=2g \
      --cpus=2.0 \
      --pids-limit=256 \
      -u "${DOCKER_UID}:${DOCKER_GID}" \
      -e HOME=/tmp \
      -e OLLAMA_BASE_URL= \
      -v "${child}:/src:ro" \
      -v "${out_dir}:/work/graphify-out" \
      -w /work \
      "${QA_GRAPHIFY_IMAGE}" \
      sh -c 'graphify extract /src --out /work --code-only --allow-dedup-shrink && graphify cluster-only /work && rm -rf /work/graphify-out/cache /work/graphify-out/20* /work/graphify-out/.graphify_* /work/graphify-out/.cloud-cta-shown'
  done
}

precompute_graphs() {
  local scenario_name="${1:-}"
  if [ -n "${scenario_name}" ]; then
    precompute_scenario_graphs "${scenario_name}"
    return 0
  fi
  local entry
  for entry in "${LAB_ROOT}/scenarios"/*; do
    [ -d "${entry}" ] || continue
    precompute_scenario_graphs "$(basename "${entry}")"
  done
}

is_root_image_user() {
  local user_spec="$1"
  [ -z "${user_spec}" ] || [ "${user_spec}" = "root" ] || [ "${user_spec}" = "0" ] || [[ "${user_spec}" == 0:* ]]
}

resolve_local_image_for_spec() {
  local refs_file="$1"
  local repo_name="$2"
  local local_images_file="$3"
  local out_ref_var="$4"
  local out_user_var="$5"
  local cand inspected_user

  if [ -f "${refs_file}" ]; then
    while IFS= read -r cand || [ -n "${cand}" ]; do
      [ -n "${cand}" ] || continue
      if inspected_user="$(docker image inspect --format '{{.Config.User}}' "${cand}" 2>/dev/null)"; then
        inspected_user="${inspected_user//$'\r'/}"
        printf -v "${out_ref_var}" '%s' "${cand}"
        printf -v "${out_user_var}" '%s' "${inspected_user:-root}"
        return 0
      fi
    done <"${refs_file}"
  fi

  local row_repo _row_tag row_digest row_id fallback_ref
  while IFS='|' read -r row_repo _row_tag row_digest row_id; do
    [ "${row_repo}" = "${repo_name}" ] || continue
    if [[ "${row_digest}" == sha256:* ]]; then
      fallback_ref="${row_repo}@${row_digest}"
    else
      fallback_ref="${row_id}"
    fi
    if inspected_user="$(docker image inspect --format '{{.Config.User}}' "${fallback_ref}" 2>/dev/null)"; then
      inspected_user="${inspected_user//$'\r'/}"
      printf -v "${out_ref_var}" '%s' "${fallback_ref}"
      printf -v "${out_user_var}" '%s' "${inspected_user:-root}"
      return 0
    fi
  done <"${local_images_file}"

  return 1
}

run_host_image_probes() {
  assert_rule_zero_concurrency
  ensure_sandbox_dir
  local strict_flags=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --strict-present)
        strict_flags+=(--strict-present)
        shift
        ;;
      *)
        echo "ERROR: Unknown flag for 'images': $1" >&2
        exit 2
        ;;
    esac
  done

  local plan_dir="${SANDBOX_ABS}/image-probes"
  local results_dir="${plan_dir}/results"
  rm -rf "${plan_dir}"
  mkdir -p "${results_dir}"

  run_docker_node /lab/harness/verify-docker-images.mjs --emit-plan --plan-dir "${plan_dir}"

  local local_images_file="${plan_dir}/local-images.txt"
  docker images --no-trunc --format '{{.Repository}}|{{.Tag}}|{{.Digest}}|{{.ID}}' >"${local_images_file}"

  local idx key val spec_name spec_repo spec_shell spec_allow_root spec_tmpfs spec_extra_ro_rel
  local resolved_ref default_user probe_cmd rc
  local extra_mounts=()
  while IFS= read -r idx || [ -n "${idx}" ]; do
    [ -n "${idx}" ] || continue
    spec_name=""
    spec_repo=""
    spec_shell="sh"
    spec_allow_root="0"
    spec_tmpfs="/tmp"
    spec_extra_ro_rel=""

    while IFS='=' read -r key val; do
      case "${key}" in
        NAME) spec_name="${val}" ;;
        REPO) spec_repo="${val}" ;;
        SHELL) spec_shell="${val}" ;;
        ALLOW_ROOT) spec_allow_root="${val}" ;;
        TMPFS) spec_tmpfs="${val}" ;;
        EXTRA_RO_REL) spec_extra_ro_rel="${val}" ;;
      esac
    done <"${plan_dir}/${idx}.meta"

    resolved_ref=""
    default_user=""
    if ! resolve_local_image_for_spec "${plan_dir}/${idx}.refs" "${spec_repo}" "${local_images_file}" resolved_ref default_user; then
      printf 'STATUS=SKIP\n' >"${results_dir}/${idx}.meta"
      continue
    fi

    if [ "${spec_allow_root}" != "1" ] && is_root_image_user "${default_user}"; then
      printf 'STATUS=FAIL\nREASON=non_root_default_user_required\nREF=%s\nDEFAULT_USER=%s\n' \
        "${resolved_ref}" "${default_user}" >"${results_dir}/${idx}.meta"
      continue
    fi

    extra_mounts=()
    if [ -n "${spec_extra_ro_rel}" ]; then
      extra_mounts+=(-v "${LAB_ROOT}/${spec_extra_ro_rel}")
    fi
    probe_cmd="$(cat "${plan_dir}/${idx}.probe.sh")"

    set +e
    docker run --rm --restart=no --network none \
      --security-opt=no-new-privileges:true \
      --cap-drop=ALL \
      -u "${DOCKER_UID}:${DOCKER_GID}" \
      -e HOME=/tmp \
      --read-only \
      --tmpfs "${spec_tmpfs}" \
      "${extra_mounts[@]+"${extra_mounts[@]}"}" \
      "${resolved_ref}" \
      "${spec_shell}" -c "${probe_cmd}" \
      >"${results_dir}/${idx}.stdout" 2>"${results_dir}/${idx}.stderr"
    rc=$?
    set -e

    printf 'STATUS=RAN\nREF=%s\nDEFAULT_USER=%s\nRC=%s\nNAME=%s\n' \
      "${resolved_ref}" "${default_user}" "${rc}" "${spec_name}" >"${results_dir}/${idx}.meta"
  done <"${plan_dir}/specs.list"

  run_docker_node /lab/harness/verify-docker-images.mjs --verify-results --plan-dir "${plan_dir}" \
    "${strict_flags[@]+"${strict_flags[@]}"}"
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
    precompute_graphs "${SCENARIO_ARG}"
    if [ -n "${SCENARIO_ARG}" ]; then
      run_docker_node /lab/harness/verify-local-mcp.mjs --with-graphs --precomputed-graphs --scenario "${SCENARIO_ARG}"
    else
      run_docker_node /lab/harness/verify-local-mcp.mjs --with-graphs --precomputed-graphs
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
    run_host_image_probes "$@"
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
    assert_rule_zero_concurrency
    assert_pinned_digest "QA_NODE_IMAGE" "${QA_NODE_IMAGE}"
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
  ecosystem)
    assert_rule_zero_concurrency
    assert_pinned_digest "QA_NODE_IMAGE" "${QA_NODE_IMAGE}"
    assert_pinned_digest "QA_PYTHON_IMAGE" "${QA_PYTHON_IMAGE}"
    QA11X_UPSTREAM_DIR="${UPSTREAM_ABS}" \
      SANDBOX_DIR="${SANDBOX_DIR}" \
      QA_NODE_IMAGE="${QA_NODE_IMAGE}" \
      QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE}" \
      QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS}" \
      "${SCRIPT_DIR}/ecosystem/run-ecosystem.sh" "$@"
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

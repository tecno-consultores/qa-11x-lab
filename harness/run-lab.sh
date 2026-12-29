#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Zero-dependency Rule Zero runner for qa-11x-lab (works without host `make`).
# REQ-001 / REQ-002: Strictly serialized single-container orchestration from host Bash with @sha256: pinned images.
set -euo pipefail

SECONDS=0
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
QUIET_MODE=0
JSON_MODE=0
TAIL_LINES=40
CUSTOM_LOG_DIR=""

QA11X_UPSTREAM_DIR="${QA11X_UPSTREAM_DIR:-${LAB_ROOT}/../qa-testing-blueprints}"
SANDBOX_DIR="${SANDBOX_DIR:-/tmp/qa-11x-sandbox}"
QA_NODE_IMAGE="${QA_NODE_IMAGE:-sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9}"
QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE:-sinfallas/base-python-uv:3.15@sha256:b7b2fe03853e3e26229d3f61bb0a92ccfae3251b450eb402cd5f9c57e0e530f7}"
QA_GRAPHIFY_IMAGE="${QA_GRAPHIFY_IMAGE:-sinfallas/remote-graphify:latest@sha256:25519c837d7a772de97928565ea9765ad3b87230a7c2d5160dc3f87e6065692c}"
QA_BASH_IMAGE="${QA_BASH_IMAGE:-sinfallas/base-bash-qa:latest@sha256:9aa9aff39303b33268917378585f1706cfec079a02aaabc6bf29c8df2cd5059d}"
QA_PW_IMAGE="${QA_PW_IMAGE:-mcr.microsoft.com/playwright:v1.65.2-noble@sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5}"
QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS:-1}"

# shellcheck source=_sandbox-path-guard.sh
source "${SCRIPT_DIR}/_sandbox-path-guard.sh"

UPSTREAM_ABS="$(cd "${QA11X_UPSTREAM_DIR}" 2>/dev/null && pwd || printf '%s' "${QA11X_UPSTREAM_DIR}")"
SANDBOX_ABS=""
DOCKER_UID="$(id -u)"
DOCKER_GID="$(id -g)"

usage() {
  cat <<'EOF'
Usage: ./harness/run-lab.sh [global-options] <command> [options] [--json]

Global options (QA-AI-TOKEN-ECON-01):
  -q, --quiet                       Pass-Quiet / Fail-Verbose mode (writes full log to sandbox .logs/
                                    and emits 1 line on PASS or bounded tail + log_path on FAIL)
  --json                            Accepted before or after <command>; implies --quiet and emits a
                                    single minified JSON object on stdout (<=2KB PASS, <=8KB FAIL, 0 ANSI)
  --tail <N>                        Number of trailing lines shown on failure (default: 40)
  --log-dir <dir>                   Custom log directory outside repo root (mode 0700, no symlinks)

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
  dual-consumer                     Python/TS dual-consumer parity (incl. convergence_loop_ctl & curia_tally)
  smoke-runtime                     Run real pytest + BATS runtime checks on executable scenarios (01/04/07/23/27)
  property-audit                    Opt-in Differential PBT (TS <-> Py) & metamorphic invariants on core parsers
  frontend-e2e                      Opt-in real Chromium E2E (WCAG 2.2, Reflow 320px, VRT, qps-ploc/RTL, DST, offline)
  runtime-stacks                    Opt-in sequential polyglot runtime checks on cached sinfallas/* images
  endurance                         Opt-in Socketless Chaos Proxy live loopback & bounded mini-soak (RSS/FD)
  benchmark-selftest                Run opt-in agentic A/B benchmark offline self-tests (anti-cheat + honeypots)
  ecosystem [--with-live-hub] [--e2e-only e2e-01|e2e-02]
                                    Run 9-stage cross-repo E2E-01 + E2E-02 offline (<90s, :ro)
  all                               Run full lab verification sequentially (MCP 01..28 + CLI + grader + dual-consumer + smoke-runtime)
  clean                             Safely purge sandbox directory
  help                              Show this help message

Exit codes:
  0  Command / verification passed
  1  Assertion, contract, or runtime verification failure
  2  Invalid CLI arguments, Rule Zero violation, or unpinned image digest

Examples:
  ./harness/run-lab.sh all
  ./harness/run-lab.sh local --scenario 07-compliant-enterprise-11x --json
  ./harness/run-lab.sh --json ecosystem --e2e-only e2e-01
  ./harness/run-lab.sh help --json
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

assert_upstream_env_safe() {
  if [ -e "${UPSTREAM_ABS}/.env" ]; then
    local mode
    mode="$(stat -c '%a' "${UPSTREAM_ABS}/.env" 2>/dev/null || echo '777')"
    case "${mode}" in
      600 | 400) ;;
      *)
        echo "ERROR [SEC-10]: ${UPSTREAM_ABS}/.env has overly permissive mode ${mode} (expected <=0600 or move to ~/.config/qa-11x/.env)." >&2
        exit 1
        ;;
    esac
  fi
}

run_docker_node() {
  assert_rule_zero_concurrency
  assert_pinned_digest "QA_NODE_IMAGE" "${QA_NODE_IMAGE}"
  assert_upstream_env_safe
  ensure_sandbox_dir
  local env_mask=()
  if [ -e "${UPSTREAM_ABS}/.env" ]; then
    env_mask=(-v "/dev/null:/upstream/.env:ro")
  fi
  docker run --rm --restart=no --network none \
    --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,nodev \
    --cpus="${QA_CPU_LIMIT:-2.0}" \
    --memory="${QA_MEM_LIMIT:-2g}" \
    --pids-limit="${QA_PIDS_LIMIT:-256}" \
    --security-opt=no-new-privileges:true \
    --cap-drop=ALL \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp \
    -e NO_COLOR=1 \
    -e TERM=dumb \
    -e QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS}" \
    -e QA11X_UPSTREAM_DIR=/upstream \
    -e QA11X_SANDBOX_DIR="${SANDBOX_ABS}" \
    -e QA11X_LAB_DIR=/lab \
    -e QA11X_LAB_HOST_DIR="${LAB_ROOT}" \
    -v "${UPSTREAM_ABS}:/upstream:ro" \
    ${env_mask[@]+"${env_mask[@]}"} \
    -v "${LAB_ROOT}:/lab:ro" \
    -v "${SANDBOX_ABS}:${SANDBOX_ABS}:rw" \
    -w "${SANDBOX_ABS}" \
    "${QA_NODE_IMAGE}" \
    node "$@"
}

run_docker_python() {
  assert_rule_zero_concurrency
  assert_pinned_digest "QA_PYTHON_IMAGE" "${QA_PYTHON_IMAGE}"
  assert_upstream_env_safe
  ensure_sandbox_dir
  local env_mask=()
  if [ -e "${UPSTREAM_ABS}/.env" ]; then
    env_mask=(-v "/dev/null:/upstream/.env:ro")
  fi
  docker run --rm --restart=no --network none \
    --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,nodev \
    --cpus="${QA_CPU_LIMIT:-2.0}" \
    --memory="${QA_MEM_LIMIT:-2g}" \
    --pids-limit="${QA_PIDS_LIMIT:-256}" \
    --security-opt=no-new-privileges:true \
    --cap-drop=ALL \
    -u "${DOCKER_UID}:${DOCKER_GID}" \
    -e HOME=/tmp \
    -e NO_COLOR=1 \
    -e TERM=dumb \
    -e PYTHONDONTWRITEBYTECODE=1 \
    -e QA11X_UPSTREAM_DIR=/upstream \
    -e QA11X_SANDBOX_DIR="${SANDBOX_ABS}" \
    -e QA11X_LAB_DIR=/lab \
    -v "${UPSTREAM_ABS}:/upstream:ro" \
    ${env_mask[@]+"${env_mask[@]}"} \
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
      -e NO_COLOR=1 \
      -e TERM=dumb \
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
  [ -z "${user_spec}" ] || [ "${user_spec}" = "root" ] || [ "${user_spec}" = "0" ] || [[ "${user_spec}" == 0:* ]] || [[ "${user_spec}" == root:* ]]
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

  local idx key val spec_name spec_repo spec_shell spec_entrypoint spec_allow_root spec_tmpfs spec_extra_ro_rel
  local resolved_ref default_user probe_cmd rc
  local extra_mounts=()
  local entrypoint_flags=()
  local run_cmd=()
  while IFS= read -r idx || [ -n "${idx}" ]; do
    [ -n "${idx}" ] || continue
    spec_name=""
    spec_repo=""
    spec_shell="sh"
    spec_entrypoint=""
    spec_allow_root="0"
    spec_tmpfs="/tmp"
    spec_extra_ro_rel=""

    while IFS='=' read -r key val; do
      case "${key}" in
        NAME) spec_name="${val}" ;;
        REPO) spec_repo="${val}" ;;
        SHELL) spec_shell="${val}" ;;
        ENTRYPOINT) spec_entrypoint="${val}" ;;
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

    entrypoint_flags=()
    if [ -n "${spec_entrypoint}" ]; then
      entrypoint_flags=(--entrypoint "${spec_entrypoint}")
      run_cmd=(-c "${probe_cmd}")
    else
      run_cmd=("${spec_shell}" -c "${probe_cmd}")
    fi

    set +e
    docker run --rm --restart=no --network none \
      --security-opt=no-new-privileges:true \
      --cap-drop=ALL \
      -u "${DOCKER_UID}:${DOCKER_GID}" \
      -e HOME=/tmp \
      -e NO_COLOR=1 \
      -e TERM=dumb \
      --read-only \
      --tmpfs "${spec_tmpfs}" \
      "${extra_mounts[@]+"${extra_mounts[@]}"}" \
      "${entrypoint_flags[@]+"${entrypoint_flags[@]}"}" \
      "${resolved_ref}" \
      "${run_cmd[@]}" \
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

byte_len_lab() {
  local LC_ALL=C
  printf '%d' "${#1}"
}

slice_tail_half_utf8_lab() {
  local LC_ALL=C.UTF-8
  local s="$1"
  local half=$((${#s} / 2))
  if [ "${half}" -le 0 ]; then
    return 0
  fi
  printf '%s' "${s:${half}}"
}

slice_head_half_utf8_lab() {
  local LC_ALL=C.UTF-8
  local s="$1"
  local half=$((${#s} / 2))
  if [ "${half}" -le 0 ]; then
    return 0
  fi
  printf '%s' "${s:0:${half}}"
}

strip_ansi_and_ctrl_lab() {
  printf '%s' "$1" |
    LC_ALL=C sed -E $'s/\x1B\\][^\x07\x1B]*(\x07|\x1B\\\\)//g; s/\x1B\\[[0-?]*[ -/]*[@-~]//g; s/\r//g' |
    LC_ALL=C tr -d '\000-\010\013\014\016-\037'
}

json_escape_lab() {
  local s
  s="$(strip_ansi_and_ctrl_lab "$1")"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\t'/\\t}"
  s="${s//$'\n'/\\n}"
  printf '%s' "${s}"
}

truncate_json_field_lab() {
  local raw="$1"
  local max_bytes="$2"
  if [ "${max_bytes}" -le 0 ]; then
    printf '%s' ""
    return 0
  fi
  local escaped bytes
  escaped="$(json_escape_lab "${raw}")"
  bytes="$(byte_len_lab "${escaped}")"
  local iter=0
  while [ "${bytes}" -gt "${max_bytes}" ] && [ "${iter}" -lt 24 ]; do
    raw="$(slice_head_half_utf8_lab "${raw}")"
    if [ -z "${raw}" ]; then
      printf '%s' ""
      return 0
    fi
    escaped="$(json_escape_lab "${raw}")"
    bytes="$(byte_len_lab "${escaped}")"
    iter=$((iter + 1))
  done
  if [ "${bytes}" -gt "${max_bytes}" ]; then
    printf '%s' ""
    return 0
  fi
  printf '%s' "${escaped}"
}

sanitize_lab_tail() {
  local file="$1"
  local max_lines="$2"
  LC_ALL=C sed -E $'s/\x1B\\][^\x07\x1B]*(\x07|\x1B\\\\)//g; s/\x1B\\[[0-?]*[ -/]*[@-~]//g; s/\r//g' "${file}" |
    LC_ALL=C tr -d '\000-\010\013\014\016-\037' |
    awk 'NF {print}' |
    tail -n "${max_lines}"
}

extract_lab_summary() {
  local file="$1"
  local prefer_error="$2"
  local fallback="$3"
  local line=""
  if [ -f "${file}" ]; then
    line="$(
      LC_ALL=C sed -E $'s/\x1B\\][^\x07\x1B]*(\x07|\x1B\\\\)//g; s/\x1B\\[[0-?]*[ -/]*[@-~]//g; s/\r//g' "${file}" |
        LC_ALL=C tr -d '\000-\010\013\014\016-\037' |
        awk -v err="${prefer_error}" '
          {
            gsub(/^[[:space:]]+|[[:space:]]+$/, "", $0)
            if ($0 == "" || $0 ~ /^[-=]{4,}$/) next
            last = $0
            if (err == "1" && ($0 ~ /^(ERROR|FAIL)/ || index($0, "AssertionError") > 0)) {
              err_line = $0
            }
          }
          END {
            if (err == "1" && err_line != "") print err_line
            else if (last != "") print last
          }
        '
    )"
  fi
  if [ -z "${line}" ]; then
    line="${fallback}"
  fi
  printf '%s' "${line}"
}

emit_error_json_lab() {
  local rc="$1"
  local cmd_label="$2"
  local msg="$3"
  local esc_cmd prefix suffix overhead max_sum esc_summary
  esc_cmd="$(json_escape_lab "${cmd_label}")"
  prefix="{\"schema_version\":\"1.0.0\",\"tool\":\"qa-11x-lab\",\"ok\":false,\"status\":\"FAIL\",\"command\":\"${esc_cmd}\",\"exit_code\":${rc},\"duration_seconds\":${SECONDS},\"duration_s\":${SECONDS},\"summary\":\""
  suffix="\"}"
  overhead="$(byte_len_lab "${prefix}${suffix}")"
  max_sum=$((2048 - overhead - 1))
  if [ "${max_sum}" -gt 512 ]; then
    max_sum=512
  fi
  esc_summary="$(truncate_json_field_lab "${msg}" "${max_sum}")"
  printf '%s%s%s\n' "${prefix}" "${esc_summary}" "${suffix}"
}

fail_cli_error() {
  local rc="$1"
  local msg="$2"
  local cmd_label="${3:-${CMD:-cli}}"
  if [ "${JSON_MODE}" -eq 1 ]; then
    emit_error_json_lab "${rc}" "${cmd_label}" "${msg}"
  else
    printf '%s\n' "${msg}" >&2
  fi
  exit "${rc}"
}

emit_help_json_lab() {
  printf '{"schema_version":"1.0.0","tool":"qa-11x-lab","ok":true,"status":"PASS","command":"help","exit_code":0,"duration_seconds":%d,"duration_s":%d,"summary":"qa-11x-lab Rule Zero runner (17 commands, exit codes 0/1/2)","commands":["sandbox","local","scenario","graphs","mutations","mutations-only","resources","cli","images","reverse-specs-selftest","grade-reverse-specs","dual-consumer","benchmark-selftest","ecosystem","all","clean","help"],"exit_codes":{"0":"pass","1":"verification_failed","2":"usage_or_policy_error"}}\n' \
    "${SECONDS}" "${SECONDS}"
}

validate_and_prepare_log_dir() {
  local requested="$1"
  local out_var="$2"
  local check_path="${requested%/}"
  while [ -n "${check_path}" ] && [ "${check_path}" != "/" ] && [ "${check_path}" != "." ]; do
    if [ -L "${check_path}" ]; then
      fail_cli_error 2 "ERROR: --log-dir (or ancestor) cannot be a symlink: ${check_path}"
    fi
    local parent_path="${check_path%/*}"
    [ "${parent_path}" = "${check_path}" ] && break
    check_path="${parent_path}"
  done
  case "${requested}" in
    "${LAB_ROOT}" | "${LAB_ROOT}/"*)
      fail_cli_error 2 "ERROR: --log-dir must stay outside qa-11x-lab repo root (Zero-Footprint): ${requested}"
      ;;
  esac
  if ! mkdir -p "${requested}" 2>/dev/null; then
    fail_cli_error 2 "ERROR: Unable to create --log-dir: ${requested}"
  fi
  chmod 0700 "${requested}" 2>/dev/null || true
  local resolved
  resolved="$(cd "${requested}" && pwd -P)"
  case "${resolved}" in
    "${LAB_ROOT}" | "${LAB_ROOT}/"*)
      fail_cli_error 2 "ERROR: --log-dir must stay outside qa-11x-lab repo root (Zero-Footprint): ${resolved}"
      ;;
  esac
  printf -v "${out_var}" '%s' "${resolved}"
}

CMD=""
_skip_next=0
for _arg in "$@"; do
  if [ "${_skip_next}" -eq 1 ]; then
    _skip_next=0
    continue
  fi
  case "${_arg}" in
    --)
      break
      ;;
    --tail | --log-dir | --scenario | --analysis-dir | --sandbox | --sandbox-dir | --e2e-only)
      _skip_next=1
      ;;
    --json)
      JSON_MODE=1
      QUIET_MODE=1
      break
      ;;
  esac
done

while [ "$#" -gt 0 ]; do
  case "$1" in
    -q | --quiet)
      QUIET_MODE=1
      shift
      ;;
    --json)
      QUIET_MODE=1
      JSON_MODE=1
      shift
      ;;
    --tail)
      if [ "$#" -lt 2 ] || ! [[ "$2" =~ ^[1-9][0-9]*$ ]]; then
        fail_cli_error 2 "ERROR: --tail requires a positive integer." "cli"
      fi
      TAIL_LINES="$2"
      shift 2
      ;;
    --log-dir)
      if [ "$#" -lt 2 ] || [ -z "$2" ]; then
        fail_cli_error 2 "ERROR: --log-dir requires a directory path." "cli"
      fi
      CUSTOM_LOG_DIR="$2"
      shift 2
      ;;
    --)
      shift
      break
      ;;
    *)
      break
      ;;
  esac
done

CMD="${1:-help}"
if [ "$#" -gt 0 ]; then
  shift
fi

CMD_ARGS=()
_after_ddash=0
_skip_next=0
while [ "$#" -gt 0 ]; do
  if [ "${_after_ddash}" -eq 1 ]; then
    CMD_ARGS+=("$1")
    shift
    continue
  fi
  if [ "${_skip_next}" -eq 1 ]; then
    CMD_ARGS+=("$1")
    _skip_next=0
    shift
    continue
  fi
  case "$1" in
    --)
      _after_ddash=1
      shift
      ;;
    --json)
      QUIET_MODE=1
      JSON_MODE=1
      shift
      ;;
    --scenario | --analysis-dir | --sandbox | --sandbox-dir | --e2e-only)
      CMD_ARGS+=("$1")
      _skip_next=1
      shift
      ;;
    *)
      CMD_ARGS+=("$1")
      shift
      ;;
  esac
done

dispatch_command() {
  local cmd="$1"
  shift
  case "${cmd}" in
    help | -h | --help)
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
            [ "$#" -ge 2 ] || {
              echo "ERROR: Missing value for $1" >&2; exit 2
            }
            GRADE_SCENARIO="$2"
            shift 2
            ;;
          --analysis-dir)
            [ "$#" -ge 2 ] || {
              echo "ERROR: Missing value for $1" >&2; exit 2
            }
            GRADE_ANALYSIS="$2"
            shift 2
            ;;
          --sandbox | --sandbox-dir)
            [ "$#" -ge 2 ] || {
              echo "ERROR: Missing value for $1" >&2; exit 2
            }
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
        -e NO_COLOR=1 \
        -e TERM=dumb \
        -e QA11X_LAB_DIR=/lab \
        "${DOCKER_MOUNTS[@]}" \
        -w /analysis \
        "${QA_NODE_IMAGE}" \
        node "${GRADER_ARGS[@]}"
      ;;
    dual-consumer)
      assert_no_extra_args "${CMD}" "$@"
      spawn_sandbox
      DUAL_BOUNDS_DIR="${SANDBOX_ABS}/.dual-consumer-boundaries"
      rm -rf "${DUAL_BOUNDS_DIR}"
      run_docker_python /lab/harness/verify-dual-consumer-parity.py --emit-boundaries-fixtures "${DUAL_BOUNDS_DIR}"
      run_docker_node /lab/harness/verify-dual-consumer-boundaries-ts.mjs --fixtures-dir "${DUAL_BOUNDS_DIR}"
      ;;
    smoke-runtime)
      assert_no_extra_args "${CMD}" "$@"
      assert_rule_zero_concurrency
      assert_pinned_digest "QA_PYTHON_IMAGE" "${QA_PYTHON_IMAGE}"
      assert_pinned_digest "QA_BASH_IMAGE" "${QA_BASH_IMAGE}"
      ensure_sandbox_dir
      docker run --rm --restart=no --network none \
        --read-only \
        --tmpfs /tmp:rw,noexec,nosuid,nodev \
        --cpus="${QA_CPU_LIMIT:-2.0}" \
        --memory="${QA_MEM_LIMIT:-2g}" \
        --pids-limit="${QA_PIDS_LIMIT:-256}" \
        --security-opt=no-new-privileges:true \
        --cap-drop=ALL \
        -u "${DOCKER_UID}:${DOCKER_GID}" \
        -e HOME=/tmp -e NO_COLOR=1 -e TERM=dumb -e PYTHONDONTWRITEBYTECODE=1 -e COVERAGE_FILE=/tmp/.coverage \
        -v "${LAB_ROOT}:/lab:ro" \
        -w /lab \
        "${QA_PYTHON_IMAGE}" \
        bash -euo pipefail -c '
          PYTHONPATH="/lab/scenarios/01-ecosystem-python-vue-ionic/api-fastapi" python3 -c "from src.services.pricing_a import calculate_order_total; assert calculate_order_total(\"SKU-STD\", 2) == 5000; assert calculate_order_total(\"SKU-STD\", 10) == 21250"
          for rel in \
            scenarios/04-python-cli-and-bash/py-core-lib \
            scenarios/07-compliant-enterprise-11x \
            scenarios/23-ecosystem-e2e-golden \
            scenarios/27-l14-pbt-order-evolution-and-traces/enterprise-l14-compliant; do
            PYTHONPATH="/lab/${rel}" pytest -q -p no:deepeval -o cache_dir=/tmp/pytest-cache --import-mode=importlib "/lab/${rel}/tests"
          done
        '
      docker run --rm --restart=no --network none \
        --read-only \
        --tmpfs /tmp:rw,noexec,nosuid,nodev \
        --cpus="${QA_CPU_LIMIT:-2.0}" \
        --memory="${QA_MEM_LIMIT:-1g}" \
        --pids-limit="${QA_PIDS_LIMIT:-128}" \
        --security-opt=no-new-privileges:true \
        --cap-drop=ALL \
        -u "${DOCKER_UID}:${DOCKER_GID}" \
        -e HOME=/tmp -e NO_COLOR=1 -e TERM=dumb \
        -v "${LAB_ROOT}/scenarios/04-python-cli-and-bash/ops-scripts:/work:ro" \
        -w /work \
        "${QA_BASH_IMAGE}" \
        bats test/rotate_logs.bats
      echo "PASS  smoke-runtime  pytest(01/04/07/23/27)=OK, bats(04/ops-scripts)=OK"
      ;;
    property-audit)
      assert_no_extra_args "${CMD}" "$@"
      ensure_sandbox_dir
      run_docker_node /lab/harness/verify-property-audit.mjs
      run_docker_python /lab/harness/verify-property-audit.py
      ;;
    frontend-e2e)
      assert_no_extra_args "${CMD}" "$@"
      assert_rule_zero_concurrency
      assert_pinned_digest "QA_PW_IMAGE" "${QA_PW_IMAGE}"
      docker run --rm --restart=no --network none \
        --read-only \
        --tmpfs /tmp:rw,noexec,nosuid,nodev \
        --shm-size=1g \
        --cpus="${QA_CPU_LIMIT:-2.0}" \
        --memory="${QA_MEM_LIMIT:-2g}" \
        --pids-limit="${QA_PIDS_LIMIT:-256}" \
        --security-opt=no-new-privileges:true \
        --cap-drop=ALL \
        -u "${DOCKER_UID}:${DOCKER_GID}" \
        -e HOME=/tmp -e NO_COLOR=1 -e TERM=dumb \
        -v "${LAB_ROOT}:/lab:ro" \
        -w /tmp \
        "${QA_PW_IMAGE}" \
        node /lab/harness/verify-frontend-e2e.mjs
      ;;
    runtime-stacks)
      assert_no_extra_args "${CMD}" "$@"
      QA_NODE_IMAGE="${QA_NODE_IMAGE}" \
        QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE}" \
        QA_BASH_IMAGE="${QA_BASH_IMAGE}" \
        QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS}" \
        "${SCRIPT_DIR}/verify-runtime-stacks.sh"
      ;;
    endurance)
      assert_no_extra_args "${CMD}" "$@"
      QA11X_UPSTREAM_DIR="${UPSTREAM_ABS}" \
        QA_PYTHON_IMAGE="${QA_PYTHON_IMAGE}" \
        QA_MAX_CONCURRENT_CONTAINERS="${QA_MAX_CONCURRENT_CONTAINERS}" \
        "${SCRIPT_DIR}/verify-endurance.sh"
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
      DUAL_BOUNDS_DIR="${SANDBOX_ABS}/.dual-consumer-boundaries"
      rm -rf "${DUAL_BOUNDS_DIR}"
      run_docker_python /lab/harness/verify-dual-consumer-parity.py --emit-boundaries-fixtures "${DUAL_BOUNDS_DIR}"
      run_docker_node /lab/harness/verify-dual-consumer-boundaries-ts.mjs --fixtures-dir "${DUAL_BOUNDS_DIR}"
      rm -rf "${DUAL_BOUNDS_DIR}"
      dispatch_command smoke-runtime
      ;;
    clean)
      assert_no_extra_args "${CMD}" "$@"
      resolve_sandbox_abs
      "${SCRIPT_DIR}/clean-sandbox.sh" --dest "${SANDBOX_ABS}"
      ;;
    *)
      echo "ERROR: Unknown command '${cmd}'." >&2
      usage >&2
      exit 2
      ;;
  esac
}

if [ "${CMD}" = "help" ] || [ "${CMD}" = "-h" ] || [ "${CMD}" = "--help" ]; then
  if [ "${JSON_MODE}" -eq 1 ]; then
    if [ "${#CMD_ARGS[@]}" -gt 0 ]; then
      fail_cli_error 2 "ERROR: '${CMD}' does not accept extra arguments: ${CMD_ARGS[*]}" "${CMD}"
    fi
    emit_help_json_lab
    exit 0
  fi
  dispatch_command "${CMD}" "${CMD_ARGS[@]+"${CMD_ARGS[@]}"}"
  exit 0
fi

if [ "${QUIET_MODE}" -eq 0 ]; then
  if [ -n "${CUSTOM_LOG_DIR}" ]; then
    _UNUSED_LOG_DIR=""
    validate_and_prepare_log_dir "${CUSTOM_LOG_DIR}" _UNUSED_LOG_DIR
  fi
  dispatch_command "${CMD}" "${CMD_ARGS[@]+"${CMD_ARGS[@]}"}"
  exit 0
fi

# Pass-Quiet / Fail-Verbose wrapper (QA-AI-TOKEN-ECON-01)
TEMP_CLEAN_LOG_DIR=""
EFFECTIVE_LOG_DIR=""
if [ -n "${CUSTOM_LOG_DIR}" ]; then
  validate_and_prepare_log_dir "${CUSTOM_LOG_DIR}" EFFECTIVE_LOG_DIR
elif [ "${CMD}" = "clean" ]; then
  TEMP_CLEAN_LOG_DIR="$(mktemp -d /tmp/qa-11x-lab-clean.XXXXXX)"
  chmod 0700 "${TEMP_CLEAN_LOG_DIR}"
  EFFECTIVE_LOG_DIR="${TEMP_CLEAN_LOG_DIR}"
else
  if ! resolve_and_validate_sandbox_dest "${SANDBOX_DIR}" "${LAB_ROOT}" SANDBOX_ABS "sandbox destination"; then
    if [ "${JSON_MODE}" -eq 1 ]; then
      emit_error_json_lab 1 "${CMD}" "ERROR: Refusing unsafe sandbox destination: ${SANDBOX_DIR}"
    fi
    exit 1
  fi
  mkdir -p "${SANDBOX_ABS}"
  validate_and_prepare_log_dir "${SANDBOX_ABS}/.logs" EFFECTIVE_LOG_DIR
fi

SAFE_CMD="${CMD//[^A-Za-z0-9._-]/_}"
LOG_FILE="${EFFECTIVE_LOG_DIR}/${SAFE_CMD}-$(date -u +'%Y%m%dT%H%M%SZ')-$$.log"
if [ -L "${LOG_FILE}" ]; then
  rm -f "${LOG_FILE}"
fi

set +e
(
  BUILDKIT_PROGRESS=plain COMPOSE_ANSI=never NO_COLOR=1 TERM=dumb \
    dispatch_command "${CMD}" "${CMD_ARGS[@]+"${CMD_ARGS[@]}"}"
) >"${LOG_FILE}" 2>&1
RUN_RC=$?
set -e
chmod 0600 "${LOG_FILE}" 2>/dev/null || true

if [ "${RUN_RC}" -eq 0 ]; then
  RAW_SUMMARY="$(extract_lab_summary "${LOG_FILE}" 0 "${CMD} completed successfully")"
  if [ -n "${TEMP_CLEAN_LOG_DIR}" ]; then
    rm -rf "${TEMP_CLEAN_LOG_DIR}"
    LOG_FILE=""
  fi
  if [ "${JSON_MODE}" -eq 1 ]; then
    ESC_CMD="$(json_escape_lab "${CMD}")"
    if [ -n "${LOG_FILE}" ]; then
      ESC_LOG="$(json_escape_lab "${LOG_FILE}")"
      PASS_PREFIX="{\"schema_version\":\"1.0.0\",\"tool\":\"qa-11x-lab\",\"ok\":true,\"status\":\"PASS\",\"command\":\"${ESC_CMD}\",\"exit_code\":0,\"duration_seconds\":${SECONDS},\"duration_s\":${SECONDS},\"summary\":\""
      PASS_SUFFIX="\",\"log_path\":\"${ESC_LOG}\"}"
    else
      PASS_PREFIX="{\"schema_version\":\"1.0.0\",\"tool\":\"qa-11x-lab\",\"ok\":true,\"status\":\"PASS\",\"command\":\"${ESC_CMD}\",\"exit_code\":0,\"duration_seconds\":${SECONDS},\"duration_s\":${SECONDS},\"summary\":\""
      PASS_SUFFIX="\"}"
    fi
    PASS_OVERHEAD="$(byte_len_lab "${PASS_PREFIX}${PASS_SUFFIX}")"
    if [ "${PASS_OVERHEAD}" -gt 2047 ] && [ -n "${LOG_FILE}" ]; then
      PASS_PREFIX="{\"schema_version\":\"1.0.0\",\"tool\":\"qa-11x-lab\",\"ok\":true,\"status\":\"PASS\",\"command\":\"${ESC_CMD}\",\"exit_code\":0,\"duration_seconds\":${SECONDS},\"duration_s\":${SECONDS},\"summary\":\""
      PASS_SUFFIX="\"}"
      PASS_OVERHEAD="$(byte_len_lab "${PASS_PREFIX}${PASS_SUFFIX}")"
    fi
    MAX_SUM_BYTES=$((2048 - PASS_OVERHEAD - 1))
    if [ "${MAX_SUM_BYTES}" -gt 256 ]; then
      MAX_SUM_BYTES=256
    fi
    ESC_SUMMARY="$(truncate_json_field_lab "${RAW_SUMMARY}" "${MAX_SUM_BYTES}")"
    printf '%s%s%s\n' "${PASS_PREFIX}" "${ESC_SUMMARY}" "${PASS_SUFFIX}"
  else
    if [ -n "${LOG_FILE}" ]; then
      printf 'PASS %-20s (%ds) log=%s\n' "${CMD}" "${SECONDS}" "${LOG_FILE}"
    else
      printf 'PASS %-20s (%ds)\n' "${CMD}" "${SECONDS}"
    fi
  fi
  exit 0
fi

TOTAL_LINES="$(awk 'END {print NR}' "${LOG_FILE}")"
RAW_TAIL="$(sanitize_lab_tail "${LOG_FILE}" "${TAIL_LINES}")"
REMAINING=0
TRUNCATED="false"
if [ "${TOTAL_LINES}" -gt "${TAIL_LINES}" ]; then
  REMAINING=$((TOTAL_LINES - TAIL_LINES))
  TRUNCATED="true"
fi

if [ "${JSON_MODE}" -eq 1 ]; then
  RAW_SUMMARY="$(extract_lab_summary "${LOG_FILE}" 1 "${CMD} failed with exit code ${RUN_RC}")"
  ESC_CMD="$(json_escape_lab "${CMD}")"
  ESC_LOG="$(json_escape_lab "${LOG_FILE}")"
  ESC_SUMMARY="$(truncate_json_field_lab "${RAW_SUMMARY}" 256)"
  PREFIX="{\"schema_version\":\"1.0.0\",\"tool\":\"qa-11x-lab\",\"ok\":false,\"status\":\"FAIL\",\"command\":\"${ESC_CMD}\",\"exit_code\":${RUN_RC},\"duration_seconds\":${SECONDS},\"duration_s\":${SECONDS},\"summary\":\"${ESC_SUMMARY}\",\"log_path\":\"${ESC_LOG}\",\"truncated\":false,\"remaining\":${REMAINING},\"tail\":\""
  SUFFIX="\"}"
  MAX_TAIL_BYTES=$((8191 - $(byte_len_lab "${PREFIX}${SUFFIX}")))
  if [ "${MAX_TAIL_BYTES}" -lt 0 ]; then
    MAX_TAIL_BYTES=0
  fi
  ESCAPED_TAIL="$(json_escape_lab "${RAW_TAIL}")"
  ESC_BYTES="$(byte_len_lab "${ESCAPED_TAIL}")"
  ITER=0
  while [ "${ESC_BYTES}" -gt "${MAX_TAIL_BYTES}" ] && [ "${ITER}" -lt 24 ]; do
    TRUNCATED="true"
    RAW_TAIL="$(slice_tail_half_utf8_lab "${RAW_TAIL}")"
    if [ -z "${RAW_TAIL}" ]; then
      ESCAPED_TAIL=""
      break
    fi
    if [[ "${RAW_TAIL}" == *$'\n'* ]]; then
      RAW_TAIL="${RAW_TAIL#*$'\n'}"
    fi
    ESCAPED_TAIL="$(json_escape_lab "${RAW_TAIL}")"
    ESC_BYTES="$(byte_len_lab "${ESCAPED_TAIL}")"
    ITER=$((ITER + 1))
  done
  if [ "${ESC_BYTES}" -gt "${MAX_TAIL_BYTES}" ]; then
    TRUNCATED="true"
    ESCAPED_TAIL=""
  fi
  printf '{"schema_version":"1.0.0","tool":"qa-11x-lab","ok":false,"status":"FAIL","command":"%s","exit_code":%d,"duration_seconds":%d,"duration_s":%d,"summary":"%s","log_path":"%s","truncated":%s,"remaining":%d,"tail":"%s"}\n' \
    "${ESC_CMD}" "${RUN_RC}" "${SECONDS}" "${SECONDS}" "${ESC_SUMMARY}" "${ESC_LOG}" "${TRUNCATED}" "${REMAINING}" "${ESCAPED_TAIL}"
else
  printf 'FAIL %-20s (exit=%d, duration=%ds, log=%s, showing last %d of %s lines)\n' \
    "${CMD}" "${RUN_RC}" "${SECONDS}" "${LOG_FILE}" "${TAIL_LINES}" "${TOTAL_LINES}" >&2
  printf '%s\n' "${RAW_TAIL}" >&2
fi
exit "${RUN_RC}"

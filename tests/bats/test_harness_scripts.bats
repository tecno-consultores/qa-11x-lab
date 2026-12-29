#!/usr/bin/env bats
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# BATS self-verification suite for qa-11x-lab shell harness scripts (CON-05, CON-19).

setup() {
  LAB_ROOT="$(cd "${BATS_TEST_DIRNAME}/../.." && pwd -P)"
  TMP_WORK="$(mktemp -d /tmp/qa-11x-lab-bats.XXXXXX)"
}

teardown() {
  rm -rf "${TMP_WORK}"
}

@test "sandbox-path-guard accepts /tmp subdir and rejects /, /tmp, traversal, and symlink ancestors" {
  run bash -euo pipefail -c '
    source "'"${LAB_ROOT}"'/harness/_sandbox-path-guard.sh"
    out=""
    resolve_and_validate_sandbox_dest "'"${TMP_WORK}"'/safe-box" "'"${LAB_ROOT}"'" out "sandbox"
    [ "${out}" = "'"${TMP_WORK}"'/safe-box" ]
  '
  [ "$status" -eq 0 ]

  for bad in "/" "/tmp" "/etc/passwd" "/tmp/../etc" "${LAB_ROOT}"; do
    run bash -euo pipefail -c '
      source "'"${LAB_ROOT}"'/harness/_sandbox-path-guard.sh"
      out=""
      resolve_and_validate_sandbox_dest "'"${bad}"'" "'"${LAB_ROOT}"'" out "sandbox"
    '
    [ "$status" -ne 0 ]
  done

  ln -s /etc "${TMP_WORK}/sym-escape"
  run bash -euo pipefail -c '
    source "'"${LAB_ROOT}"'/harness/_sandbox-path-guard.sh"
    out=""
    resolve_and_validate_sandbox_dest "'"${TMP_WORK}"'/sym-escape/nested" "'"${LAB_ROOT}"'" out "sandbox"
  '
  [ "$status" -ne 0 ]
}

@test "clean-sandbox.sh and spawn-sandbox.sh enforce sandbox containment and create git subprojects" {
  run bash "${LAB_ROOT}/harness/clean-sandbox.sh" --dest "/etc/not-allowed"
  [ "$status" -ne 0 ]

  run bash "${LAB_ROOT}/harness/spawn-sandbox.sh" --dest "${TMP_WORK}/sb" --scenario 01-ecosystem-python-vue-ionic
  [ "$status" -eq 0 ]
  [ -d "${TMP_WORK}/sb/01-ecosystem-python-vue-ionic" ]

  run bash "${LAB_ROOT}/harness/clean-sandbox.sh" --dest "${TMP_WORK}/sb"
  [ "$status" -eq 0 ]
  [ ! -e "${TMP_WORK}/sb" ]
}

@test "run-lab.sh rejects root:* users, symlink log-dir ancestors, and world-readable upstream .env" {
  run bash "${LAB_ROOT}/harness/run-lab.sh" --help
  [ "$status" -eq 0 ]
  [[ "$output" == *"Usage:"* ]]

  # Verify is_root_image_user blocks "", "root", "0", "0:1000", "root:root" and allows "1000:1000"
  run bash -euo pipefail -c '
    eval "$(awk "/^is_root_image_user\\(\\)/,/^}/" "'"${LAB_ROOT}"'/harness/run-lab.sh")"
    is_root_image_user ""
    is_root_image_user "root"
    is_root_image_user "0"
    is_root_image_user "0:1000"
    is_root_image_user "root:root"
    ! is_root_image_user "1000:1000"
  '
  [ "$status" -eq 0 ]

  # Symlink ancestor in --log-dir must fail closed
  ln -s /etc "${TMP_WORK}/sym-log"
  run bash "${LAB_ROOT}/harness/run-lab.sh" --log-dir "${TMP_WORK}/sym-log/sub" clean
  [ "$status" -ne 0 ]

  # Upstream .env with 0644 permissions must abort assert_upstream_env_safe
  mkdir -p "${TMP_WORK}/fake-upstream"
  printf 'DUMMY=1\n' >"${TMP_WORK}/fake-upstream/.env"
  chmod 0644 "${TMP_WORK}/fake-upstream/.env"
  run bash -euo pipefail -c '
    UPSTREAM_ABS="'"${TMP_WORK}"'/fake-upstream"
    eval "$(awk "/^assert_upstream_env_safe\\(\\)/,/^}/" "'"${LAB_ROOT}"'/harness/run-lab.sh")"
    assert_upstream_env_safe
  '
  [ "$status" -ne 0 ]
}

@test "run-ecosystem.sh supports --help --json and --skip-optional-siblings CLI flag parsing" {
  run bash "${LAB_ROOT}/harness/ecosystem/run-ecosystem.sh" --help --json
  [ "$status" -eq 0 ]
  [[ "$output" == *'"status":"PASS"'* ]]

  run bash "${LAB_ROOT}/harness/ecosystem/run-ecosystem.sh" --help
  [ "$status" -eq 0 ]
  [[ "$output" == *"--skip-optional-siblings"* ]]

  run bash "${LAB_ROOT}/harness/ecosystem/run-ecosystem.sh" --unknown-flag --json
  [ "$status" -eq 2 ]
}

@test "SPEC-LAB-V160 REQ-004: run-ecosystem.sh enforces --read-only and /var/tmp/qa-exec Python venv hardening" {
  grep -Fq -- "--read-only" "${LAB_ROOT}/harness/ecosystem/run-ecosystem.sh"
  grep -Fq -- "/var/tmp/qa-exec:rw,exec,nosuid,nodev" "${LAB_ROOT}/harness/ecosystem/run-ecosystem.sh"
  grep -Fq -- "UV_PROJECT_ENVIRONMENT=/var/tmp/qa-exec/qa-venv" "${LAB_ROOT}/harness/ecosystem/run-ecosystem.sh"
  ! grep -Fq -- "/var/run/docker.sock" "${LAB_ROOT}/harness/ecosystem/run-ecosystem.sh"
}

@test "SPEC-LAB-V160 REQ-007 & REQ-009: run-lab.sh exposes smoke-runtime and 4 opt-in profiles with zero docker.sock" {
  run bash "${LAB_ROOT}/harness/run-lab.sh" --help
  [ "$status" -eq 0 ]
  [[ "$output" == *"smoke-runtime"* ]]
  [[ "$output" == *"property-audit"* ]]
  [[ "$output" == *"frontend-e2e"* ]]
  [[ "$output" == *"runtime-stacks"* ]]
  [[ "$output" == *"endurance"* ]]

  for sh_file in \
    "${LAB_ROOT}/harness/verify-runtime-stacks.sh" \
    "${LAB_ROOT}/harness/verify-endurance.sh"; do
    [ -x "${sh_file}" ]
    ! grep -Fq -- "/var/run/docker.sock" "${sh_file}"
  done
}

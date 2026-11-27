#!/usr/bin/env bats

setup() {
  TEST_TMP_DIR="$(mktemp -d)"
  SCRIPT_PATH="${BATS_TEST_DIRNAME}/../scripts/rotate_logs.sh"
}

teardown() {
  rm -rf "${TEST_TMP_DIR}"
}

@test "fails with exit 1 when directory does not exist" {
  run "${SCRIPT_PATH}" --dir "${TEST_TMP_DIR}/nonexistent"
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"does not exist"* ]]
}

@test "rejects invalid max-files value" {
  run "${SCRIPT_PATH}" --dir "${TEST_TMP_DIR}" --max-files 0
  [ "${status}" -eq 2 ]
}

@test "dry-run reports files without deleting them" {
  touch "${TEST_TMP_DIR}/app-01.log" "${TEST_TMP_DIR}/app-02.log" "${TEST_TMP_DIR}/app-03.log"
  run "${SCRIPT_PATH}" --dir "${TEST_TMP_DIR}" --max-files 2 --dry-run
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"DRY_RUN: would remove"* ]]
  [ -f "${TEST_TMP_DIR}/app-01.log" ]
}

@test "prunes oldest logs when count exceeds max-files" {
  touch "${TEST_TMP_DIR}/app-01.log" "${TEST_TMP_DIR}/app-02.log" "${TEST_TMP_DIR}/app-03.log"
  run "${SCRIPT_PATH}" --dir "${TEST_TMP_DIR}" --max-files 2
  [ "${status}" -eq 0 ]
  [ ! -f "${TEST_TMP_DIR}/app-01.log" ]
  [ -f "${TEST_TMP_DIR}/app-02.log" ]
  [ -f "${TEST_TMP_DIR}/app-03.log" ]
}

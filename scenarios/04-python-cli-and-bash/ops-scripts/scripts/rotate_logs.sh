#!/usr/bin/env bash
# Deterministic log rotation helper for qa-11x-lab Scenario 04.
set -euo pipefail

LOG_DIR=""
MAX_FILES=5
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: rotate_logs.sh --dir <log_dir> [--max-files <N>] [--dry-run]
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dir)
      if [ "$#" -lt 2 ]; then
        echo "ERROR: --dir requires a directory argument" >&2
        exit 2
      fi
      LOG_DIR="$2"
      shift 2
      ;;
    --max-files)
      if [ "$#" -lt 2 ]; then
        echo "ERROR: --max-files requires a positive integer" >&2
        exit 2
      fi
      MAX_FILES="$2"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [ -z "${LOG_DIR}" ] || [ ! -d "${LOG_DIR}" ]; then
  echo "ERROR: Target log directory does not exist: ${LOG_DIR:-<empty>}" >&2
  exit 1
fi

if ! [[ "${MAX_FILES}" =~ ^[1-9][0-9]*$ ]]; then
  echo "ERROR: --max-files must be a positive integer, got: ${MAX_FILES}" >&2
  exit 2
fi

mapfile -t LOG_FILES < <(find "${LOG_DIR}" -maxdepth 1 -type f -name '*.log' | LC_ALL=C sort)

TOTAL="${#LOG_FILES[@]}"
if [ "${TOTAL}" -le "${MAX_FILES}" ]; then
  echo "OK: ${TOTAL} log file(s) within retention limit (${MAX_FILES})."
  exit 0
fi

PRUNE_COUNT=$((TOTAL - MAX_FILES))
for ((i = 0; i < PRUNE_COUNT; i++)); do
  TARGET="${LOG_FILES[$i]}"
  if [ "${DRY_RUN}" -eq 1 ]; then
    echo "DRY_RUN: would remove ${TARGET}"
  else
    rm -f -- "${TARGET}"
    echo "REMOVED: ${TARGET}"
  fi
done

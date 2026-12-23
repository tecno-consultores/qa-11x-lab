#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Safely purges the disposable qa-11x-lab sandbox directory.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
DEST="/tmp/qa-11x-sandbox"

usage() {
  cat <<'EOF'
Usage: clean-sandbox.sh [--dest <path>]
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

NORM_DEST=""
resolve_and_validate_sandbox_dest "${DEST}" "${LAB_ROOT}" NORM_DEST "clean destination" || exit 1

if [ -e "${NORM_DEST}" ]; then
  rm -rf -- "${NORM_DEST}"
  echo "Cleaned sandbox: ${NORM_DEST}"
else
  echo "Sandbox already clean: ${NORM_DEST}"
fi

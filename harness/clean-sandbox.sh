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
    -h|--help)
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

if [ -z "${DEST}" ] || [ "${DEST}" = "/" ] || [ "${DEST}" = "/tmp" ] || [ "${DEST}" = "${HOME:-}" ]; then
  echo "ERROR: Refusing unsafe clean destination: '${DEST}'" >&2
  exit 1
fi

if [[ "${DEST}" == *".."* ]]; then
  echo "ERROR: Refusing path traversal in destination: '${DEST}'" >&2
  exit 1
fi

if [[ "${DEST}" != /tmp/* ]] && [[ "${DEST}" != "${LAB_ROOT}/.sandbox"* ]]; then
  echo "ERROR: Clean destination must live under /tmp/ or ${LAB_ROOT}/.sandbox: '${DEST}'" >&2
  exit 1
fi

if [ -e "${DEST}" ]; then
  rm -rf -- "${DEST}"
  echo "Cleaned sandbox: ${DEST}"
else
  echo "Sandbox already clean: ${DEST}"
fi

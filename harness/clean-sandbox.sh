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

if [ -z "${DEST}" ] || [[ "${DEST}" == *".."* ]] || [[ "${DEST}" == *"/./"* ]] || [[ "${DEST}" == *"/." ]]; then
  echo "ERROR: Refusing unsafe clean destination: '${DEST}'" >&2
  exit 1
fi

NORM_DEST="${DEST}"
while [[ "${NORM_DEST}" == *"//"* ]]; do
  NORM_DEST="${NORM_DEST//\/\//\/}"
done
while [[ "${NORM_DEST}" == */ && "${NORM_DEST}" != "/" ]]; do
  NORM_DEST="${NORM_DEST%/}"
done

if [ -z "${NORM_DEST}" ] || [ "${NORM_DEST}" = "/" ] || [ "${NORM_DEST}" = "/tmp" ] || [ "${NORM_DEST}" = "${HOME:-}" ] || [ "${NORM_DEST}" = "${LAB_ROOT}" ]; then
  echo "ERROR: Refusing unsafe clean destination: '${DEST}'" >&2
  exit 1
fi

if [ -L "${NORM_DEST}" ]; then
  echo "ERROR: Refusing to delete symlink destination: '${NORM_DEST}'" >&2
  exit 1
fi

if [[ "${NORM_DEST}" != /tmp/* ]] && [ "${NORM_DEST}" != "${LAB_ROOT}/.sandbox" ] && [[ "${NORM_DEST}" != "${LAB_ROOT}/.sandbox/"* ]]; then
  echo "ERROR: Clean destination must live under /tmp/ or ${LAB_ROOT}/.sandbox: '${NORM_DEST}'" >&2
  exit 1
fi

if [ -e "${NORM_DEST}" ]; then
  rm -rf -- "${NORM_DEST}"
  echo "Cleaned sandbox: ${NORM_DEST}"
else
  echo "Sandbox already clean: ${NORM_DEST}"
fi

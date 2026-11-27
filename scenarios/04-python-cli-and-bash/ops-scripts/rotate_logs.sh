#!/usr/bin/env bash
set -euo pipefail

# Root wrapper delegating to scripts/rotate_logs.sh
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "${SCRIPT_DIR}/scripts/rotate_logs.sh" "$@"

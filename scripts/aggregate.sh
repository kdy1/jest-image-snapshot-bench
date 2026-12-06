#!/usr/bin/env bash
# Makes RESULTS.md (repository root) from the raw results in RESULTS_DIR.
#   scripts/aggregate.sh [output.md]
set -euo pipefail
. "$(dirname "$0")/common.sh"
node "$ROOT/bench/aggregate.mjs" "$RESULTS_DIR" "${1:-$ROOT/RESULTS.md}"

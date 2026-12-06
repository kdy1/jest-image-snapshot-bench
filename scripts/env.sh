#!/usr/bin/env bash
# Writes environment.json (CPU, OS, kernel, governor, versions) to RESULTS_DIR.
set -euo pipefail
. "$(dirname "$0")/common.sh"
node "$ROOT/bench/environment.js" | tee "$RESULTS_DIR/environment.json"

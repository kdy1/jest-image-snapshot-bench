#!/usr/bin/env bash
# Cost of one child process of runInProcess: false without image work
# (bench/child-cost.js). Writes child-cost.json and child-cost.log to
# RESULTS_DIR. ROUNDS (default 40) and WARMUP (default 5) set the rounds.
set -euo pipefail
. "$(dirname "$0")/common.sh"
{
  load_line
  node "$ROOT/bench/child-cost.js" --rounds "${ROUNDS:-40}" --warmup "${WARMUP:-5}" --out "$RESULTS_DIR/child-cost.json"
} 2>&1 | sanitize | tee "$RESULTS_DIR/child-cost.log"

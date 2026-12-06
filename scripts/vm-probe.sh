#!/usr/bin/env bash
# Probes of the in-process slowdown. The same work (bench/probe-work.js: pngjs
# read, pixelmatch, pngjs write of one full page, and three plain loops) runs:
#   - in plain Node.js and in vm contexts like the one of Jest
#     (bench/vm-probe.js, one process for each setup), and
#   - in a real Jest test (bench/jest-probe), in band and in a worker, with
#     globalsCleanup 'soft' (the Jest 30 default) and 'off'.
# Writes vm-probe.log and vm-probe.jsonl to RESULTS_DIR.
set -euo pipefail
. "$(dirname "$0")/common.sh"
need_fixtures
OUTDIR="$RESULTS_DIR/vm-probe"
mkdir -p "$OUTDIR"
rm -f "$OUTDIR/vm-probe.jsonl"
export PROBE_JSON="$OUTDIR/vm-probe.jsonl"
REPS="${REPS:-3}"
{
  load_line
  for s in plain vm-object vm-proxy vm-proxy-localmath vm-dontcontextify protect; do
    node "$ROOT/bench/vm-probe.js" "$s" --reps "$REPS"
  done
  JEST="node $ROOT/stock/node_modules/jest/bin/jest.js --config $ROOT/bench/jest-probe/jest.config.js"
  for cleanup in soft off; do
    PROBE_GLOBALS_CLEANUP=$cleanup PROBE_LABEL="jest-$cleanup-inband" PROBE_REPS="$REPS" $JEST --runInBand 2>&1 | grep -v '^\s*$' | grep -E "^jest-|Tests:"
    # --workerIdleMemoryLimit makes Jest use a worker even for one test file.
    PROBE_GLOBALS_CLEANUP=$cleanup PROBE_LABEL="jest-$cleanup-worker" PROBE_REPS="$REPS" $JEST --maxWorkers=1 --workerIdleMemoryLimit=64GB 2>&1 | grep -v '^\s*$' | grep -E "^jest-|Tests:"
  done
} 2>&1 | sanitize | tee "$OUTDIR/vm-probe.log"

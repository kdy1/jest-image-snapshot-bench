#!/usr/bin/env bash
# Correctness checks with Jest, for each scenario and runInProcess mode:
#
# - Both variants record pass/fail and the failure message of every
#   assertion (BENCH_RECORD). The records must be identical. The message
#   contains diffRatio * 100 and diffPixelCount, or the two sizes.
# - The anyformat variant runs with a guard that makes every require of
#   pngjs, pixelmatch, glur, or ssim.js throw: moduleNameMapper in the Jest
#   module registry (BENCH_FORBID_LEGACY=1) and a --require preload in
#   NODE_OPTIONS, which also covers the diff-process.js children. The suite
#   must still pass.
# - Control: the stock variant with the same guard must fail.
# - The direct calls (bench/micro.js) of the anyformat variant pass under the
#   preload guard.
#
# Records and logs go to out/records/.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REC="$ROOT/out/records"
rm -rf "$REC"; mkdir -p "$REC"
GUARD="--require $ROOT/verify/forbid-legacy-preload.js"
status=0
for scenario in match match-reencoded mismatch; do
  for mode in child inprocess; do
    BENCH_RECORD="$REC/stock-$scenario-$mode.jsonl" \
      "$ROOT/run.sh" jest stock "$scenario" "$mode" > "$REC/stock-$scenario-$mode.log" 2>&1 \
      || { echo "FAIL stock $scenario $mode (see out/records/stock-$scenario-$mode.log)"; status=1; }
    BENCH_RECORD="$REC/anyformat-$scenario-$mode.jsonl" BENCH_FORBID_LEGACY=1 NODE_OPTIONS="$GUARD" \
      "$ROOT/run.sh" jest anyformat "$scenario" "$mode" > "$REC/anyformat-$scenario-$mode.log" 2>&1 \
      || { echo "FAIL anyformat (guarded) $scenario $mode (see out/records/anyformat-$scenario-$mode.log)"; status=1; }
    node "$ROOT/verify/compare-records.js" "$REC/stock-$scenario-$mode.jsonl" "$REC/anyformat-$scenario-$mode.jsonl" || status=1
  done
done
for mode in child inprocess; do
  if BENCH_FORBID_LEGACY=1 NODE_OPTIONS="$GUARD" "$ROOT/run.sh" jest stock mismatch "$mode" > "$REC/control-$mode.log" 2>&1; then
    echo "FAIL the guard did not catch pngjs/pixelmatch in the stock variant ($mode)"; status=1
  else
    echo "control: the guarded stock variant fails as expected ($mode): $(grep -c 'forbidden module' "$REC/control-$mode.log") guard errors"
  fi
done
for scenario in match match-reencoded mismatch; do
  for mode in child inprocess; do
    NODE_OPTIONS="$GUARD" "$ROOT/run.sh" micro anyformat "$scenario" "$mode" > /dev/null \
      || { echo "FAIL guarded direct calls: anyformat $scenario $mode"; status=1; }
  done
done
echo "guarded direct calls of the anyformat variant: done"
[ $status -eq 0 ] && echo "verify-jest: all checks passed"
exit $status

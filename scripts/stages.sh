#!/usr/bin/env bash
# Time of each step in plain Node.js (bench/stages.js), for the same-size
# cases of match-reencoded and mismatch:
#   stock, anyformat one-call and two-call (each also with RAYON_NUM_THREADS=1),
#   and anyformat (default flow) with each JIS_ANYFORMAT_PNG_COMPRESSION level
#   (mismatch only), which also gives the diff sizes.
# Then bench/compare-outputs.js: the cost of diff: 'raw' and decoded: true on
# the pass path, with default threads and with RAYON_NUM_THREADS=1.
# Writes stages/*.json and stages.log to RESULTS_DIR. PASSES and WARMUP_PASSES
# override the passes (default 10 and 2).
set -euo pipefail
. "$(dirname "$0")/common.sh"
need_fixtures
D="$RESULTS_DIR/stages"
mkdir -p "$D"
S="node $ROOT/bench/stages.js --warmup ${WARMUP_PASSES:-2} --passes ${PASSES:-10}"
{
  for s in match-reencoded mismatch; do for k in component viewport fullpage; do
    load_line
    $S --variant stock --scenario $s --kind $k --out "$D/stock-$s-$k.json"
    for f in one-call two-call; do
      JIS_ANYFORMAT_FLOW=$f $S --variant anyformat --scenario $s --kind $k --out "$D/anyformat-$f-$s-$k.json"
      JIS_ANYFORMAT_FLOW=$f RAYON_NUM_THREADS=1 $S --variant anyformat --scenario $s --kind $k --out "$D/anyformat-$f-rayon1-$s-$k.json"
    done
  done; done
  for c in none fastest fast balanced high; do for k in component viewport fullpage; do
    load_line
    JIS_ANYFORMAT_PNG_COMPRESSION=$c $S --variant anyformat --scenario mismatch --kind $k --out "$D/encode-$c-$k.json"
  done; done
  load_line
  C="node $ROOT/bench/compare-outputs.js --warmup ${WARMUP_PASSES:-2} --passes ${PASSES:-10}"
  $C --out "$D/compare-outputs.json"
  RAYON_NUM_THREADS=1 $C --out "$D/compare-outputs-rayon1.json"
} 2>&1 | sanitize | tee "$RESULTS_DIR/stages.log"

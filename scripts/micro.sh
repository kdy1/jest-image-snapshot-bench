#!/usr/bin/env bash
# Direct calls without Jest (bench/micro.js): every scenario, mode, and kind,
# one process at a time. Configurations:
#   stock
#   anyformat          the defaults of the patch
#   anyformat-rayon1   RAYON_NUM_THREADS=1 (one compare thread)
#   anyformat-<flow>   the other JIS_ANYFORMAT_FLOW (not for match: both flows
#                      take the byte-identical shortcut there)
# Writes micro/<config>-<scenario>-<mode>-<kind>.json and micro.log to
# RESULTS_DIR. PASSES and WARMUP_PASSES override the measured and warm-up
# passes of every kind (for a short smoke run).
set -euo pipefail
. "$(dirname "$0")/common.sh"
need_fixtures
mkdir -p "$RESULTS_DIR/micro"
default_flow=$(grep -o "JIS_ANYFORMAT_FLOW || '[a-z-]*'" "$(readlink -f "$ROOT/anyformat/node_modules/jest-image-snapshot")/src/diff-snapshot.js" | grep -o "'.*'" | tr -d "'")
other_flow=$([ "$default_flow" = one-call ] && echo two-call || echo one-call)
declare -A N_PASSES=([component]=30 [viewport]=15 [fullpage]=10)
declare -A N_WARM=([component]=3 [viewport]=3 [fullpage]=2)
{
  echo "default flow: $default_flow"
  for s in match match-reencoded mismatch; do for m in inprocess child; do for k in component viewport fullpage; do
    for cfg in stock anyformat anyformat-rayon1 "anyformat-$other_flow"; do
      [[ $s == match && $cfg != stock && $cfg != anyformat ]] && continue
      load_line
      env=()
      case $cfg in
        anyformat-rayon1) env=(RAYON_NUM_THREADS=1) ;;
        anyformat-*-call) env=(JIS_ANYFORMAT_FLOW=$other_flow) ;;
      esac
      env "${env[@]}" node "$ROOT/bench/micro.js" --variant "${cfg%%-*}" --scenario $s --mode $m --kind $k \
        --warmup "${WARMUP_PASSES:-${N_WARM[$k]}}" --passes "${PASSES:-${N_PASSES[$k]}}" --out "$RESULTS_DIR/micro/$cfg-$s-$m-$k.json"
    done
  done; done; done
} 2>&1 | sanitize | tee "$RESULTS_DIR/micro.log"

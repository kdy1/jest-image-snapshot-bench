#!/usr/bin/env bash
# End-to-end series: whole Jest runs (64 assertions each), timed from the
# outside. Each group runs interleaved (see bench/e2e.mjs).
#
#   scripts/e2e.sh <group>...
#
# Groups:
#   workers8     every scenario and mode, stock and anyformat, 8 Jest workers;
#                anyformat also with RAYON_NUM_THREADS=1 (except match)
#   workers1     the same with 1 Jest worker, without stock mismatch inprocess
#   workers1-slow  stock and anyformat mismatch inprocess with 1 worker. The
#                stock run takes about 6 minutes, so this group uses
#                WARMUP=1 RUNS=4 unless they are set.
#   flow         anyformat one-call against two-call (JIS_ANYFORMAT_FLOW),
#                every scenario and mode, 8 workers and 1 worker
#   compression  mismatch child, 8 workers: stock and every
#                JIS_ANYFORMAT_PNG_COMPRESSION level, then the total size of the
#                64 diff files of each
#   compression-w1  the same with 1 worker, without the sizes
#
# WARMUP (default 2) and RUNS (default 10) set the rounds. Results go to
# RESULTS_DIR (e2e-<group>.json, e2e-<group>.log, logs/<group>/).
set -euo pipefail
. "$(dirname "$0")/common.sh"
need_fixtures
[ $# -ge 1 ] || { sed -n '2,25p' "$0" >&2; exit 2; }
J="$ROOT/run.sh jest"
W1="BENCH_JEST_WORKERS=1"

series() {
  local name="$1" warm="$2" runs="$3"
  shift 3
  { load_line; node "$ROOT/bench/e2e.mjs" --name "$name" --out "$RESULTS_DIR" --warmup "$warm" --runs "$runs" -- "$@"; } \
    2>&1 | sanitize | tee "$RESULTS_DIR/e2e-$name.log"
}

for group in "$@"; do
  args=()
  case $group in
  workers8|workers1)
    p=""; sfx=""
    [ "$group" = workers1 ] && { p="$W1 "; sfx="-w1"; }
    for s in match match-reencoded mismatch; do for m in child inprocess; do
      if [[ ! ($group == workers1 && $s == mismatch && $m == inprocess) ]]; then
        args+=("$s-$m-stock$sfx=$p$J stock $s $m")
      fi
      args+=("$s-$m-anyformat$sfx=$p$J anyformat $s $m")
      [[ $s != match ]] && args+=("$s-$m-anyformat-rayon1$sfx=${p}RAYON_NUM_THREADS=1 $J anyformat $s $m")
    done; done
    series "$group" "${WARMUP:-2}" "${RUNS:-10}" "${args[@]}" ;;
  workers1-slow)
    series "$group" "${WARMUP:-1}" "${RUNS:-4}" \
      "mismatch-inprocess-stock-w1=$W1 $J stock mismatch inprocess" \
      "mismatch-inprocess-anyformat-w1=$W1 $J anyformat mismatch inprocess" \
      "mismatch-inprocess-anyformat-rayon1-w1=$W1 RAYON_NUM_THREADS=1 $J anyformat mismatch inprocess" ;;
  flow)
    for w in 8 1; do for s in match match-reencoded mismatch; do for m in child inprocess; do for f in one-call two-call; do
      args+=("$s-$m-anyformat-$f-w$w=BENCH_JEST_WORKERS=$w JIS_ANYFORMAT_FLOW=$f $J anyformat $s $m")
    done; done; done; done
    series "$group" "${WARMUP:-2}" "${RUNS:-10}" "${args[@]}" ;;
  compression|compression-w1)
    p=""; sfx=""
    [ "$group" = compression-w1 ] && { p="$W1 "; sfx="-w1"; }
    args=("mismatch-child-stock$sfx=$p$J stock mismatch child")
    for c in none fastest fast balanced high; do
      args+=("mismatch-child-anyformat-$c$sfx=${p}JIS_ANYFORMAT_PNG_COMPRESSION=$c $J anyformat mismatch child")
    done
    series "$group" "${WARMUP:-2}" "${RUNS:-10}" "${args[@]}"
    [ "$group" = compression-w1 ] && continue
    # Diff sizes: one more run of each, then the total size of the 64 files.
    for c in stock none fastest fast balanced high; do
      if [ "$c" = stock ]; then
        $J stock mismatch child >/dev/null 2>&1; d="$ROOT/out/stock/mismatch-child/diff"
      else
        JIS_ANYFORMAT_PNG_COMPRESSION=$c $J anyformat mismatch child >/dev/null 2>&1; d="$ROOT/out/anyformat/mismatch-child/diff"
      fi
      echo "{\"setting\":\"$c\",\"files\":$(find "$d" -name '*.png' | wc -l),\"bytes\":$(find "$d" -name '*.png' -printf '%s\n' | awk '{s+=$1} END {print s}')}"
    done | tee "$RESULTS_DIR/diff-sizes.jsonl" ;;
  *) echo "unknown group $group" >&2; exit 2 ;;
  esac
done

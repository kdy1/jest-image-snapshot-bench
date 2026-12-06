#!/usr/bin/env bash
# Runs one variant of the benchmark once. It does not time anything.
#
#   ./run.sh jest  <variant> <scenario> <mode> [jest args...]
#   ./run.sh micro <variant> <scenario> <mode> [--iterations N] [--kind K]
#
#   variant   stock | anyformat
#   scenario  match | match-reencoded | mismatch
#   mode      child (runInProcess: false, the default of jest-image-snapshot)
#             | inprocess (runInProcess: true)
#
# Jest scheduling (jest only). Both variants schedule the same way:
#   BENCH_JEST_SCHEDULE=workers (default): BENCH_JEST_WORKERS workers (default
#       8, one for each test file). --workerIdleMemoryLimit=64GB turns off the
#       Jest heuristic that runs fast suites in band from its timing cache.
#   BENCH_JEST_SCHEDULE=inband: --runInBand, one process, no workers.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

usage() { sed -n '2,17p' "$0" >&2; exit 2; }
[ $# -ge 4 ] || usage
kind="$1" variant="$2" scenario="$3" mode="$4"
shift 4

case "$variant" in stock|anyformat) ;; *) usage ;; esac
case "$scenario" in match|match-reencoded|mismatch) ;; *) usage ;; esac
case "$mode" in
  child) export BENCH_RUN_IN_PROCESS=0 ;;
  inprocess) export BENCH_RUN_IN_PROCESS=1 ;;
  *) usage ;;
esac

case "$kind" in
  jest)
    case "${BENCH_JEST_SCHEDULE:-workers}" in
      workers) schedule=(--maxWorkers="${BENCH_JEST_WORKERS:-8}" --workerIdleMemoryLimit=64GB) ;;
      inband) schedule=(--runInBand) ;;
      *) echo "unknown BENCH_JEST_SCHEDULE" >&2; exit 2 ;;
    esac
    cd "$ROOT/$variant"
    exec node node_modules/jest/bin/jest.js --ci "${schedule[@]}" "/tests/$scenario/" "$@"
    ;;
  micro)
    exec node "$ROOT/bench/micro.js" --variant "$variant" --scenario "$scenario" --mode "$mode" "$@"
    ;;
  *) usage ;;
esac

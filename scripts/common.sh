# Shared helpers of the scripts. Source it: . "$(dirname "$0")/common.sh"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Raw results go to RESULTS_DIR (default: results/local, which git ignores).
RESULTS_DIR="${RESULTS_DIR:-$ROOT/results/local}"
case "$RESULTS_DIR" in /*) ;; *) RESULTS_DIR="$PWD/$RESULTS_DIR" ;; esac
mkdir -p "$RESULTS_DIR"
export RESULTS_DIR

# Removes the repository path, the home directory, the user name, and the host
# name from a stream.
sanitize() { node "$ROOT/bench/sanitize.js"; }

# Prints the load average and the CPU use of the busiest process (ps, average
# over the life of each process). The process name is not printed.
load_line() {
  echo "== $(date -u +%Y-%m-%dT%H:%M:%SZ) load: $(cut -d' ' -f1-3 /proc/loadavg) max-cpu: $(ps -eo pcpu= --sort=-pcpu | head -n 1 | tr -d ' ')"
}

need_fixtures() {
  [ -f "$ROOT/fixtures/manifest.json" ] && [ -d "$ROOT/fixtures/snapshots" ] || {
    echo "fixtures are missing: run scripts/fixtures.sh first" >&2
    exit 1
  }
}

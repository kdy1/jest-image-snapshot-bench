#!/usr/bin/env bash
# Runs every series in the order of the published results, then aggregates.
# Takes about 2.5 hours. Run it on an idle machine.
set -euo pipefail
. "$(dirname "$0")/common.sh"
S="$ROOT/scripts"
"$S/env.sh" > /dev/null
"$S/verify.sh"
"$S/e2e.sh" flow workers8 workers1 compression compression-w1
"$S/micro.sh"
"$S/stages.sh"
"$S/child-cost.sh"
"$S/vm-probe.sh"
"$S/e2e.sh" workers1-slow
"$S/aggregate.sh"

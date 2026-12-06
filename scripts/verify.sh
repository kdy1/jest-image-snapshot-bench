#!/usr/bin/env bash
# The correctness suite. Uses all cores for some minutes.
#   1. Static: in the patched diff-snapshot.js, pngjs, pixelmatch, glur, and
#      ssim.js are required only inside legacy().
#   2. verify/verify-direct.js for each JIS_ANYFORMAT_FLOW: same decode as
#      pngjs, same results and pixel-identical diff images as stock.
#   3. verify/verify-jest.sh: same pass/fail and messages in Jest, and the
#      guard against pngjs and pixelmatch.
# Writes verify.log and verify-direct-<flow>.json to RESULTS_DIR.
set -euo pipefail
. "$(dirname "$0")/common.sh"
need_fixtures
{
  load_line
  status=0
  f="$(readlink -f "$ROOT/anyformat/node_modules/jest-image-snapshot")/src/diff-snapshot.js"
  hits=$(grep -nE "require\('(pngjs|pixelmatch|glur|ssim\.js)'\)" "$f" | awk -F: '{print $1}' | tr '\n' ' ' || true)
  start=$(grep -n "^const legacy = () => {" "$f" | cut -d: -f1)
  end=$(awk -v s="$start" 'NR > s && /^};/ {print NR; exit}' "$f")
  bad=0
  for l in $hits; do { [ "$l" -gt "$start" ] && [ "$l" -lt "$end" ]; } || bad=1; done
  if [ -n "$hits" ] && [ $bad -eq 0 ]; then
    echo "static: the legacy modules are required only in legacy() (lines $hits, legacy() is lines $start-$end)"
  else
    echo "FAIL static: require of a legacy module outside legacy(): lines $hits"; status=1
  fi
  for flow in one-call two-call; do
    JIS_ANYFORMAT_FLOW=$flow node "$ROOT/verify/verify-direct.js" --out "$RESULTS_DIR/verify-direct-$flow.json" || status=1
  done
  "$ROOT/verify/verify-jest.sh" || status=1
  [ $status -eq 0 ] && echo "verify: all checks passed" || echo "verify: FAILED"
  exit $status
} 2>&1 | sanitize | tee "$RESULTS_DIR/verify.log"
exit "${PIPESTATUS[0]}"

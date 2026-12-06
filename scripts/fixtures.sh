#!/usr/bin/env bash
# Generates the fixtures:
#   fixtures/base/       64 screenshots (headless Chromium through Playwright)
#   fixtures/changed/    the same pages with one small change each
#   fixtures/reencoded/  the pixels of base/, encoded again with pngjs
#   fixtures/snapshots/  the baselines: byte-identical copies of base/, which
#                        is what jest-image-snapshot writes for a new snapshot
#   fixtures/manifest.json
# Needs `pnpm install` in fixtures/capture and stock, and the Chromium headless
# shell of Playwright (`pnpm exec playwright install --only-shell chromium` in
# fixtures/capture).
set -euo pipefail
. "$(dirname "$0")/common.sh"
F="$ROOT/fixtures"
rm -rf "$F/base" "$F/changed" "$F/reencoded" "$F/snapshots" "$F/manifest.json"
(cd "$F/capture" && node capture.js)
node "$F/make-reencoded.js"
mkdir -p "$F/snapshots"
cp "$F"/base/*.png "$F/snapshots/"
echo "fixtures: $(ls "$F/base" | wc -l) cases, $(du -sh "$F" --exclude=capture | cut -f1)"

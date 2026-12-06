'use strict'

// The assertions of each scenario. Both variants run the same cases with the
// same baselines in snapshots/.
//
//   match            received = fixtures/base (the same bytes as the baseline)
//   match-reencoded  received = fixtures/reencoded (same pixels, other bytes)
//   mismatch         received = fixtures/changed (slightly different pixels)

const fs = require('node:fs')
const path = require('node:path')
const { FIXTURES, OUT } = require('./paths')

const SCENARIOS = {
  match: { dir: 'base', expectPass: true },
  'match-reencoded': { dir: 'reencoded', expectPass: true },
  mismatch: { dir: 'changed', expectPass: false },
}

const SHARDS = 8

function loadCases() {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, 'manifest.json'), 'utf8')).cases
}

function runMode() {
  return process.env.BENCH_RUN_IN_PROCESS === '1' ? 'inprocess' : 'child'
}

function outDir(variant, scenario) {
  return path.join(OUT, variant, `${scenario}-${runMode()}`)
}

function receivedPath(scenario, id) {
  return path.join(FIXTURES, SCENARIOS[scenario].dir, `${id}.png`)
}

// Defines one test for each case of the shard. Shards spread the cases over
// test files, so Jest can run them in parallel workers.
function defineShard(scenario, shard) {
  const { expectPass } = SCENARIOS[scenario]
  const cases = loadCases().filter((_, i) => i % SHARDS === shard)
  const variant = global.__BENCH_VARIANT__
  const customDiffDir = path.join(outDir(variant, scenario), 'diff')

  describe(`${scenario} shard ${shard}`, () => {
    for (const c of cases) {
      test(c.id, () => {
        const received = fs.readFileSync(receivedPath(scenario, c.id))
        const options = {
          customSnapshotIdentifier: c.id,
          customDiffDir,
          allowSizeMismatch: c.allowSizeMismatch,
        }
        if (expectPass) {
          expect(received).toMatchImageSnapshot(options)
        } else {
          expect(() => expect(received).toMatchImageSnapshot(options)).toThrow(
            c.change === 'grow' && !c.allowSizeMismatch
              ? /Expected image to be the same size as the snapshot/
              : /Expected image to match or be a close match to snapshot but was/,
          )
          // The failure is expected. Remove it from the snapshot summary, so
          // that the run exits with 0.
          expect.getState().snapshotState.unmatched -= 1
        }
      })
    }
  })
}

module.exports = { SCENARIOS, SHARDS, loadCases, runMode, outDir, receivedPath, defineShard }

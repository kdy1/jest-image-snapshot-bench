'use strict'

// Cost of the extra outputs of compareImagesSync on the pass path. Calls
// compareImagesSync on the re-encoded files and their baselines (same pixels,
// other bytes) with no extra output, with diff: 'raw', with decoded: true,
// and with both (the one-call flow). One pass is one call for each case of
// the kind; the settings are interleaved. Plain Node.js, no Jest.
//
//   node bench/compare-outputs.js [--warmup 2] [--passes 10] [--out f.json]

const fs = require('node:fs')
const path = require('node:path')
const { parseArgs } = require('node:util')
const { anyformatModule } = require('./variant')
const { prepare } = require('./direct')
const { stats } = require('./stats')
const { SNAPSHOTS } = require('../tests/support/paths')

const { values: a } = parseArgs({
  options: {
    warmup: { type: 'string', default: '2' },
    passes: { type: 'string', default: '10' },
    out: { type: 'string' },
  },
})
const af = anyformatModule()
const DEC = { formats: ['png'], orientation: 'ignore' }
const CMP = { algorithm: 'pixelmatch6', decode: DEC, threshold: 0.01 }
const SETTINGS = {
  count: {},
  'diff-raw': { diff: 'raw' },
  decoded: { decoded: true },
  'diff-raw+decoded': { diff: 'raw', decoded: true },
}
const W = Number(a.warmup)
const N = Number(a.passes)
const res = { rayonThreads: process.env.RAYON_NUM_THREADS || 'default', kinds: {} }
for (const kind of ['component', 'viewport', 'fullpage']) {
  const cases = prepare('match-reencoded', { kind }).map((c) => ({ ...c, base: fs.readFileSync(path.join(SNAPSHOTS, `${c.id}.png`)) }))
  const samples = Object.fromEntries(Object.keys(SETTINGS).map((k) => [k, []]))
  for (let p = 0; p < W + N; p++) {
    for (const [name, extra] of Object.entries(SETTINGS)) {
      const t0 = process.hrtime.bigint()
      for (const c of cases) {
        if (af.compareImagesSync(c.received, c.base, { ...CMP, ...extra }).diffPixels !== 0) throw new Error(`${c.id}: not equal`)
      }
      if (p >= W) samples[name].push(Number(process.hrtime.bigint() - t0) / 1e6)
    }
  }
  res.kinds[kind] = { cases: cases.length, ...Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, stats(v)])) }
  console.log(`compare outputs, rayon=${res.rayonThreads}, ${kind} (${cases.length} cases), ms per pass (median): ` +
    Object.keys(SETTINGS).map((k) => `${k} ${res.kinds[kind][k].median.toFixed(1)}`).join(', '))
}
if (a.out) fs.writeFileSync(a.out, JSON.stringify(res, null, 1) + '\n')

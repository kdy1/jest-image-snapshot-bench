'use strict'

// Direct calls without Jest. Calls diffImageToSnapshot (inprocess) or
// runDiffImageToSnapshot (child) of one variant with the options that the
// matcher passes. One pass is one call for each case. Each pass is timed;
// warm-up passes are not recorded. The received images are read before the
// timer starts.
//
//   node bench/micro.js --variant stock|anyformat --scenario S --mode child|inprocess
//     [--kind component|viewport|fullpage] [--warmup W] [--passes N] [--out f.json]
//
// Throws when a result does not have the expected `pass` value.

const fs = require('node:fs')
const path = require('node:path')
const { parseArgs } = require('node:util')
const { prepare, runOne, outDirFor, diffSnapshotModule } = require('./direct')
const { anyformatSettings } = require('./variant')
const { stats } = require('./stats')

const { values: a } = parseArgs({
  options: {
    variant: { type: 'string' },
    scenario: { type: 'string' },
    mode: { type: 'string', default: 'inprocess' },
    kind: { type: 'string' },
    warmup: { type: 'string', default: '0' },
    passes: { type: 'string', default: '1' },
    out: { type: 'string' },
  },
})
if (!['child', 'inprocess'].includes(a.mode)) throw new Error(`unknown mode ${a.mode}`)

const mod = diffSnapshotModule(a.variant)
const cases = prepare(a.scenario, { kind: a.kind })
const expectPass = a.scenario !== 'mismatch'
const diffDir = outDirFor(a.variant, a.scenario, a.mode)
const W = Number(a.warmup)
const N = Number(a.passes)

const passMs = []
for (let p = 0; p < W + N; p++) {
  const t0 = process.hrtime.bigint()
  for (const c of cases) {
    const r = runOne(mod, a.mode, c, diffDir)
    if (r.pass !== expectPass) throw new Error(`${c.id}: pass is ${r.pass}, expected ${expectPass}`)
  }
  if (p >= W) passMs.push(Number(process.hrtime.bigint() - t0) / 1e6)
}
let diffBytes = null
if (!expectPass) {
  diffBytes = cases.reduce((s, c) => s + fs.statSync(path.join(diffDir, `${c.id}-diff.png`)).size, 0)
}
const settings = a.variant === 'anyformat' ? anyformatSettings() : null
const res = {
  variant: a.variant,
  scenario: a.scenario,
  mode: a.mode,
  kind: a.kind ?? 'all',
  cases: cases.length,
  warmup: W,
  anyformat: settings,
  pass: stats(passMs),
  diffBytes,
  passSamples: passMs,
}
if (a.out) fs.writeFileSync(a.out, JSON.stringify(res, null, 1) + '\n')
const tag = settings ? ` rayon=${settings.rayonThreads} flow=${settings.flow} compression=${settings.compression}` : ''
console.log(`${a.variant}${tag} ${a.scenario} ${a.mode} ${res.kind} (${cases.length} calls): ` +
  `pass median ${res.pass.median.toFixed(1)} ms, mean ${res.pass.mean.toFixed(1)}, ` +
  `cv ${(res.pass.cv * 100).toFixed(1)}%${diffBytes ? `, diff bytes ${diffBytes}` : ''}`)

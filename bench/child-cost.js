'use strict'
// Cost of one spawnSync of a Node.js child, without image work. Interleaved:
// each round runs every probe once. Probes:
//   node-empty         node -e 0
//   load-<variant>     node -e "require('<jis>/src/diff-snapshot.js')" (all modules of diff-process.js)
//   addon-anyformat    node -e "require('@swc/anyformat-image')"
//   pngjs-pixelmatch   node -e "require('pngjs'); require('pixelmatch')" (stock modules)
//   tiny-<variant>     runDiffImageToSnapshot (the real diff-process.js) on a 1x1 PNG that matches
//
//   node bench/child-cost.js --rounds N --warmup W --out f.json
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { parseArgs } = require('node:util')
const { jisRequire, diffSnapshotModule, anyformatModule, anyformatRequire } = require('./variant')
const { matcherOptions } = require('./direct')
const { stats } = require('./stats')
const { OUT } = require('../tests/support/paths')
const { values: a } = parseArgs({ options: { rounds: { type: 'string', default: '40' }, warmup: { type: 'string', default: '5' }, out: { type: 'string' } } })

const work = path.join(OUT, 'child-cost-work')
fs.mkdirSync(path.join(work, 'snapshots'), { recursive: true })
const tiny = anyformatModule().encodeSync({ width: 1, height: 1, data: Buffer.from([10, 20, 30, 255]) }, { format: 'png' })
fs.writeFileSync(path.join(work, 'snapshots', 'tiny.png'), tiny)

const dsPath = (v) => jisRequire(v).resolve('./src/diff-snapshot.js')
const stdio = ['pipe', 'inherit', 'inherit', 'pipe']
const node = (code) => () => {
  const r = spawnSync(process.execPath, ['-e', code], { input: Buffer.from('{}'), stdio })
  if (r.status !== 0) throw new Error(`exit ${r.status}: ${code}`)
}
const probes = {
  'node-empty': node('0'),
  'load-stock': node(`require(${JSON.stringify(dsPath('stock'))})`),
  'load-anyformat': node(`require(${JSON.stringify(dsPath('anyformat'))})`),
  'addon-anyformat': node(`require(${JSON.stringify(anyformatRequire().resolve('@swc/anyformat-image'))})`),
  'pngjs-pixelmatch': node(`require(${JSON.stringify(jisRequire('stock').resolve('pngjs'))}); require(${JSON.stringify(jisRequire('stock').resolve('pixelmatch'))})`),
}
for (const v of ['stock', 'anyformat']) {
  const mod = diffSnapshotModule(v)
  probes[`tiny-${v}`] = () => {
    const r = mod.runDiffImageToSnapshot(matcherOptions({ receivedImageBuffer: tiny, snapshotIdentifier: 'tiny', diffDir: path.join(work, 'diff'), allowSizeMismatch: false }, { snapshotsDir: path.join(work, 'snapshots') }))
    if (r.pass !== true) throw new Error(`tiny-${v}: ${JSON.stringify(r)}`)
  }
}
const names = Object.keys(probes)
const samples = Object.fromEntries(names.map((n) => [n, []]))
const W = Number(a.warmup), N = Number(a.rounds)
for (let r = 0; r < W + N; r++) {
  for (let i = 0; i < names.length; i++) {
    const n = names[(i + r) % names.length]
    const t0 = process.hrtime.bigint()
    probes[n]()
    if (r >= W) samples[n].push(Number(process.hrtime.bigint() - t0) / 1e6)
  }
}
const out = Object.fromEntries(names.map((n) => [n, stats(samples[n])]))
fs.writeFileSync(a.out, JSON.stringify({ rounds: N, warmup: W, results: out, samples }, null, 1))
for (const n of names) console.log(`${n.padEnd(18)} median ${out[n].median.toFixed(1)} ms  p95 ${out[n].p95.toFixed(1)}  mean ${out[n].mean.toFixed(1)}  sd ${out[n].stddev.toFixed(1)}`)

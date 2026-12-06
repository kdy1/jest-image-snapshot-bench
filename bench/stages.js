'use strict'

// Time of each step of the pixelmatch path, in plain Node.js (no Jest, no
// child process). The steps use the calls and options of the stock code and of
// the patch. Only same-size cases (the 4 "grow" cases are skipped). One pass
// is every case of the kind once; the result is the median over the passes.
//
//   node bench/stages.js --variant stock|anyformat --scenario match-reencoded|mismatch
//     --kind K [--warmup W] [--passes N] [--out f.json]
//
// stock:     read-received (PNG.sync.read), read-baseline (readFileSync +
//            PNG.sync.read), compare (pixelmatch into a new PNG); on failure
//            composite (new PNG + 3 x PNG.bitblt), encode (PNG.sync.write,
//            filterType 4), base64 (imgSrcString), write (writeFileSync).
// anyformat: info (2 x readImageInfoSync), equals (Buffer.compare), then by
//            JIS_ANYFORMAT_FLOW:
//   one-call: compare (compareImagesSync on the two files with
//            diff: 'raw' and decoded: true); on failure composite, encode,
//            base64, write.
//   two-call: compare (compareImagesSync on the two files, count only); on
//            failure decode2 (2 x decodeSync), compare-diff (compareImagesSync
//            on the raw images with diff: 'raw'), composite, encode, base64,
//            write.
// JIS_ANYFORMAT_FLOW and JIS_ANYFORMAT_PNG_COMPRESSION have the defaults of
// the installed patch. The result has the bytes of the diff files.

const fs = require('node:fs')
const path = require('node:path')
const { parseArgs } = require('node:util')
const { legacyModules, anyformatModule, anyformatSettings } = require('./variant')
const { prepare } = require('./direct')
const { SNAPSHOTS, OUT } = require('../tests/support/paths')

const { values: a } = parseArgs({
  options: {
    variant: { type: 'string' },
    scenario: { type: 'string' },
    kind: { type: 'string' },
    warmup: { type: 'string', default: '2' },
    passes: { type: 'string', default: '10' },
    out: { type: 'string' },
  },
})
const cases = prepare(a.scenario, { kind: a.kind }).filter((c) => c.change !== 'grow')
const snap = (id) => path.join(SNAPSHOTS, `${id}.png`)
const diffDir = path.join(OUT, 'stages-diff', a.variant)
fs.mkdirSync(diffDir, { recursive: true })
const failing = a.scenario === 'mismatch'
const { flow, compression } = anyformatSettings()

let sink = 0
let diffBytes = 0
let stagesFn
if (a.variant === 'stock') {
  const { PNG, pixelmatch } = legacyModules()
  stagesFn = (c, t) => {
    const rec = t('read-received', () => PNG.sync.read(c.received))
    const base = t('read-baseline', () => PNG.sync.read(fs.readFileSync(snap(c.id))))
    const w = rec.width
    const h = rec.height
    const diff = new PNG({ width: w, height: h })
    const n = t('compare', () => pixelmatch(rec.data, base.data, diff.data, w, h, { threshold: 0.01 }))
    sink += n
    if (!failing) return
    const comp = t('composite', () => {
      const img = new PNG({ width: w * 3, height: h })
      ;[base, diff, rec].forEach((im, i) => PNG.bitblt(im, img, 0, 0, w, h, w * i, 0))
      return img
    })
    const png = t('encode', () => PNG.sync.write(comp, { filterType: 4 }))
    t('base64', () => { sink += `data:image/png;base64,${png.toString('base64')}`.length })
    t('write', () => fs.writeFileSync(path.join(diffDir, `${c.id}-diff.png`), png))
    diffBytes += png.length
  }
} else {
  const af = anyformatModule()
  const DEC = { formats: ['png'], orientation: 'ignore' }
  const CMP = { algorithm: 'pixelmatch6', decode: DEC, threshold: 0.01 }
  const ENC = { format: 'png', filter: 'paeth', compression }
  stagesFn = (c, t) => {
    const baseBuf = fs.readFileSync(snap(c.id))
    t('info', () => {
      af.readImageInfoSync(c.received, { formats: ['png'] })
      af.readImageInfoSync(baseBuf, { formats: ['png'] })
    })
    if (t('equals', () => Buffer.compare(c.received, baseBuf) === 0)) throw new Error(`${c.id}: identical bytes`)
    let rec
    let base
    let diffImage
    if (flow === 'two-call') {
      sink += t('compare', () => af.compareImagesSync(c.received, baseBuf, CMP).diffPixels)
      if (!failing) return
      ;[rec, base] = t('decode2', () => [af.decodeSync(c.received, DEC), af.decodeSync(baseBuf, DEC)])
      ;({ diffImage } = t('compare-diff', () => af.compareImagesSync(rec, base, { ...CMP, diff: 'raw' })))
    } else {
      const r = t('compare', () => af.compareImagesSync(c.received, baseBuf, { ...CMP, diff: 'raw', decoded: true }))
      sink += r.diffPixels
      if (!failing) return
      ;({ diffImage, decodedA: rec, decodedB: base } = r)
    }
    const w = rec.width
    const h = rec.height
    const comp = t('composite', () => {
      const data = Buffer.alloc(w * 3 * h * 4)
      ;[base, diffImage, rec].forEach((im, i) => {
        for (let y = 0; y < h; y++) im.data.copy(data, (y * w * 3 + w * i) * 4, y * w * 4, (y + 1) * w * 4)
      })
      return { width: w * 3, height: h, data }
    })
    const png = t('encode', () => af.encodeSync(comp, ENC))
    t('base64', () => { sink += `data:image/png;base64,${png.toString('base64')}`.length })
    t('write', () => fs.writeFileSync(path.join(diffDir, `${c.id}-diff.png`), png))
    diffBytes += png.length
  }
}

const W = Number(a.warmup)
const N = Number(a.passes)
const passes = []
for (let p = 0; p < W + N; p++) {
  const acc = {}
  const t = (name, fn) => {
    const s = process.hrtime.bigint()
    const r = fn()
    acc[name] = (acc[name] || 0) + Number(process.hrtime.bigint() - s) / 1e6
    return r
  }
  diffBytes = 0
  for (const c of cases) stagesFn(c, t)
  if (p >= W) passes.push(acc)
}
const median = (xs) => {
  const s = [...xs].sort((x, y) => x - y)
  const i = (s.length - 1) / 2
  return (s[Math.floor(i)] + s[Math.ceil(i)]) / 2
}
const names = Object.keys(passes[0])
const res = {
  variant: a.variant,
  scenario: a.scenario,
  kind: a.kind,
  cases: cases.length,
  rayonThreads: process.env.RAYON_NUM_THREADS ?? 'default',
  flow: a.variant === 'anyformat' ? flow : null,
  compression: a.variant === 'anyformat' ? compression : 'pngjs deflateLevel 9, Z_RLE, filterType 4',
  medianMsPerPass: Object.fromEntries(names.map((n) => [n, median(passes.map((p) => p[n]))])),
  diffBytes: failing ? diffBytes : null,
  passes,
}
res.totalMsPerPass = names.reduce((s, n) => s + res.medianMsPerPass[n], 0)
if (a.out) fs.writeFileSync(a.out, JSON.stringify(res, null, 1) + '\n')
const tag = a.variant === 'anyformat' ? ` rayon=${res.rayonThreads} flow=${flow} compression=${compression}` : ''
console.log(`${a.variant}${tag} ${a.scenario} ${a.kind} (${cases.length} cases): total ${res.totalMsPerPass.toFixed(1)} ms | ` +
  names.map((n) => `${n} ${res.medianMsPerPass[n].toFixed(1)}`).join(', ') + (failing ? ` | diff bytes ${diffBytes}` : '') + (sink < 0 ? '' : ''))

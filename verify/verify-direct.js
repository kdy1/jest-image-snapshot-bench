'use strict'

// Correctness checks without Jest:
//
// 1. Decode: anyformat decodeSync gives the same width, height, and RGBA bytes
//    as pngjs 3 (PNG.sync.read) for every fixture and baseline.
// 2. Results: the diff functions of both variants give the same result for
//    every case, in-process (diffImageToSnapshot) and in a child process
//    (runDiffImageToSnapshot), with the default options and with other
//    options of the pixelmatch path. The diff images (the file and
//    imgSrcString) have the same pixels.
//
// JIS_ANYFORMAT_FLOW selects the flow of the patch, as in a benchmark.
//
//   node verify/verify-direct.js [--out report.json]
//
// Exits with 1 on a difference.

const fs = require('node:fs')
const path = require('node:path')
const { parseArgs } = require('node:util')
const { legacyModules, anyformatModule, diffSnapshotModule, anyformatSettings } = require('../bench/variant')
const { prepare, runOne } = require('../bench/direct')
const { FIXTURES, SNAPSHOTS, OUT } = require('../tests/support/paths')

const { PNG } = legacyModules()
const anyformat = anyformatModule()
const failures = []
const report = { anyformat: anyformatSettings(), decode: {}, sets: [], results: [] }
const { values: args } = parseArgs({ options: { out: { type: 'string' } } })

function fail(message) {
  failures.push(message)
  console.error('FAIL ' + message)
}

// 1. Decode.
function checkDecode() {
  const dirs = ['base', 'changed', 'reencoded'].map((d) => path.join(FIXTURES, d)).concat([SNAPSHOTS])
  let files = 0
  for (const dir of dirs) {
    for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.png'))) {
      const file = path.join(dir, name)
      const buf = fs.readFileSync(file)
      const a = PNG.sync.read(buf)
      const b = anyformat.decodeSync(buf, { formats: ['png'], orientation: 'ignore' })
      if (a.width !== b.width || a.height !== b.height || !Buffer.from(a.data.buffer, a.data.byteOffset, a.data.length).equals(b.data)) {
        fail(`decode differs: ${path.relative(FIXTURES, file)}`)
      }
      files++
    }
  }
  report.decode = { files, identical: failures.length === 0 }
  console.log(`decode: ${files} files compared`)
}

function decodePng(buf) {
  const png = PNG.sync.read(buf)
  return { width: png.width, height: png.height, data: Buffer.from(png.data) }
}

function sameImage(a, b) {
  return a.width === b.width && a.height === b.height && a.data.equals(b.data)
}

// The result fields that must be equal. Paths, imgSrcString, and the encoded
// bytes differ by design and are compared as decoded pixels.
const KEYS = ['added', 'updated', 'pass', 'diffSize', 'diffRatio', 'diffPixelCount', 'imageDimensions']

const OPTION_SETS = [
  { label: 'default', overrides: {} },
  { label: 'threshold-0.1', overrides: { customDiffConfig: { threshold: 0.1 } } },
  { label: 'includeAA', overrides: { customDiffConfig: { includeAA: true } } },
  { label: 'diffMask', overrides: { customDiffConfig: { diffMask: true } } },
  { label: 'colors-alpha', overrides: { customDiffConfig: { alpha: 0.5, diffColor: [0, 0, 255], aaColor: [0, 255, 0], diffColorAlt: [255, 0, 255] } } },
  { label: 'onlyDiff', overrides: { onlyDiff: true } },
  { label: 'vertical', overrides: { diffDirection: 'vertical' } },
  { label: 'percent-0.01', overrides: { failureThresholdType: 'percent', failureThreshold: 0.01 } },
  { label: 'pixel-500', overrides: { failureThreshold: 500 } },
  { label: 'storeReceived', overrides: { storeReceivedOnFailure: true } },
  // The legacy path of the patch (pngjs, ssim.js, glur): the same code runs.
  { label: 'ssim', overrides: { comparisonMethod: 'ssim' }, kinds: ['component'] },
  { label: 'blur', overrides: { blur: 2 }, kinds: ['component'] },
]

function runSet(scenario, mode, set, cases) {
  const mods = { stock: diffSnapshotModule('stock'), anyformat: diffSnapshotModule('anyformat') }
  let compared = 0
  let diffImages = 0
  for (const c of cases) {
    const results = {}
    for (const variant of ['stock', 'anyformat']) {
      const base = path.join(OUT, variant, `verify-${scenario}-${set.label}-${mode}`)
      const overrides = { ...set.overrides }
      if (overrides.storeReceivedOnFailure) overrides.receivedDir = path.join(base, 'received')
      results[variant] = runOne(mods[variant], mode, c, path.join(base, 'diff'), overrides)
    }
    const a = results.stock
    const b = results.anyformat
    for (const key of KEYS) {
      if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) {
        fail(`${scenario}/${set.label}/${mode}/${c.id}: ${key} ${JSON.stringify(a[key])} != ${JSON.stringify(b[key])}`)
      }
    }
    if (Boolean(a.diffOutputPath && a.pass === false) !== Boolean(b.diffOutputPath && b.pass === false)) {
      fail(`${scenario}/${set.label}/${mode}/${c.id}: diff file presence differs`)
    }
    if (a.pass === false) {
      const da = decodePng(fs.readFileSync(a.diffOutputPath))
      const db = decodePng(fs.readFileSync(b.diffOutputPath))
      if (!sameImage(da, db)) fail(`${scenario}/${set.label}/${mode}/${c.id}: diff image pixels differ`)
      const sa = decodePng(Buffer.from(a.imgSrcString.split(',')[1], 'base64'))
      const sb = decodePng(Buffer.from(b.imgSrcString.split(',')[1], 'base64'))
      if (!sameImage(sa, sb) || !sameImage(sa, da)) fail(`${scenario}/${set.label}/${mode}/${c.id}: imgSrcString pixels differ`)
      if (set.overrides.storeReceivedOnFailure) {
        if (!fs.readFileSync(a.receivedSnapshotPath).equals(fs.readFileSync(b.receivedSnapshotPath))) {
          fail(`${scenario}/${set.label}/${mode}/${c.id}: stored received file differs`)
        }
      }
      report.results.push({
        scenario, set: set.label, mode, id: c.id,
        diffPixelCount: a.diffPixelCount,
        diffPngBytes: { stock: fs.statSync(a.diffOutputPath).size, anyformat: fs.statSync(b.diffOutputPath).size },
      })
      diffImages++
    }
    compared++
  }
  report.sets.push({ scenario, set: set.label, mode, cases: compared, diffImages })
  console.log(`results: ${scenario} ${set.label} ${mode}: ${compared} cases, ${diffImages} diff images compared`)
}

function main() {
  checkDecode()
  for (const mode of ['inprocess', 'child']) {
    for (const scenario of ['match', 'match-reencoded', 'mismatch']) {
      runSet(scenario, mode, OPTION_SETS[0], prepare(scenario))
    }
  }
  // The other option sets: in-process, on the mismatch cases without the full
  // pages (to keep the run short), plus two full pages with a size mismatch.
  const subset = prepare('mismatch').filter((c) => c.kind !== 'fullpage' || c.change === 'grow')
  for (const set of OPTION_SETS.slice(1)) {
    runSet('mismatch', 'inprocess', set, subset.filter((c) => !set.kinds || set.kinds.includes(c.kind)))
  }
  // The match cases with a non-zero threshold: the pass path only.
  runSet('match-reencoded', 'inprocess', OPTION_SETS[1], prepare('match-reencoded'))

  if (args.out) fs.writeFileSync(args.out, JSON.stringify({ failures, ...report }, null, 1) + '\n')
  if (failures.length) {
    console.error(`${failures.length} failures`)
    process.exit(1)
  }
  console.log(`verify-direct (flow ${report.anyformat.flow}): all checks passed`)
}

main()

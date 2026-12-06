'use strict'
// The work of the in-process probes. Loaded by vm-probe.js (in the context of
// each setup) and by the Jest probe test (in the Jest context), so that the
// code runs in the same realm as pngjs and pixelmatch.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..')

function byteLoop(buf) { let s = 0; for (let i = 0; i < buf.length; i++) s = (s + buf[i]) | 0; return s }
function mathLoop(buf) { let s = 0; for (let i = 0; i < buf.length; i++) s = (s + Math.abs(buf[i] - 128)) | 0; return s }
function typedLoop(arr) { let s = 0; for (let i = 0; i < arr.length; i++) s = (s + arr[i]) | 0; return s }

module.exports = function run(PNG, pixelmatch, reps, label) {
  const recv = fs.readFileSync(path.join(ROOT, 'fixtures/changed/fullpage-00.png'))
  const base = fs.readFileSync(path.join(ROOT, 'fixtures/snapshots/fullpage-00.png'))
  const t = (fn) => { const s = process.hrtime.bigint(); const r = fn(); return [Number(process.hrtime.bigint() - s) / 1e6, r] }
  const rows = []
  for (let i = 0; i < reps; i++) {
    const buf = Buffer.alloc(24e6, 7)
    const local = new Uint8Array(24e6) // Uint8Array of this context (in Jest: the host one, see jest-environment-node)
    const [loopMs] = t(() => byteLoop(buf))
    const [localMs] = t(() => typedLoop(local))
    const [mathMs] = t(() => mathLoop(buf))
    const [readMs, a] = t(() => PNG.sync.read(recv))
    const b = PNG.sync.read(base)
    const diff = new PNG({ width: a.width, height: a.height })
    const [pmMs, n] = t(() => pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.01 }))
    const [writeMs] = t(() => PNG.sync.write(diff, { filterType: 4 }))
    rows.push({ loopMs, localMs, mathMs, readMs, pmMs, writeMs, diffPixels: n })
  }
  const f = (x) => x.toFixed(1).padStart(8)
  const text = rows.map((r) => `${label.padEnd(16)} loop${f(r.loopMs)} u8loop${f(r.localMs)} math${f(r.mathMs)} read${f(r.readMs)} pixelmatch${f(r.pmMs)} write${f(r.writeMs)}`).join('\n')
  if (process.env.PROBE_JSON) fs.appendFileSync(process.env.PROBE_JSON, JSON.stringify({ setup: label, rows }) + '\n')
  return text
}

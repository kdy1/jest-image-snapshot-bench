'use strict'

// Compares the per-assertion records of the two variants (BENCH_RECORD files
// of a Jest run): pass, and the failure message, which contains diffRatio (as
// a percentage) and diffPixelCount, or the two sizes.

const fs = require('node:fs')

function load(file) {
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  return new Map(rows.map((r) => [r.id, r]))
}

const [a, b] = process.argv.slice(2).map(load)
let failures = 0
if (a.size !== b.size) { console.error(`count ${a.size} != ${b.size}`); failures++ }
for (const [id, ra] of a) {
  const rb = b.get(id)
  if (!rb || ra.pass !== rb.pass || ra.message !== rb.message) {
    console.error(`differs: ${id}\n  ${JSON.stringify(ra)}\n  ${JSON.stringify(rb)}`)
    failures++
  }
}
const failed = [...a.values()].filter((r) => !r.pass).length
console.log(`${require('node:path').basename(process.argv[2]).replace(/^stock-|\.jsonl$/g, '')}: ${a.size} assertions, ${failed} failing, ${failures ? failures + ' DIFFERENCES' : 'identical'}`)
process.exit(failures ? 1 : 0)

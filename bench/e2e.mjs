// End-to-end runner. Runs a group of commands interleaved: W warm-up rounds,
// then N measured rounds. Each round runs every command once, in an order
// that rotates by one each round, so that drift affects all commands equally.
// Each run is timed with hrtime around spawnSync: the wall time of the whole
// process, as hyperfine measures it. The output of each run goes to a log
// file (sanitized). A run with a non-zero exit code stops the series. The
// load average and the CPU use of the busiest process (ps, average over the
// life of each process) are logged at the start of each round.
//
//   node bench/e2e.mjs --name NAME --out DIR [--warmup 2] [--runs 10] -- 'label=cmd' ...
import { mkdirSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { sanitize } = require('./sanitize.js')
const { stats } = require('./stats.js')

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string' },
    warmup: { type: 'string', default: '2' },
    runs: { type: 'string', default: '10' },
    out: { type: 'string' },
  },
})
const warmup = Number(args.warmup)
const runs = Number(args.runs)
const cmds = positionals.map((p) => {
  const i = p.indexOf('=')
  return { label: p.slice(0, i), command: p.slice(i + 1), times: [] }
})
const logDir = join(args.out, 'logs', args.name)
mkdirSync(logDir, { recursive: true })
const rounds = []

for (let round = 0; round < warmup + runs; round++) {
  const order = cmds.map((_, i) => cmds[(i + round) % cmds.length])
  // Only the CPU use is kept, not the process name.
  const maxCpu = Number(spawnSync('bash', ['-c', 'ps -eo pcpu= --sort=-pcpu | head -n 1'], { encoding: 'utf8' }).stdout.trim())
  const load = readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' ')
  rounds.push({ round, at: new Date().toISOString(), load, maxCpu })
  console.error(`== ${new Date().toISOString()} ${args.name} round ${round} load ${load} max-cpu ${maxCpu}`)
  for (const c of order) {
    const log = join(logDir, `${c.label}.log`)
    appendFileSync(log, `\n===== round ${round} (${round < warmup ? 'warmup' : 'measured'}) =====\n`)
    const start = process.hrtime.bigint()
    const r = spawnSync('bash', ['-c', c.command], { encoding: 'utf8', maxBuffer: 1 << 28 })
    const sec = Number(process.hrtime.bigint() - start) / 1e9
    appendFileSync(log, sanitize(r.stdout + r.stderr))
    if (r.status !== 0) {
      console.error(`FAILED: ${c.label} (exit ${r.status}); see ${sanitize(log)}`)
      process.exit(1)
    }
    if (round >= warmup) c.times.push(sec)
    console.error(`${args.name} round ${round}${round < warmup ? ' (warmup)' : ''} ${c.label}: ${sec.toFixed(3)} s`)
  }
}
const results = cmds.map((c) => ({ command: c.label, shell: sanitize(c.command), ...stats(c.times), times: c.times }))
writeFileSync(join(args.out, `e2e-${args.name}.json`), JSON.stringify({ name: args.name, warmup, runs, interleaved: true, rounds, results }, null, 1) + '\n')
for (const r of results) {
  console.log(`${args.name}\t${r.command}\tmean ${r.mean.toFixed(3)}\tmedian ${r.median.toFixed(3)}\tsd ${r.stddev.toFixed(3)}\tmin ${r.min.toFixed(3)}\tmax ${r.max.toFixed(3)}`)
}

'use strict'

// Prints the environment of a benchmark run as JSON: CPU, OS, kernel, CPU
// frequency governor, and the versions of the tools and packages. It does not
// print the host name or the user name.

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { jisRequire, anyformatRequire, anyformatSettings, ROOT } = require('./variant')

const read = (p) => { try { return fs.readFileSync(p, 'utf8').trim() } catch { return null } }
const run = (cmd, args, opts) => { try { return execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim() } catch { return null } }

const lscpu = run('lscpu', [], { env: { ...process.env, LC_ALL: 'C' } }) || ''
const field = (name) => (lscpu.match(new RegExp(`^${name}:\\s*(.+)$`, 'm')) || [])[1] || null
const osRelease = read('/etc/os-release') || ''
const pretty = (osRelease.match(/^PRETTY_NAME="?([^"\n]+)"?/m) || [])[1] || os.type()
const cpufreq = '/sys/devices/system/cpu/cpu0/cpufreq'

const af = anyformatRequire()
const afPkg = af('@swc/anyformat-image/package.json')
const nativeName = `@swc/anyformat-image-${process.platform}-${process.arch}${process.platform === 'linux' ? '-gnu' : ''}`
let native = null
try {
  const req = require('node:module').createRequire(af.resolve('@swc/anyformat-image'))
  const pkgPath = req.resolve(`${nativeName}/package.json`)
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  const nodeFile = fs.readdirSync(path.dirname(pkgPath)).find((f) => f.endsWith('.node'))
  const sha = run('sha256sum', [path.join(path.dirname(pkgPath), nodeFile)])
  native = { package: pkg.name, version: pkg.version, file: nodeFile, sha256: sha && sha.split(' ')[0] }
} catch {}

const manifest = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8')) } catch { return {} } })()
const stockReq = jisRequire('stock')
const version = (req, name) => { try { return req(`${name}/package.json`).version } catch { return null } }

const env = {
  cpu: field('Model name'),
  cores: Number(field('Core\\(s\\) per socket')) * Number(field('Socket\\(s\\)')) || null,
  threads: os.availableParallelism(),
  memoryGiB: Math.round(os.totalmem() / 2 ** 30),
  os: pretty,
  kernel: os.release(),
  arch: process.arch,
  governor: read(`${cpufreq}/scaling_governor`),
  scalingDriver: read(`${cpufreq}/scaling_driver`),
  energyPerformancePreference: read(`${cpufreq}/energy_performance_preference`),
  turbo: (() => { const v = read('/sys/devices/system/cpu/intel_pstate/no_turbo'); return v === null ? null : v === '0' ? 'on' : 'off' })(),
  node: process.version,
  pnpm: run('pnpm', ['--version'], { cwd: path.join(ROOT, 'stock') }),
  jest: version(require('node:module').createRequire(path.join(ROOT, 'stock', 'package.json')), 'jest'),
  jestImageSnapshot: version(stockReq, 'jest-image-snapshot') || stockReq('../package.json').version,
  pngjs: version(stockReq, 'pngjs'),
  pixelmatch: version(stockReq, 'pixelmatch'),
  anyformatImage: afPkg.version,
  anyformatNative: native,
  anyformatDefaults: anyformatSettings(),
  playwright: manifest.playwright || null,
  chromium: manifest.chromium || null,
}
console.log(JSON.stringify(env, null, 1))

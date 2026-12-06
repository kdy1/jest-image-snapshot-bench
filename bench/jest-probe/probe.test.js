'use strict'

// The work of vm-probe.js inside a Jest test (jest-environment-node), with the
// stock pngjs and pixelmatch. See scripts/vm-probe.sh.
const path = require('node:path')
const { jisRequire } = require('../variant')

test('probe', () => {
  const req = jisRequire('stock')
  const { PNG } = require(req.resolve('pngjs'))
  const pixelmatch = require(req.resolve('pixelmatch'))
  const run = require(path.join(__dirname, '..', 'probe-work.js'))
  process.stdout.write(run(PNG, pixelmatch, Number(process.env.PROBE_REPS || 3), process.env.PROBE_LABEL || 'jest') + '\n')
}, 600000)

'use strict'

// Shared setup of both variants. Each variant calls this from its own
// setup.js, so `jest-image-snapshot` resolves from the variant's node_modules.

const fs = require('node:fs')
const path = require('node:path')
const { SNAPSHOTS, MAX_CHILD_BUFFER } = require('./paths')

module.exports = function setup(variant, jestImageSnapshot) {
  global.__BENCH_VARIANT__ = variant
  let matcher = jestImageSnapshot.configureToMatchImageSnapshot({
    customSnapshotsDir: SNAPSHOTS,
    runInProcess: process.env.BENCH_RUN_IN_PROCESS === '1',
    noColors: true,
    // The base64 diff of a full page is larger than the default of 10 MB,
    // which makes spawnSync fail with ENOBUFS in runInProcess: false mode.
    maxChildProcessBufferSizeInBytes: MAX_CHILD_BUFFER,
  })

  // Correctness check only: append the result of each assertion to a JSONL
  // file. Do not set BENCH_RECORD for a benchmark.
  const record = process.env.BENCH_RECORD
  if (record) {
    const inner = matcher
    matcher = function recordingMatcher(received, options) {
      const result = inner.call(this, received, options)
      const message = result.message().replace(/See diff for details: .*/, (m) => 'See diff for details: ' + path.basename(m))
      fs.appendFileSync(record, JSON.stringify({ id: options.customSnapshotIdentifier, pass: result.pass, message }) + '\n')
      return result
    }
  }

  expect.extend({ toMatchImageSnapshot: matcher })
}

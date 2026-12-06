'use strict'

// Calls diffImageToSnapshot (runInProcess: true) or runDiffImageToSnapshot
// (runInProcess: false) of a variant directly, with the options that the
// matcher of jest-image-snapshot 6.5.2 (src/index.js) passes.

const fs = require('node:fs')
const path = require('node:path')
const { diffSnapshotModule } = require('./variant')
const { SCENARIOS, loadCases, receivedPath } = require('../tests/support/cases')
const { SNAPSHOTS, OUT, MAX_CHILD_BUFFER } = require('../tests/support/paths')

function matcherOptions({ receivedImageBuffer, snapshotIdentifier, diffDir, allowSizeMismatch }, overrides = {}) {
  return {
    receivedImageBuffer,
    snapshotsDir: SNAPSHOTS,
    storeReceivedOnFailure: false,
    receivedDir: undefined,
    receivedPostfix: undefined,
    diffDir,
    diffDirection: 'horizontal',
    testPath: __filename,
    currentTestName: snapshotIdentifier,
    onlyDiff: false,
    snapshotIdentifier,
    updateSnapshot: false,
    customDiffConfig: {},
    failureThreshold: 0,
    failureThresholdType: 'pixel',
    updatePassedSnapshot: false,
    blur: 0,
    allowSizeMismatch,
    maxChildProcessBufferSizeInBytes: MAX_CHILD_BUFFER,
    comparisonMethod: 'pixelmatch',
    runtimeHooksPath: undefined,
    ...overrides,
  }
}

// Reads the received images of a scenario into memory.
function prepare(scenario, { kind } = {}) {
  if (!SCENARIOS[scenario]) throw new Error(`unknown scenario ${scenario}`)
  return loadCases()
    .filter((c) => !kind || c.kind === kind)
    .map((c) => ({ ...c, received: fs.readFileSync(receivedPath(scenario, c.id)) }))
}

function runOne(mod, mode, c, diffDir, overrides) {
  const fn = mode === 'inprocess' ? mod.diffImageToSnapshot : mod.runDiffImageToSnapshot
  // runDiffImageToSnapshot replaces receivedImageBuffer, so each call gets a
  // new options object.
  return fn(matcherOptions({
    receivedImageBuffer: c.received,
    snapshotIdentifier: c.id,
    diffDir,
    allowSizeMismatch: c.allowSizeMismatch,
  }, overrides))
}

function outDirFor(variant, label, mode) {
  return path.join(OUT, variant, `direct-${label}-${mode}`, 'diff')
}

module.exports = { matcherOptions, prepare, runOne, outDirFor, diffSnapshotModule }

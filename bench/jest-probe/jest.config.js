'use strict'

// Jest config of the in-process probe. PROBE_GLOBALS_CLEANUP sets the
// globalsCleanup option of jest-environment-node ('soft' is the default of
// Jest 30, 'off' turns the cleanup off).
const path = require('node:path')

module.exports = {
  rootDir: __dirname,
  testMatch: ['**/probe.test.js'],
  transform: {},
  cacheDirectory: path.resolve(__dirname, '..', '..', 'out', 'jest-probe-cache'),
  testEnvironmentOptions: { globalsCleanup: process.env.PROBE_GLOBALS_CLEANUP || 'soft' },
}

'use strict'

// The Jest config of both variants. Each variant has a jest.config.js that
// calls this with its own directory.

const path = require('node:path')
const { ROOT } = require('./paths')

module.exports = function jestConfig(variantDir) {
  const config = {
    rootDir: ROOT,
    roots: ['<rootDir>/tests'],
    testMatch: ['**/*.test.js'],
    setupFilesAfterEnv: [path.join(variantDir, 'setup.js')],
    // Plain CommonJS tests: no Babel transform.
    transform: {},
    cacheDirectory: path.join(variantDir, '.jest-cache'),
  }
  // Correctness check only: make every require of pngjs or pixelmatch in the
  // Jest module registry throw.
  if (process.env.BENCH_FORBID_LEGACY === '1') {
    config.moduleNameMapper = {
      '^(pngjs|pixelmatch|glur|ssim\\.js)$': path.join(ROOT, 'verify', 'forbidden-module.js'),
    }
  }
  return config
}

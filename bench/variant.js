'use strict'

// Loads modules as the installed jest-image-snapshot of a variant sees them.

const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')

const ROOT = path.resolve(__dirname, '..')
const VARIANTS = ['stock', 'anyformat']

function variantDir(variant) {
  if (!VARIANTS.includes(variant)) throw new Error(`unknown variant ${variant}`)
  return path.join(ROOT, variant)
}

// A require function that resolves from the real directory of
// jest-image-snapshot in the variant (the pnpm virtual store).
function jisRequire(variant) {
  const dir = fs.realpathSync(path.join(variantDir(variant), 'node_modules', 'jest-image-snapshot'))
  return createRequire(path.join(dir, 'package.json'))
}

function diffSnapshotModule(variant) {
  return jisRequire(variant)('./src/diff-snapshot.js')
}

// pngjs 3 and pixelmatch 5 as the stock jest-image-snapshot uses them.
function legacyModules() {
  const req = jisRequire('stock')
  return {
    PNG: req('pngjs').PNG,
    pixelmatch: req('pixelmatch'),
    pngjsVersion: req('pngjs/package.json').version,
    pixelmatchVersion: req('pixelmatch/package.json').version,
  }
}

function anyformatRequire() {
  return createRequire(path.join(variantDir('anyformat'), 'package.json'))
}

function anyformatModule() {
  return anyformatRequire()('@swc/anyformat-image')
}

// The defaults of the installed patch: JIS_ANYFORMAT_FLOW and
// JIS_ANYFORMAT_PNG_COMPRESSION when they are not set.
function patchDefaults() {
  const code = fs.readFileSync(jisRequire('anyformat').resolve('./src/diff-snapshot.js'), 'utf8')
  const find = (name) => (code.match(new RegExp(`${name} \\|\\| '([a-z-]+)'`)) || [])[1]
  return { flow: find('JIS_ANYFORMAT_FLOW'), compression: find('JIS_ANYFORMAT_PNG_COMPRESSION') }
}

// The effective settings of the anyformat variant in this process.
function anyformatSettings() {
  const d = patchDefaults()
  return {
    flow: process.env.JIS_ANYFORMAT_FLOW || d.flow,
    compression: process.env.JIS_ANYFORMAT_PNG_COMPRESSION || d.compression,
    rayonThreads: process.env.RAYON_NUM_THREADS || 'default',
  }
}

module.exports = { ROOT, patchDefaults, anyformatSettings, VARIANTS, variantDir, jisRequire, diffSnapshotModule, legacyModules, anyformatRequire, anyformatModule }

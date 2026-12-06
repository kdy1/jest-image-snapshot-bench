'use strict'

const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')

module.exports = {
  ROOT,
  FIXTURES: path.join(ROOT, 'fixtures'),
  // The baseline snapshots: byte-identical copies of fixtures/base.
  SNAPSHOTS: path.join(ROOT, 'fixtures', 'snapshots'),
  OUT: path.join(ROOT, 'out'),
  // maxChildProcessBufferSizeInBytes of both variants: 256 MiB.
  MAX_CHILD_BUFFER: 256 * 1024 * 1024,
}

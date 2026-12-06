'use strict'

// Writes fixtures/reencoded/<id>.png: the pixels of fixtures/base/<id>.png,
// encoded again with pngjs (RGB, zlib level 6, default strategy, adaptive
// filter). The pixels are the same, the bytes are not. It uses pngjs from
// stock/node_modules. Run it with scripts/fixtures.sh.

const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('../bench/variant').legacyModules()
const { FIXTURES } = require('../tests/support/paths')

fs.mkdirSync(path.join(FIXTURES, 'reencoded'), { recursive: true })
for (const file of fs.readdirSync(path.join(FIXTURES, 'base'))) {
  const input = fs.readFileSync(path.join(FIXTURES, 'base', file))
  const png = PNG.sync.read(input)
  const output = PNG.sync.write(png, { colorType: 2, deflateLevel: 6, deflateStrategy: 0 })
  if (output.equals(input)) throw new Error(`${file}: the bytes did not change`)
  const check = PNG.sync.read(output)
  if (!check.data.equals(png.data)) throw new Error(`${file}: the pixels changed`)
  fs.writeFileSync(path.join(FIXTURES, 'reencoded', file), output)
  process.stdout.write(`${file} ${input.length} -> ${output.length}\n`)
}

'use strict'

// Removes machine-specific strings from logs before they go to results/: the
// repository path, the home directory, the user name, and the host name.
//
//   const { sanitize } = require('./sanitize')   or   ... | node bench/sanitize.js

const os = require('node:os')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const RULES = []
function add(value, replacement) {
  if (value && value.length >= 3) RULES.push([new RegExp(escape(value), 'g'), replacement])
}
add(ROOT, '<repo>')
add(os.homedir(), '~')
add(os.hostname(), '<host>')
add(os.hostname().split('.')[0], '<host>')
try { add(os.userInfo().username, '<user>') } catch {}

function sanitize(text) {
  let out = String(text)
  for (const [re, rep] of RULES) out = out.replace(re, rep)
  return out
}

module.exports = { sanitize }

if (require.main === module) {
  let buf = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (d) => {
    buf += d
    const i = buf.lastIndexOf('\n')
    if (i >= 0) {
      process.stdout.write(sanitize(buf.slice(0, i + 1)))
      buf = buf.slice(i + 1)
    }
  })
  process.stdin.on('end', () => process.stdout.write(sanitize(buf)))
}

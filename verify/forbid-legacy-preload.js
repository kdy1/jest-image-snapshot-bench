'use strict'

// Preload for `node --require`: any require of pngjs, pixelmatch, glur, or
// ssim.js throws. Used with NODE_OPTIONS, so it also covers the child
// processes of jest-image-snapshot (diff-process.js).

const Module = require('node:module')

const FORBIDDEN = new Set(['pngjs', 'pixelmatch', 'glur', 'ssim.js'])
const resolve = Module._resolveFilename
Module._resolveFilename = function (request, ...rest) {
  if (FORBIDDEN.has(request)) {
    throw new Error(`forbidden module ${request} required (pid ${process.pid})`)
  }
  return resolve.call(this, request, ...rest)
}

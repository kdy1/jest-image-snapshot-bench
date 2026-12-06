'use strict'
// Isolates the in-process slowdown outside Jest. Runs the same work on one
// full-page fixture in plain Node.js, in vm contexts like the one of
// jest-environment-node, and after the global changes that Jest makes.
// One setup per process, so that one setup cannot change another.
//
//   node bench/vm-probe.js <setup> [--reps N]
//
// setups:
//   plain           the code in the main context (require)
//   vm-object       vm.createContext({}) and the CommonJS wrapper of jest-runtime
//   vm-proxy        vm.createContext(new Proxy(...)) like Jest 30 (GlobalProxy)
//   protect         plain, after protectProperties-like marking (a symbol
//                   property) of every global of the main context, depth 2, as
//                   jest-environment-node does in a worker
//   protect-d0      plain, the same marking with depth 0 (only the globals themselves)
//   protect-d1      plain, depth 1
//   vm-proxy-localmath  vm-proxy, but Math is passed to the module wrapper as a parameter
//   vm-dontcontextify   vm.createContext(vm.constants.DONT_CONTEXTIFY): a context with an
//                   ordinary global object (no interceptors)
// Work: bench/probe-work.js, compiled in the context of the setup.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { jisRequire } = require('./variant')
const setup = process.argv[2]
const reps = Number(process.argv[process.argv.indexOf('--reps') + 1] || 3)
const req = jisRequire('stock')

const PROTECT = Symbol.for('$$jest-protect-from-deletion')
function protect(value, depth) {
  if (depth >= 0 && value !== null && (typeof value === 'object' || typeof value === 'function') && !Reflect.has(value, PROTECT)) {
    Reflect.defineProperty(value, PROTECT, { configurable: true, enumerable: false, value: [], writable: true })
    for (const key of Reflect.ownKeys(value)) {
      try {
        const d = Reflect.getOwnPropertyDescriptor(value, key)
        if (d && 'value' in d) protect(d.value, depth - 1)
      } catch {}
    }
  }
}

let load
if (setup === 'plain' || setup.startsWith('protect')) {
  const depth = { protect: 2, 'protect-d0': 0, 'protect-d1': 1 }[setup]
  if (depth !== undefined) {
    for (const k of Object.getOwnPropertyNames(globalThis)) {
      const d = Object.getOwnPropertyDescriptor(globalThis, k)
      if ('value' in d) protect(d.value, depth)
    }
    // jest-environment-node also sets these through the proxy, which protects them.
    for (const v of [Buffer, ArrayBuffer, Uint8Array]) protect(v, depth)
  }
  load = (p) => require(p)
} else {
  let sandbox
  if (setup === 'vm-object') sandbox = {}
  else if (setup === 'vm-proxy') sandbox = new Proxy(Object.create(Object.getPrototypeOf(globalThis)), {
    defineProperty: (t, p, a) => Reflect.defineProperty(t, p, a),
    deleteProperty: (t, p) => Reflect.deleteProperty(t, p),
  })
  else if (setup === 'vm-proxy-localmath') sandbox = new Proxy(Object.create(Object.getPrototypeOf(globalThis)), {
    defineProperty: (t, p, a) => Reflect.defineProperty(t, p, a),
    deleteProperty: (t, p) => Reflect.deleteProperty(t, p),
  })
  else if (setup === 'vm-dontcontextify') sandbox = vm.constants.DONT_CONTEXTIFY
  else throw new Error(`unknown setup ${setup}`)
  const ctx = vm.createContext(sandbox)
  const g = vm.runInContext('this', ctx)
  // As jest-environment-node: Buffer, ArrayBuffer, and Uint8Array of the host.
  Object.assign(g, { Buffer, ArrayBuffer, Uint8Array, process, console })
  const cache = new Map()
  load = function loadModule(file) {
    if (cache.has(file)) return cache.get(file).exports
    const module = { exports: {} }
    cache.set(file, module)
    const code = fs.readFileSync(file, 'utf8')
    // vm-proxy-localmath: Math is a parameter of the wrapper, so the module
    // code reads it from the function scope and not from the global object.
    const extra = setup === 'vm-proxy-localmath' ? ',Math' : ''
    const wrapped = `({"Object.<anonymous>":function(module,exports,require,__dirname,__filename,jest${extra}){${code}\n}});`
    const fn = new vm.Script(wrapped, { filename: file }).runInContext(ctx)['Object.<anonymous>']
    const localRequire = (id) => {
      if (!id.startsWith('.') && !id.startsWith('/')) return require(id) // core modules from the host, as Jest does
      return loadModule(require.resolve(path.resolve(path.dirname(file), id)))
    }
    fn.call(module.exports, module, module.exports, localRequire, path.dirname(file), file, undefined, vm.runInContext('Math', ctx))
    return module.exports
  }
}

const { PNG } = load(req.resolve('pngjs'))
const pixelmatch = load(req.resolve('pixelmatch'))
const run = load(path.join(__dirname, 'probe-work.js'))
console.log(run(PNG, pixelmatch, reps, setup))

'use strict'

// Captures the screenshot fixtures with headless Chromium (Playwright).
// Writes fixtures/base/<id>.png, fixtures/changed/<id>.png, and
// fixtures/manifest.json. Run it with scripts/fixtures.sh.

const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const pages = require('./pages')

const OUT = path.resolve(__dirname, '..')

const CHANGES = ['text', 'color', 'shift', 'image']

function cases() {
  const list = []
  for (let s = 0; s < 32; s++) {
    let change = CHANGES[s % 4]
    let allowSizeMismatch = false
    if (s === 5 || s === 13) change = 'grow'
    if (s === 5) allowSizeMismatch = true
    list.push({ id: `component-${String(s).padStart(2, '0')}`, kind: 'component', seed: s, change, allowSizeMismatch })
  }
  for (let s = 0; s < 24; s++) {
    list.push({ id: `viewport-${String(s).padStart(2, '0')}`, kind: 'viewport', seed: s, change: CHANGES[(s + 1) % 4], allowSizeMismatch: false })
  }
  for (let s = 0; s < 8; s++) {
    let change = CHANGES[(s + 3) % 4]
    let allowSizeMismatch = false
    if (s === 3 || s === 6) change = 'grow'
    if (s === 3) allowSizeMismatch = true
    list.push({ id: `fullpage-${String(s).padStart(2, '0')}`, kind: 'fullpage', seed: s, change, allowSizeMismatch })
  }
  return list
}

async function shoot(page, kind, html, change) {
  if (kind === 'component') {
    await page.setViewportSize({ width: 400, height: change === 'grow' ? 312 : 300 })
  } else if (kind === 'viewport') {
    await page.setViewportSize({ width: 1280, height: 720 })
  } else {
    await page.setViewportSize({ width: 1920, height: 1080 })
  }
  await page.setContent(html, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  return page.screenshot({ fullPage: kind === 'fullpage', animations: 'disabled', type: 'png' })
}

async function main() {
  fs.mkdirSync(path.join(OUT, 'base'), { recursive: true })
  fs.mkdirSync(path.join(OUT, 'changed'), { recursive: true })
  const browser = await chromium.launch()
  const context = await browser.newContext({ deviceScaleFactor: 1, colorScheme: 'light' })
  const page = await context.newPage()
  const manifest = []
  for (const c of cases()) {
    const make = pages[c.kind]
    const base = await shoot(page, c.kind, make(c.seed, null), null)
    const changed = await shoot(page, c.kind, make(c.seed, c.change), c.change)
    // A second capture of the base page must give the same bytes.
    const again = await shoot(page, c.kind, make(c.seed, null), null)
    if (!again.equals(base)) throw new Error(`capture of ${c.id} is not deterministic`)
    fs.writeFileSync(path.join(OUT, 'base', `${c.id}.png`), base)
    fs.writeFileSync(path.join(OUT, 'changed', `${c.id}.png`), changed)
    manifest.push({ ...c, baseBytes: base.length, changedBytes: changed.length })
    process.stdout.write(`${c.id} ${base.length} ${changed.length}\n`)
  }
  await browser.close()
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({
    playwright: require('playwright/package.json').version,
    chromium: browser.version(),
    cases: manifest,
  }, null, 2) + '\n')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

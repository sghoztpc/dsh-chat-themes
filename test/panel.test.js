// The Settings page is mostly markup plus a stylesheet, and neither of those can be counted by the
// other tests: these read src/ and check the two halves still agree. A class the page uses and the
// sheet does not style is an invisible control; a key the page asks for and the dictionary does not
// carry prints the key itself (which is exactly how this page looked the first time it was rendered).

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => readFileSync(join(ROOT, file), 'utf8')
const css = read('src/panel.css')
const client = read('src/client.js')
const bundle = read('lib/client.js')

/** The settings page's own source: from its banner comment to the palette that follows it. */
const pageSource = (() => {
  const start = client.indexOf('// ---- the page: a studio')
  const end = client.indexOf('// ---- the /theme palette')

  assert.ok(start > 0 && end > start, 'the settings page block was not found in src/client.js')

  return client.slice(start, end)
})()

const classesUsed = [...pageSource.matchAll(/(?:className|cls):\s*'([^']+)'/g)]
  .flatMap((match) => match[1].split(/\s+/))
  .filter(Boolean)
const classesStyled = new Set([...css.matchAll(/\.(ct-[a-z0-9-]+)/g)].map((match) => match[1]))

describe('the settings page', () => {
  test('every class the page uses is styled', () => {
    const missing = [...new Set(classesUsed)].filter((name) => !classesStyled.has(name))

    assert.deepEqual(missing, [], `styled nowhere: ${missing.join(', ')}`)
  })

  test('the sheet is pasted into the bundle', () => {
    // (the bundle is one file: a stylesheet that only exists in src/ would ship as an unstyled page)
    assert.match(bundle, /const PANEL_CSS = "/)
    for (const rule of ['.ct-panel', '.ct-stage', '.ct-switch', '.ct-seg', '.ct-tile']) {
      assert.ok(bundle.includes(rule), `${rule} is not in lib/client.js`)
      assert.ok(css.includes(rule), `${rule} is not in src/panel.css`)
    }
  })

  test('the sheet loads nothing and carries no escapes', () => {
    // (the plugin refuses a theme CSS that could fetch anything, and this file becomes CSS in the page)
    assert.doesNotMatch(css, /url\(|@import|\\/)
  })

  test('every label the page asks for exists', () => {
    const dictionary = client.slice(client.indexOf('const en = {'), client.indexOf('\n}\n', client.indexOf('const en = {')))
    const keys = new Set([...dictionary.matchAll(/^\s{2}([a-zA-Z]+):/gm)].map((match) => match[1]))
    const asked = [...new Set([...pageSource.matchAll(/\bt\('([a-zA-Z]+)'\)/g)].map((match) => match[1]))]
    const missing = asked.filter((key) => !keys.has(key))

    assert.ok(asked.length > 10, 'the page stopped asking for labels')
    assert.deepEqual(missing, [], `no label for: ${missing.join(', ')}`)
  })

  test('a theme change carries the point that was clicked', () => {
    // (the circle reveal grows from the click. The old page called an originOf() that was never
    // defined in the bundle, so every tile threw ReferenceError and no theme changed)
    assert.doesNotMatch(bundle, /\boriginOf\s*\(/)
    assert.match(pageSource, /api\.setTheme\(row\.id,\s*\{/)
  })

  test('the counts in the copy are computed, not typed', () => {
    // (it used to say "17 themes ... 12 wallpapers" beside a grid of 24)
    assert.match(pageSource, /wallpapers: wallpapers\.length, colours: colours\.length/)
  })
})

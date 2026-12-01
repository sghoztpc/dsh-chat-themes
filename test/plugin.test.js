// Tests for the plugin. Everything is checked through the built bundle, because the upstream files
// are plain scripts in one shared scope (that is the repo's shape, kept on purpose): the test loads
// lib/client.js in a sandbox and asks the bundle to hand back the few internals it checks.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const CLIENT = join(ROOT, 'lib', 'client.js')

/**
 * The bundle, with its internals handed to the test instead of only apply/inject.
 * (The factory keeps everything in one scope, so the only way in is to return the api object on
 * module.exports: that is a test-time edit of the built file, never a change to what ships.)
 */
function loadBundle(file = CLIENT) {
  const source = readFileSync(file, 'utf8')
    .replace('return { apply, inject }', 'return { apply, inject, SCENES, THEMES, draw, buildTokens, normalize }')
    .replace('return module.exports', 'module.exports.api = api\n    return module.exports')
  let api
  const sandbox = {
    window: { __ModuleLoader__: { load: (entry) => { api = entry.factory(() => ({})).api } } },
    document: { documentElement: { dataset: {} }, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}) },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    performance: { now: () => 0 },
    console,
  }

  vm.runInNewContext(source, sandbox, { filename: file })

  return api
}

/** Counts what the renderer painted, without a browser canvas. */
function countingCtx() {
  const seen = { text: 0, tiles: 0 }

  return {
    seen,
    canvas: { width: 0, height: 0 },
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    globalCompositeOperation: 'source-over',
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    fillRect() {},
    roundRect() {
      seen.tiles += 1
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText() {
      seen.text += 1
    },
  }
}

const api = loadBundle()

describe('the bundle', () => {
  test('exports apply and inject for the harness loader', () => {
    assert.equal(typeof api.apply, 'function')
    assert.equal(JSON.stringify(api.inject), JSON.stringify(['slots', 'locale', 'theme']))
  })

  test('lib/client.js is up to date with src/', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chat-themes-'))
    const out = join(dir, 'client.js')

    execFileSync(process.execPath, [join(ROOT, 'tools', 'build.mjs'), '--out', out], { stdio: 'pipe' })
    assert.equal(readFileSync(out, 'utf8'), readFileSync(CLIENT, 'utf8'), 'run: node tools/build.mjs')
  })
})

describe('themes', () => {
  const { THEMES } = api

  test('the 17 from the repo plus the 12 samples, and Default', () => {
    assert.equal(THEMES.length, 30) // Default + 5 colour themes + 12 wallpapers, then the 12 samples
    assert.equal(THEMES.filter((t) => t.wallpaper).length, 24) // 12 upstream + 12 samples
    assert.equal(THEMES.filter((t) => !t.wallpaper).length, 6) // Default + the 5 colour themes
    for (const t of THEMES) assert.equal(typeof t.name, 'string', t.id)
    for (const t of THEMES.filter((x) => x.bg)) {
      for (const key of ['bg', 'text', 'accent']) assert.match(t[key], /^#[0-9a-f]{6}$/i, `${t.id}.${key}`)
    }
  })

  test('every wallpaper has a scene, and every sample is one of ours', () => {
    for (const t of THEMES.filter((x) => x.wallpaper)) {
      assert.ok(api.SCENES[t.wallpaper], `${t.id} has no scene`)
      assert.equal(t.wallpaper, t.id)
      assert.ok(t.vars['wall-sky'], `${t.id} has no sky`)
      assert.ok(t.vars['wall-glass'], `${t.id} has no glass`)
    }
    for (const id of ['ha-long', 'aurora', 'valve-radio', 'paper-boats', 'amber-crt', 'tokyo-rain', 'cappuccino', 'e-ink-study', 'catppuccin-mocha', 'rose-pine-sakura', 'night-train', 'citrus-grove']) assert.ok(THEMES.some((t) => t.id === id), id)
  })

  test('the twelve samples sit next to the twelve: 24 scenes in all', () => {
    const sceneIds = Object.keys(api.SCENES).sort()
    const wallpaperIds = THEMES.filter((t) => t.wallpaper).map((t) => t.wallpaper).sort()

    assert.equal(sceneIds.join(','), wallpaperIds.join(','))
  })
})

describe('scenes', () => {
  const COLS = 80
  const ROWS = 40

  test('every character in an art has a palette entry (or is the dot filler)', () => {
    for (const [id, scene] of Object.entries(api.SCENES)) {
      for (const sprite of scene.sprites?.(COLS, ROWS, 1.7) ?? []) {
        if (!sprite.art) continue
        for (const row of sprite.art) {
          for (const ch of row) {
            if (ch === '.' || ch === ' ') continue
            assert.ok(sprite.pal?.[ch], `${id}: art character ${JSON.stringify(ch)} has no palette entry`)
          }
        }
      }
    }
  })

  test('every scene paints something, and keeps painting as time moves', () => {
    for (const [id, scene] of Object.entries(api.SCENES)) {
      const first = countingCtx()
      const later = countingCtx()

      api.draw({ ctx: first, scene, time: 0, last: 0, measured: performance.now(), col: undefined, grid: true, veil: 0.4, bg: '#101010', width: COLS * 22, height: ROWS * 22, speed: 1 })
      api.draw({ ctx: later, scene, time: 7.5, last: 0, measured: performance.now(), col: [200, 600], grid: false, veil: 0.4, bg: '#101010', width: COLS * 22, height: ROWS * 22, speed: 1 })
      assert.ok(first.seen.text > 30, `${id} drew only ${first.seen.text} characters`)
      assert.ok(later.seen.text > 30, `${id} drew only ${later.seen.text} characters after time moved`)
    }
  })

  test('a scene cell only returns cells with a colour', () => {
    for (const [id, scene] of Object.entries(api.SCENES)) {
      if (!scene.cell) continue
      for (let y = 0; y < ROWS; y += 3) {
        for (let x = 0; x < COLS; x += 3) {
          const c = scene.cell(x, y, COLS, ROWS, 3.3)

          if (c && c.fg !== undefined) assert.match(c.fg, /^(#[0-9a-f]{6}|rgba?\()/i, `${id} at ${x},${y}: fg ${JSON.stringify(c.fg)} is not a colour`)
          if (c && c.bg !== undefined) assert.match(c.bg, /^#[0-9a-f]{6}$/i, `${id} at ${x},${y}: bg ${JSON.stringify(c.bg)} is not a colour`)
        }
      }
    }
  })
})

describe('harness tokens', () => {
  const { THEMES, buildTokens } = api
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))

    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)

    return (hi + 0.05) / (lo + 0.05)
  }

  test('the labels that sit on a filled surface stay readable on it', () => {
    // (the app puts label-primary-inverted inside button-contrast-fill, and label-on-color inside
    // brand-primary: both are solid pairs, so a theme that gets them wrong is unreadable, not just ugly)
    for (const t of THEMES.filter((x) => x.bg)) {
      const tokens = buildTokens(t, { wallpaper: true })
      const pairs = [
        ['--dsw-alias-label-primary-inverted', '--dsw-alias-button-contrast-fill'],
        ['--dsw-alias-label-on-color', '--dsw-alias-brand-primary'],
      ]

      for (const [label, fill] of pairs) {
        const ratio = contrast(tokens[label].dark, tokens[fill].dark)

        assert.ok(ratio >= 4.5, `${t.id}: ${label} on ${fill} is ${ratio.toFixed(1)}:1`)
      }
    }
  })

  test('the neutral ramp runs from the theme background to its text, in both tastes of theme', () => {
    // (every alias the app declares is spelled with an index of this ramp, so a broken middle step is a
    // surface in the wrong place -- the account menu and the slash-command list are painted from it)
    for (const t of THEMES.filter((x) => x.bg)) {
      const tokens = buildTokens(t, { wallpaper: true })
      const at = (index) => tokens[`--dsw-static-neutral-bluish-${index}`].dark

      assert.equal(at('00'), t.bg, `${t.id}: ramp starts at the background`)
      assert.equal(at('1000'), t.text, `${t.id}: ramp ends at the text`)
      assert.equal(tokens['--dsw-static-deepseek-500'].dark, t.accent, `${t.id}: brand 500 is the accent`)

      const steps = ['00', '50', '55', '60', '75', '90', '100', '150', '200', '300', '310', '400', '500', '600', '700', '750', '800', '850', '875', '900', '950', '1000']
      const lumas = steps.map((step) => luminance(at(step)))
      const down = lumas.every((value, i) => i === 0 || value < lumas[i - 1])
      const up = lumas.every((value, i) => i === 0 || value > lumas[i - 1])

      assert.ok(down || up, `${t.id}: the ramp is not monotonic (${lumas.map((l) => l.toFixed(2)).join(' ')})`)
      assert.notEqual(at('50'), at('00'), `${t.id}: the first step is invisible`)
    }
  })

  test('every theme gives light and dark values for every token', () => {
    for (const t of THEMES.filter((x) => x.bg)) {
      const tokens = buildTokens(t, { wallpaper: true })

      assert.ok(Object.keys(tokens).length > 25, t.id)
      for (const [name, value] of Object.entries(tokens)) {
        assert.match(name, /^--dsw-/, name)
        for (const mode of ['light', 'dark']) assert.equal(typeof value[mode], 'string', `${t.id} ${name} ${mode}`)
      }
    }
  })

  test('text stays readable on the base, and the accent is visible on it', () => {
    for (const t of THEMES.filter((x) => x.bg)) {
      for (const wallpaper of [true, false]) {
        const tokens = buildTokens(t, { wallpaper })
        const base = tokens['--dsw-alias-bg-base'].dark
        const text = tokens['--dsw-alias-label-primary'].dark
        const accent = tokens['--dsw-alias-brand-primary'].dark

        // (with a wallpaper the base is translucent, so only the solid case can be measured)
        if (!wallpaper) assert.ok(contrast(base, text) >= 7, `${t.id}: text on base is ${contrast(base, text).toFixed(1)}:1`)
        assert.ok(luminance(accent) !== luminance(base), `${t.id}: accent is the base`)
      }
    }
  })

  test('every token is one the running app actually declares', () => {
    // The registry the Theme provider lists (38 names) is narrower than the CSS the app ships, and a
    // token set from the registry alone left the menu, the settings cards and the New Session button on
    // the app's own colours. The fixture is every --dsw-* name the shipped CSS declares, scanned out of
    // resources/app.asar; a token that is not in it would be a name nothing paints.
    const fixture = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'harness-tokens.json'), 'utf8'))
    const known = new Set(fixture.names)

    assert.ok(known.size >= 180, `the fixture only knows ${known.size} names`)
    for (const t of api.THEMES.filter((x) => x.bg)) {
      for (const name of Object.keys(api.buildTokens(t, { wallpaper: true }))) assert.ok(known.has(name), `${t.id}: unknown token ${name}`)
    }
  })

  test('with the wallpaper off, the large surfaces are opaque', () => {
    for (const t of THEMES.filter((x) => x.bg)) {
      for (const name of ['--dsw-alias-bg-base', '--dsw-alias-bg-layer-1']) {
        assert.doesNotMatch(buildTokens(t, { wallpaper: false })[name].dark, /^rgba/, `${t.id} ${name}`)
        assert.match(buildTokens(t, { wallpaper: true })[name].dark, /^rgba/, `${t.id} ${name} while walling`)
      }
    }
  })
})

describe('settings', () => {
  const { normalize } = api

  test('defaults match the reference look', () => {
    assert.deepEqual(JSON.parse(JSON.stringify(normalize(null))), {
      theme: 'moonlit', enabled: true, wallpaper: true, cell: 14, motion: 'grid', speed: 4, veil: 0.4, scrim: 0, reveal: true,
    })
  })

  test('odd values fall back instead of breaking the renderer', () => {
    const s = JSON.parse(JSON.stringify(normalize({ theme: 'nope', cell: 3, motion: 'wobble', speed: 'fast', veil: 9, scrim: -2 })))

    assert.equal(s.theme, 'moonlit')
    assert.equal(s.cell, 14)
    assert.equal(s.motion, 'grid')
    assert.equal(s.speed, 4)
    assert.equal(s.veil, 1)
    assert.equal(s.scrim, 0)
    assert.equal(normalize({ enabled: false }).enabled, false)
    assert.equal(normalize({ cell: 22, motion: 'smooth', speed: 8, scrim: 9 }).scrim, 0.85)
    assert.equal(normalize({ cell: 22, motion: 'smooth', speed: 8 }).cell, 22)
  })
})

test('the plugin manifest names the client half and the patch', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

  assert.equal(pkg.name, 'dsh-chat-themes')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.match(readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8'), /dsh-chat-themes/)
  assert.match(readFileSync(CLIENT, 'utf8'), /__ModuleLoader__\.load/)
})

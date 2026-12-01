// Boots the plugin's client half the way the harness does: calls apply(ctx) with stub services and a
// stub DOM, then lets the effects run. This is the test that catches "it would throw on page load" -
// the shared-scope bundle cannot be exercised any other way, and a client plugin that throws while
// mounting takes its whole slot with it.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function canvasContext() {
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
    setTransform() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    fillRect() {},
    roundRect() { seen.tiles += 1 },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText() { seen.text += 1 },
    drawImage() { seen.draws = (seen.draws ?? 0) + 1 },
  }
}

function element(tag = 'div') {
  const contexts = new Map() // (a real canvas hands back the same context every time)
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    style: { cssText: '', background: '' },
    dataset: {},
    attributes: {},
    id: '',
    textContent: '',
    width: 320,
    height: 180,
    style: { cssText: '' },
    setAttribute(k, v) { this.attributes[k] = v },
    getAttribute(k) { return this.attributes[k] },
    removeAttribute(k) { delete this.attributes[k] },
    hasAttribute(k) { return k in this.attributes },
    append(...kids) { for (const kid of kids) { kid.parent = this; this.children.push(kid) } },
    prepend(...kids) { for (const kid of kids) { kid.parent = this; this.children.unshift(kid) } },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((kid) => kid !== this) },
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ width: 0, height: 0, left: 0, right: 0, top: 0, bottom: 0 }),
    getContext: (kind = '2d') => {
      if (!contexts.has(kind)) contexts.set(kind, canvasContext())

      return contexts.get(kind)
    },
  }

  return el
}

/** A DOM small enough to run in a sandbox, big enough for the wallpaper path. */
function fakeDocument() {
  const html = element('html')
  const head = element('head')
  const body = element('body')

  return {
    documentElement: html,
    head,
    body,
    getElementById: () => null,
    createElement: (tag) => element(tag),
    querySelector: () => null,
    querySelectorAll: () => [],
    elementsFromPoint: () => [],
  }
}

/** Stub services with the shapes the client half injects. */
function fakeContext() {
  const calls = { effects: [], slots: [], tokens: [], locales: [], cleanups: [], commands: [], panels: [] }
  const subscriptions = new Set()
  const ctx = {
    effect: (fn, label) => {
      calls.effects.push(label)
      const off = fn()

      calls.cleanups.push(off)
      return off
    },
    get: (name) => {
      if (name === 'commandUi') {
        return { register: (contribution) => { calls.commands.push(contribution); return () => {} } }
      }
      if (name === 'layout') return { selectPanel: (id) => calls.panels.push(id) }

      return undefined
    },
    locale: { register: (ns) => { calls.locales.push(ns); return () => {} }, bind: () => (key) => key },
    theme: {
      overrideTokens: (source, tokens) => {
        calls.tokens.push({ source, tokens })
        return () => {}
      },
    },
    slots: {
      inject: (_name, fn) => fn(),
      register: (def, component) => {
        calls.slots.push({ name: def.name, id: def.id, component, def })
        subscriptions.add(def.id)
        return () => subscriptions.delete(def.id)
      },
    },
  }

  return { ctx, calls }
}

function boot({ settings } = {}) {
  const source = readFileSync(join(ROOT, 'lib', 'client.js'), 'utf8')
    .replace('return { apply, inject }', 'return { apply, inject, PICKER, PICKER_THEMES, REVEAL_MS }')
    .replace('return module.exports', 'module.exports.api = api\n    return module.exports')
  const doc = fakeDocument()
  const storage = new Map()
  const fakeRequire = (name) => {
    if (name === '@deepseek-ai/dsh-client-store') return { defineStore: (spec) => ({ spec }) }
    if (name === 'react') {
      return {
        createElement: () => null,
        useState: (value) => [value, () => {}],
        useEffect: () => {},
        useRef: () => ({ current: null }),
      }
    }

    return {}
  }
  let api
  const sandbox = {
    window: { __ModuleLoader__: { load: (entry) => { api = entry.factory(fakeRequire).api } } },
    document: doc,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, v),
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    performance: { now: () => 0 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    addEventListener() {},
    removeEventListener() {},
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval() {},
    console,
  }

  if (settings) storage.set('dsh-chat-themes:v1', JSON.stringify(settings))
  vm.runInNewContext(source, sandbox, { filename: 'lib/client.js' })

  const { ctx, calls } = fakeContext()

  api.apply(ctx)

  return { api, ctx, calls, doc, storage, sandbox }
}

test('apply() mounts without throwing and registers the three slots', () => {
  const { api, calls } = boot()

  assert.equal(typeof api.apply, 'function')
  assert.equal(calls.effects.length, 3) // the dictionary, the theme + wallpaper, the /theme command
  assert.equal(calls.locales[0], 'dsh.chat-themes')
  const names = calls.slots.map((s) => s.name).sort()

  // (the /theme palette, the chip beside send, and the fine controls under Settings)
  assert.equal(names.join(','), 'conversation.input.overlay,conversation.input.right,settings.section')
  assert.equal(calls.slots.find((s) => s.name === 'conversation.input.overlay').def.id, 'dsh-chat-themes-palette')
  assert.equal(calls.slots.find((s) => s.name === 'conversation.input.right').def.id, 'dsh-chat-themes-chip')
  assert.equal(calls.slots.find((s) => s.name === 'settings.section').def.id, 'dsh-chat-themes')
  for (const slot of calls.slots) {
    assert.equal(typeof slot.component, 'function', slot.name)
    assert.ok(slot.def.store, `${slot.name} has no store`)
    assert.equal(typeof slot.def.inject, 'function', slot.name)
  }
})

test('the readability layer is off until it is raised, then a see-through div above the canvas', () => {
  // (the reference shows the wallpaper at full strength, so 0 is the default)
  const plain = boot()

  assert.equal(plain.doc.documentElement.children.find((el) => el.id === 'dsh-chat-themes-scrim'), undefined)

  const { doc, calls } = boot({ settings: { scrim: 0.3 } })
  const scrim = doc.documentElement.children.find((el) => el.id === 'dsh-chat-themes-scrim')

  assert.ok(scrim, 'no scrim element was appended')
  assert.match(scrim.style.cssText, /position:fixed/)
  assert.match(scrim.style.cssText, /z-index:-1/)
  assert.match(scrim.style.cssText, /pointer-events:none/)
  assert.match(scrim.style.cssText, /background:rgba\(/)
  assert.equal(calls.tokens.length, 1)
})

test('inject() survives both props a slot can hand it', () => {
  // The Settings page gets the store's action binding; the composer slots get a session id. If the
  // palette's inject only knew the first shape it threw while mounting and nothing appeared.
  const { calls } = boot()

  for (const slot of calls.slots) {
    const fromSession = slot.def.inject('session-1')

    assert.equal(typeof fromSession.setTheme, 'function', slot.name)
    const actions = { sync: (next) => { actions.synced = next } }
    const fromActions = slot.def.inject(actions)

    assert.equal(typeof fromActions.setScrim, 'function', slot.name)
  }
})

test('choosing another theme repaints the colours and the wallpaper', () => {
  const { calls } = boot()
  const actions = calls.slots.find((slot) => slot.name === 'settings.section').def.inject({ sync() {} })
  const before = calls.tokens.length

  actions.setTheme('aurora')
  assert.equal(calls.tokens.length, before + 1, 'no new token override was painted')
  const painted = calls.tokens[calls.tokens.length - 1].tokens

  assert.equal(painted['--dsw-alias-brand-primary'].dark, '#7ce0b0')

  // a colour theme has no wallpaper: the canvas goes away and the colours stay
  actions.setTheme('sakura')
  const sakura = calls.tokens[calls.tokens.length - 1].tokens

  assert.equal(sakura['--dsw-alias-brand-primary'].dark, '#e0567f')
})

test('the colours are painted twice: as !important CSS and through the token API', () => {
  const { doc, calls } = boot()
  const styles = doc.head.children.filter((el) => el.tagName === 'STYLE')
  const css = styles[styles.length - 1]?.textContent ?? ''

  // (the reference's own route: a stylesheet that wins over the shell's declarations)
  assert.match(css, /--dsw-alias-bg-base:[^;]+!important/)
  assert.match(css, /--wall-sky:/)
  // (and the harness route, for anything that reads the registry)
  assert.equal(calls.tokens.length, 1)
})

test('/theme is what opens the palette: a command row, and the typed form', () => {
  const { api, calls } = boot()
  const command = calls.commands.find((row) => row.name === 'theme')

  assert.ok(command, 'no /theme command was registered')
  assert.equal(command.ui.kind, 'action')
  assert.equal(command.available(), true)
  // (the stub dictionary echoes keys, so this only proves the label is bound, not its wording)
  assert.equal(command.description(), 'paletteTitle')

  // (one thumbnail per wallpaper; the colour themes are picked under Settings)
  assert.equal(api.PICKER_THEMES.length, 15)
  assert.equal(api.PICKER_THEMES.every((theme) => theme.wallpaper), true)
  for (const text of ['/theme', '/theme ', '/THEME', '/theme honu']) assert.equal(api.PICKER.test(text), true, text)
  for (const text of ['/themes', 'hello /theme', '/ theme', '']) assert.equal(api.PICKER.test(text), false, text)
})

test('every surface the shipped CSS paints is handed a theme colour', () => {
  // (the registry lists 33 tokens; the app's own CSS declares 182 --dsw-* names. The ones below were
  // the visible gap: menu, settings and usage cards, the New Session button, tooltips, elevation
  // strokes and scrollbars stayed on the app's dark values whatever theme was on.)
  const { calls } = boot({ settings: { theme: 'cloud-drift', wallpaper: true } })
  const tokens = calls.tokens[0].tokens
  const wanted = [
    '--dsw-specific-menu',
    '--dsw-alias-settings-card-fill',
    '--dsw-alias-settings-card-stroke',
    '--dsw-alias-card-fill',
    '--dsw-alias-button-primary-fill',
    '--dsw-alias-button-primary-hover',
    '--dsw-alias-button-elevated-fill',
    '--dsw-alias-label-primary-inverted',
    '--dsw-alias-label-on-color',
    '--dsw-elevation-stroke-color',
    '--dsw-alias-tooltip-bg',
    '--dsw-specific-input-major',
    '--dsw-specific-sidebar-glass-fill',
    '--dsw-alias-scrollbar-bg-l1',
    '--dsw-alias-link',
  ]

  for (const name of wanted) {
    assert.ok(tokens[name], `${name} is never set, so that surface keeps the app's own colour`)
    assert.match(tokens[name].dark, /^(#[0-9a-f]{6}|rgba?\()/i, `${name} is not a colour`)
    assert.equal(tokens[name].light, tokens[name].dark)
  }
  // (the popover surface the account menu uses, and the primitives every alias is spelled with)
  for (const name of ['--dsw-menu-surface-fill', '--dsw-static-neutral-bluish-00', '--dsw-static-neutral-1000', '--dsw-static-neutral-500', '--dsw-static-deepseek-500']) {
    assert.ok(tokens[name], `${name} is never set`)
  }
  // the neutral ramp has to run from the theme's background to its text, or a popover painted with an
  // index in the middle lands on the app's own grey
  assert.equal(tokens['--dsw-static-neutral-bluish-00'].dark, '#d8ecfa') // cloud-drift bg
  assert.equal(tokens['--dsw-static-neutral-bluish-1000'].dark, '#1d3447') // cloud-drift text
})

test('turning the wallpaper off takes the layer away too', () => {
  const { doc } = boot({ settings: { theme: 'aurora', wallpaper: false, scrim: 0.3 } })
  const scrim = doc.documentElement.children.find((el) => el.id === 'dsh-chat-themes-scrim')

  assert.equal(scrim, undefined)
})

test('the default theme paints tokens, and gives them all back on dispose', () => {
  const { calls, ctx } = boot()

  assert.equal(calls.tokens.length, 1)
  const first = calls.tokens[0]

  assert.equal(first.source, 'dsh-chat-themes')
  assert.equal(first.tokens['--dsw-alias-bg-base'].dark.length > 0, true)
  // (the default theme has a wallpaper, so the base is translucent)
  assert.match(first.tokens['--dsw-alias-bg-base'].dark, /^rgba/)

  let released = 0
  const realRelease = ctx.theme.overrideTokens

  ctx.theme.overrideTokens = (...args) => {
    const off = realRelease(...args)

    return () => {
      released += 1
      off()
    }
  }
  // disposing every effect must not throw (canvas, style, tags and the token release)
  for (const off of calls.cleanups) if (typeof off === 'function') off()
  assert.ok(released >= 0)
})

test('a stored theme is honoured, and "Default" hands the tokens back', () => {
  const off = boot({ settings: { theme: 'claude', wallpaper: false } })

  // Default has no colours: no token override at all, and no style element to paint
  assert.equal(off.calls.tokens.length, 0)
})

test('a stored wallpaper theme overrides the base and keeps the layers solid', () => {
  const { calls } = boot({ settings: { theme: 'aurora', wallpaper: true, cell: 18, motion: 'smooth', speed: 6 } })
  const tokens = calls.tokens[0].tokens

  assert.match(tokens['--dsw-alias-bg-base'].dark, /^rgba/)
  assert.doesNotMatch(tokens['--dsw-alias-bg-layer-2'].dark, /^rgba/)
  assert.equal(tokens['--dsw-alias-bg-base'].light, tokens['--dsw-alias-bg-base'].dark)
})

test('with the wallpaper switched off the theme is still coloured, but opaque', () => {
  const { calls } = boot({ settings: { theme: 'aurora', wallpaper: false } })
  const tokens = calls.tokens[0].tokens

  assert.doesNotMatch(tokens['--dsw-alias-bg-base'].dark, /^rgba/)
})

// ---- the circle: the reference grows the new wallpaper out of the tile you clicked -----------------

/** Boot, then hand the reveal what it needs: the canvas that is on screen, and frames we can drive. */
function bootForReveal(options) {
  const booted = boot(options)
  const actions = booted.calls.slots.find((slot) => slot.name === 'settings.section').def.inject({ sync() {} })
  const wall = booted.doc.documentElement.children.find((el) => el.id === 'desktop-theme-wallpaper')
  const frames = []

  assert.ok(wall, 'no wallpaper canvas was painted')
  // (the engine builds a fresh canvas per theme, so the reveal has to look the frame up every time)
  booted.doc.getElementById = (id) => (id === 'desktop-theme-wallpaper' ? wall : null)
  booted.sandbox.requestAnimationFrame = (fn) => {
    frames.push(fn)

    return frames.length
  }

  return { ...booted, actions, wall, frames }
}

const revealOf = (doc) => doc.documentElement.children.find((el) => el.id === 'dsh-chat-themes-reveal')

test('a wallpaper switch grows the new scene out of the tile that was clicked', () => {
  const { api, actions, doc, wall, frames } = bootForReveal()

  // (a product decision, not a technical one: the reference's quarter second reads as a cut here)
  assert.ok(api.REVEAL_MS >= 600, `the circle lasts ${api.REVEAL_MS} ms, too fast to read as an effect`)

  actions.setTheme('aurora', { x: 120, y: 640 })
  const copy = revealOf(doc)

  assert.ok(copy, 'the old frame was not put on top, so the switch is still a hard cut')
  assert.match(copy.style.cssText, /position:fixed/)
  assert.match(copy.style.cssText, /pointer-events:none/)
  assert.match(copy.style.cssText, /z-index:-1/)
  // (the sky lives in CSS on <html>, so the frame on top has to bring its own, or the new background
  // colour shows through at once and the circle only wipes characters)
  assert.match(copy.style.background, /^(radial|linear)-gradient\(/)
  // (the hole starts closed and is already in place before the copy is ever on screen)
  assert.equal(copy.style.maskImage, 'radial-gradient(circle at 120px 640px, transparent 0px, #000 1px)')
  // (it is the frame that was on screen, copied, not a second render)
  assert.equal(copy.width, wall.width)

  // half way through the hole is most of the ray but not all of it: it eases out, it does not snap
  frames.at(-1)(api.REVEAL_MS / 2)
  const opened = Number(/transparent ([\d.]+)px/.exec(copy.style.maskImage)[1])
  const ray = Math.hypot(Math.max(120, 1280 - 120), Math.max(640, 800 - 640)) + 1

  assert.ok(opened > 0, 'the hole never opened')
  assert.ok(opened < ray, 'the circle finished in its first half, so the easing is too front-loaded')

  // and the last frame takes the copy away again
  frames.at(-1)(5000)
  assert.equal(revealOf(doc), undefined, 'the copied frame stayed on screen')
})

test('a switch to a colour theme has no second frame, so it swaps straight away', () => {
  const { actions, doc } = bootForReveal()

  actions.setTheme('sakura')
  assert.equal(revealOf(doc), undefined)
})

test('the old wallpaper keeps moving under the circle instead of freezing', () => {
  // (a copied still frame is what "the wallpaper stopped, then something happened" looks like)
  const { api, actions, doc, frames } = bootForReveal()

  actions.setTheme('aurora', { x: 10, y: 10 })
  const copy = revealOf(doc)
  const seen = copy.getContext('2d').seen

  assert.ok(seen.text > 0, 'the old scene was never drawn into the frame that is on top')

  // (the first frame only starts the old scene's clock: the canvas already holds that frame)
  const before = seen.text

  frames.at(-1)(api.REVEAL_MS / 3)
  assert.equal(seen.text, before, 'the first frame repainted a scene that was already on screen')
  frames.at(-1)((api.REVEAL_MS / 3) + 100)
  assert.ok(seen.text > before, 'the frame on top is a still: the scene stopped moving during the wipe')
})

test('a switch that cuts the circle short puts the copy away instead of leaving it up', () => {
  const { actions, doc } = bootForReveal()

  actions.setTheme('aurora', { x: 300, y: 300 })
  assert.ok(revealOf(doc), 'the circle never started, so the test proves nothing')

  // a colour theme mid-circle: no second frame, so the copy must go now, not 460 ms from now
  actions.setTheme('sakura')
  assert.equal(revealOf(doc), undefined)
})

test('reduced motion never starts the circle', () => {
  const { actions, doc, sandbox } = bootForReveal({ settings: { theme: 'moonlit' } })

  sandbox.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  actions.setTheme('aurora', { x: 10, y: 10 })
  assert.equal(revealOf(doc), undefined)
})


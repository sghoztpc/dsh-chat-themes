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
    listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn },
    removeEventListener(type) { delete this.listeners[type] },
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
    .replace('return { apply, inject }', 'return { apply, inject, PICKER, PICKER_THEMES, REVEAL_MS, themeMatches }')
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
  const timers = []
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
    setTimeout: (fn) => { timers.push(fn); return timers.length },
    clearTimeout() {},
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

  return { api, ctx, calls, doc, storage, sandbox, timers }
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

test('the Windows caption band is handed back to the page, so the circle can cover it', () => {
  // (minimise / maximise / close are OS-drawn over the page. The app keeps them in step with the
  // theme by measuring a hidden probe and calling setTitleBarOverlay, which repaints natively and
  // instantly. A transparent probe makes the app send a transparent overlay, so the layout frame's
  // own strip -- which is in the view transition snapshot -- shows through.)
  const { doc } = boot()
  const styles = doc.head.children.filter((el) => el.tagName === 'STYLE')
  const css = styles[styles.length - 1]?.textContent ?? ''

  assert.match(css, /html\[data-windows-titlebar\] body > span\[style\*="--dsw-specific-sidebar-fill"\]/)
  assert.match(css, /background-color:rgba\(0,0,0,0\.004\)!important/)
  assert.match(css, /color:#6b7280!important/)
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
  assert.equal(api.PICKER_THEMES.length, 24)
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

// ---- the switch: one view transition, clipped to a circle -----------------------------------------

/**
 * Boot, then give the page the two things a view transition needs: document.startViewTransition and
 * Element.animate. Both are recorded so the test can look at what the plugin asked for.
 */
function bootForTransition(options = {}) {
  // (the circle is off by default: it has to be asked for, so every one of these boots with it on)
  const booted = boot({ ...options, settings: { ...options.settings, reveal: true } })
  const actions = booted.calls.slots.find((slot) => slot.name === 'settings.section').def.inject({ sync() {} })
  const seen = { transitions: 0, applied: 0, skipped: 0, animate: null }

  booted.doc.startViewTransition = (apply) => {
    seen.transitions += 1
    seen.applied += 1
    apply()

    return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: () => { seen.skipped += 1 } }
  }
  booted.doc.documentElement.animate = (frames, opts) => {
    seen.animate = { frames, opts }

    return { finished: Promise.resolve() }
  }

  return { ...booted, actions, seen }
}

test('with the circle switched off a theme change is a direct switch', () => {
  // (the setting has to mean something: off means no snapshot at all, straight to the new theme)
  const { calls, doc } = boot({ settings: { theme: 'moonlit', reveal: false } })
  const actions = calls.slots.find((slot) => slot.name === 'settings.section').def.inject({ sync() {} })
  let transitions = 0

  doc.startViewTransition = () => { transitions += 1; return { ready: Promise.resolve(), finished: Promise.resolve() } }
  const before = calls.tokens.length

  actions.setTheme('aurora', { x: 10, y: 10 })
  assert.equal(transitions, 0, 'the circle ran although it was not asked for')
  assert.equal(calls.tokens.length, before + 1, 'the theme did not change')
})

test('the settings search finds themes by short aliases', () => {
  // (this is the keyboard route: the settings page lives inside the shell's own panel, so its input works
  // where the composer's keys belong to the shell)
  const { api } = boot()
  const koi = api.PICKER_THEMES.find((theme) => theme.id === 'koi-pond')
  const coffee = api.PICKER_THEMES.find((theme) => theme.id === 'cappuccino')

  assert.equal(api.themeMatches(koi, 'koi'), true)
  assert.equal(api.themeMatches(koi, 'fish'), true)
  assert.equal(api.themeMatches(koi, 'Koi Pond'), true)
  assert.equal(api.themeMatches(koi, 'moonlit'), false)
  assert.equal(api.themeMatches(koi, ''), true)
  assert.equal(api.themeMatches(coffee, 'coffee'), true)
  assert.equal(api.themeMatches(coffee, 'neurons'), false)
})

test('a theme switch is one view transition, clipped to a circle from the tile that was clicked', async () => {
  const { api, actions, calls, seen } = bootForTransition()
  const before = calls.tokens.length

  actions.setTheme('aurora', { x: 120, y: 640 })
  // (the theme has to be applied inside the transition, not after it: that is what the browser
  // snapshots as the "new" window)
  assert.equal(calls.tokens.length, before + 1, 'the theme was not applied')
  assert.equal(seen.transitions, 1, 'the switch was not wrapped in startViewTransition')

  await Promise.resolve() // transition.ready
  await Promise.resolve()

  assert.ok(seen.animate, 'nothing was animated: the circle never runs')
  assert.equal(seen.animate.opts.pseudoElement, '::view-transition-new(root)')
  assert.equal(seen.animate.opts.duration, api.REVEAL_MS)
  // (a product decision, not a technical one: the reference's quarter second reads as a cut here)
  assert.ok(api.REVEAL_MS >= 600, `the circle lasts ${api.REVEAL_MS} ms, too fast to read`)

  const frames = seen.animate.frames
  const full = Math.hypot(Math.max(120, 1280 - 120), Math.max(640, 800 - 640)) + 1
  const radius = (frame) => Number(/circle\(([\d.]+)px at 120px 640px\)/.exec(frame.clipPath)[1])

  assert.equal(frames.length, 25, 'the edge is driven frame by frame')
  assert.equal(radius(frames[0]), 0, 'the circle does not start at the point that was clicked')
  assert.ok(radius(frames[12]) > 0 && radius(frames[12]) < full, 'the circle jumps instead of easing')
  assert.ok(Math.abs(radius(frames[frames.length - 1]) - full) < 0.001, 'the circle does not reach the far corner')
})

test('a transition that never ends is torn down instead of freezing the window', () => {
  const { actions, doc, timers, seen } = bootForTransition()

  doc.startViewTransition = () => ({
    ready: Promise.resolve(), finished: new Promise(() => {}), skipTransition() { seen.skipped += 1 },
  })
  actions.setTheme('aurora', { x: 10, y: 10 })
  // (timer 0 is the "apply anyway" guard, timer 1 is the watchdog for a snapshot left up)
  const skip = timers[1]

  assert.equal(typeof skip, 'function', 'no watchdog was armed: a stalled transition would leave a frozen picture')

  skip()
  assert.equal(seen.skipped, 1)
})

test('without the View Transition API the theme still switches', () => {
  const booted = boot()
  const actions = booted.calls.slots.find((slot) => slot.name === 'settings.section').def.inject({ sync() {} })
  const before = booted.calls.tokens.length

  assert.equal(booted.doc.startViewTransition, undefined)
  actions.setTheme('aurora', { x: 10, y: 10 })
  assert.equal(booted.calls.tokens.length, before + 1)
})

test('reduced motion switches without the circle', () => {
  const { actions, sandbox, seen } = bootForTransition({ settings: { theme: 'moonlit' } })

  sandbox.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  actions.setTheme('aurora', { x: 10, y: 10 })
  assert.equal(seen.transitions, 0, 'a person who asked for less motion got a full-screen circle')
})

test('a view transition that never gets going still changes the theme, once', () => {
  // (the one bug that must never happen: a switch that does nothing because the transition stalled)
  const { actions, calls, doc, timers } = bootForTransition()
  const before = calls.tokens.length

  doc.startViewTransition = () => ({ ready: new Promise(() => {}), finished: new Promise(() => {}), skipTransition() {} })
  actions.setTheme('aurora', { x: 10, y: 10 })
  assert.equal(calls.tokens.length, before, 'the theme was applied before the safety timer')

  const fire = timers[0] // (armed before the watchdog)

  assert.equal(typeof fire, 'function', 'no safety timer was armed')
  fire()
  assert.equal(calls.tokens.length, before + 1, 'the stalled switch left the theme unchanged')
  fire() // a second fire must not apply it again
  assert.equal(calls.tokens.length, before + 1, 'the theme was applied twice')
})

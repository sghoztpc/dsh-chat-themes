#!/usr/bin/env node
// Renders the Settings page to a PNG. The tests count elements; they cannot see the page, and a
// settings screen is exactly the thing that has to be looked at.
//
// This is a STILL renderer: it loads the real bundle (lib/client.js), boots it against a ~60-line
// stand-in for React, mounts the real ChatThemesPage and screenshots it at the size of the settings
// pane. The markup, class names, copy and the stylesheet are the shipping ones; what it does not do is
// clicks and state updates -- those need the app.
//
// Run: node tools/preview-panel.mjs [--width 579] [--height 860] [--states colour,live,off] [--no-shot]
// Out: .preview/panel-<state>.png (+ .preview/panel-<state>.html to open by hand)

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.preview')

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`)

  return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback
}

const WIDTH = Number(arg('width', 579))
const HEIGHT = Number(arg('height', 860))
const STATES = arg('states', 'colour,live,off').split(',').map((s) => s.trim()).filter(Boolean)
const SUFFIX = arg('suffix', '')

// The three states worth seeing: a colour theme (what the app looks like with no wallpaper), a live
// wallpaper (cards over a moving scene) and the page with the feature switched off.
const PRESETS = {
  colour: { theme: 'cappuccino', enabled: true, wallpaper: true, reveal: true },
  live: { theme: 'moonlit', enabled: true, wallpaper: true, reveal: true },
  // (live wallpaper switched off: the stage has to show a still frame, not a blank box)
  still: { theme: 'cappuccino', enabled: true, wallpaper: false, reveal: true },
  off: { theme: 'moonlit', enabled: false, wallpaper: true, reveal: true },
  search: { theme: 'honu-lagoon', enabled: true, wallpaper: true, reveal: true },
}

const bundle = readFileSync(join(ROOT, 'lib', 'client.js'), 'utf8')
  .replace('return { apply, inject }', 'return { apply, inject, THEMES }')
  .replace('return module.exports', 'module.exports.api = api\n    return module.exports')

// The stand-in React: createElement, one render of a function component, refs and mount effects.
// Every hook is a fresh value -- a still never re-renders, so nothing here has to persist.
const PRELUDE = `
const REACT = (() => {
  let effects = []
  const flatten = (kids) => kids.flat(Infinity).filter((kid) => kid !== null && kid !== undefined && kid !== false && kid !== true)
  const createElement = (type, props, ...kids) => ({ type, props: props ?? {}, children: flatten(kids) })
  const React = {
    createElement,
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useReducer: (reducer, init) => [init, () => {}],
    useRef: (init) => ({ current: init }),
    useEffect: (fn) => { effects.push(fn) },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    Fragment: 'fragment',
  }
  const styles = (el, style) => {
    for (const [key, value] of Object.entries(style ?? {})) {
      if (value === null || value === undefined) continue
      if (key.startsWith('--')) el.style.setProperty(key, String(value))
      else el.style[key] = String(value)
    }
  }
  const mount = (vnode) => {
    if (vnode === null || vnode === undefined || vnode === false || vnode === true) return document.createTextNode('')
    if (typeof vnode === 'string' || typeof vnode === 'number') return document.createTextNode(String(vnode))
    if (Array.isArray(vnode)) { const box = document.createDocumentFragment(); for (const kid of vnode) box.append(mount(kid)); return box }
    if (typeof vnode.type === 'function') return mount(vnode.type({ ...vnode.props, children: vnode.children }))
    const el = document.createElement(vnode.type === 'fragment' ? 'div' : vnode.type)
    for (const [key, value] of Object.entries(vnode.props)) {
      if (key === 'children' || key === 'key' || value === null || value === undefined || value === false) continue
      if (key === 'style') { styles(el, value); continue }
      if (key === 'className') { el.className = value; continue }
      if (key === 'ref') { if (value && typeof value === 'object') value.current = el; continue }
      if (key.startsWith('on') && typeof value === 'function') { el.addEventListener(key.slice(2).toLowerCase(), value); continue }
      el.setAttribute(key, value === true ? '' : String(value))
    }
    for (const kid of vnode.children) el.append(mount(kid))
    return el
  }
  const runEffects = () => {
    const queued = effects
    effects = []
    for (const fn of queued) { try { fn() } catch (error) { console.warn('effect failed', error) } }
  }
  return { React, mount, runEffects }
})()
`

// One page: the app's settings pane, the real bundle, the real page.
const page = (state) => {
  const preset = PRESETS[state] ?? PRESETS.colour
  const patched = bundle.replace('let settings = load()', `let settings = normalize(${JSON.stringify(preset)})`)

  return `<!doctype html>
<meta charset="utf-8">
<title>chat themes settings: ${state}</title>
<style>
  /* The app's own base, only for what a theme does not spell: paintStyle writes the whole palette. */
  :root {
    --dsw-alias-bg-base: #16161a; --dsw-alias-bg-layer-1: #1f1f24; --dsw-alias-bg-layer-2: #26262c;
    --dsw-alias-bg-layer-3: #2e2e35; --dsw-alias-label-primary: #eaeaf0; --dsw-alias-label-secondary: #b4b4c0;
    --dsw-alias-label-tertiary: #8b8b99; --dsw-alias-brand-primary: #6c7ff2; --dsw-alias-border-l2: #34343c;
    --dsw-alias-border-l3: #43434f; --dsw-alias-interactive-bg-hover: rgba(255, 255, 255, .07);
    --dsw-alias-label-on-color: #fff;
  }
  html, body { margin: 0; height: 100%; background: #0d0d10; }
  body { font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
  /* The settings pane: what the shell hands a settings.section, and it scrolls. The shell's pane is
     opaque (a wallpaper canvas shows through a see-through one and sprinkles ASCII between the cards),
     so this stand-in is opaque too, and the page's own sheet is only there for a shell that is not. */
  #pane { width: ${WIDTH}px; height: ${HEIGHT}px; overflow-y: auto; overflow-x: hidden;
    background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-base));
    color: var(--dsw-alias-label-primary); }
</style>
<div id="pane"></div>
<script>window.__ModuleLoader__ = { load: (entry) => { window.__plugin = entry.factory(fakeRequire) } }</script>
<script>${PRELUDE}</script>
<script>
  const REACT_RUNTIME = REACT.React
  const defineStore = (def) => ({ ...def })
  function fakeRequire(id) {
    if (id === 'react') return REACT_RUNTIME
    if (id === '@deepseek-ai/dsh-client-store') return { defineStore }
    throw new Error('unexpected require: ' + id)
  }
</script>
<script>${patched}</script>
<script>
  const captured = []
  const dictionary = {}
  let key = null
  const ctx = {
    effect: (fn) => { try { return fn() } catch (error) { console.warn('effect failed', error) } },
    get: () => undefined,
    locale: {
      // (the plugin registers { en, zh } -- one dictionary per language, so take the English one)
      register: (ns, dict) => {
        const first = dict?.en ?? dict?.[Object.keys(dict ?? {})[0]] ?? {}
        Object.assign(dictionary, first)
        return () => {}
      },
      bind: () => (name) => dictionary[name] ?? name,
    },
    theme: { overrideTokens: () => () => {} },
    slots: {
      inject: (name, fn) => { key = name; fn(); key = null },
      register: (def, component) => { captured.push({ name: key ?? def.name, def, component }); return () => {} },
    },
  }

  window.__plugin.apply(ctx)

  const page = captured.find((row) => row.name === 'settings.section')
  if (!page) throw new Error('the settings page was not registered')

  // The page reads its settings through the slot store; a still only needs one snapshot.
  const store = { state: { settings: null } }
  const props = { sync: (next) => { store.state = { settings: { ...next } } } }
  const injected = page.def.inject(props)
  const useStore = (selector) => selector(store.state)
  const t = (name) => dictionary[name] ?? name

  const tree = page.component({ t, useStore, ...injected })
  const host = document.getElementById('pane')
  host.append(REACT.mount(tree))
  REACT.runEffects()
  // (thumbnails draw on mount; one more pass after a beat makes sure the stage has its first frame)
  setTimeout(() => REACT.runEffects(), 120)
  document.title = 'panel ${state} h' + Math.ceil(host.getBoundingClientRect().height)
</script>
`
}

mkdirSync(OUT, { recursive: true })

const browsers = [
  process.env.CHROME_PATH,
  join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1254', 'chrome-win64', 'chrome.exe'),
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean)
const browser = browsers.find((p) => existsSync(p))

for (const state of STATES) {
  const html = join(OUT, `panel-${state}${SUFFIX}.html`)

  writeFileSync(html, page(state), 'utf8')
  if (process.argv.includes('--no-shot')) {
    console.log(`wrote ${html}`)
    continue
  }
  if (!browser) {
    console.log(`no Chrome or Edge found: open ${html} by hand`)
    continue
  }
  const png = join(OUT, `panel-${state}${SUFFIX}.png`)
  const url = `file:///${html.replace(/\\/g, '/')}`

  execFileSync(browser, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
    '--force-device-scale-factor=1', `--window-size=${WIDTH},${HEIGHT}`,
    '--virtual-time-budget=5000', `--screenshot=${png}`, url,
  ], { stdio: 'pipe' })
  console.log(`wrote ${png} (${WIDTH}x${HEIGHT}, ${state})`)
}

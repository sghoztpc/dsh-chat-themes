// dsh-chat-themes, browser side. Bundled into lib/client.js by tools/build.mjs.
//
// A port of Aohkne/ai-chat-themes (MIT) to DeepSeek Harness. The engine, the scene kit and the
// seventeen themes are the repo's own files, kept as they are under src/upstream/; this file is
// the harness glue that used to be the extension's popup and its chrome.storage bridge:
//   - colours go through the official theme token API (ctx.theme.overrideTokens)
//   - the wallpaper is a fixed canvas behind the app, painted by src/upstream/engine.js
//   - a scrim between the wallpaper and the app keeps the chat readable
//   - the picker is a real sidebar row ("Chat themes", between Automation tasks and More) with a
//     main panel, and the same page under Settings
// Everything is saved in this browser.

export const inject = ['slots', 'locale', 'theme']

const SOURCE = 'dsh-chat-themes'
const STORAGE_KEY = 'dsh-chat-themes:v1'
const NS = 'dsh.chat-themes'
const STYLE_ID = 'desktop-theme'
const SCRIM_ID = 'dsh-chat-themes-scrim'
const PANEL_ID = 'dsh-chat-themes'
const CELL_CHOICES = [14, 18, 22] // the three sizes the reference offers

// The reference's own look settings (upstream engine.js: const LOOK = { motion: 'grid', speed: 4, cell: 14, veil: .4 }),
// plus the scrim: a translucent layer between the wallpaper and the app. Upstream does this with
// half-transparent site surfaces; a scrim does the same job for any scene. It starts at 0 — the
// reference shows the wallpaper at full strength — and is there for when text is hard to read.
const LOOK = { theme: 'moonlit', enabled: true, wallpaper: true, cell: 14, motion: 'grid', speed: 4, veil: .4, scrim: 0 }

const en = {
  nav: 'Chat themes',
  title: 'Chat themes',
  description: '17 themes from Aohkne/ai-chat-themes: 12 live ASCII wallpapers and 5 colour themes. Saved in this browser.',
  enabled: 'Use chat themes',
  wallpaper: 'Live wallpaper',
  wallpaperHint: 'The scene keeps moving behind the app. One still frame when your system asks for reduced motion.',
  wallpapers: 'Wallpapers',
  colours: 'Colour themes',
  cell: 'Cell size',
  motion: 'Motion',
  smooth: 'Smooth',
  grid: 'Cell by cell',
  speed: 'Speed',
  veil: 'Panel behind the prompt box',
  scrim: 'Readability layer',
  scrimHint: 'A see-through layer between the chat and the wallpaper. Raise it if text is hard to read.',
}

const load = () => {
  try {
    return normalize(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return normalize(null)
  }
}

const save = (settings) => {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // private window or blocked storage: the theme still works for this visit
  }
}

function normalize(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const number = (value, fallback, low, high) => {
    const n = Number(value)

    return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : fallback
  }

  return {
    theme: THEMES.some((t) => t.id === s.theme) ? s.theme : LOOK.theme,
    enabled: s.enabled !== false,
    wallpaper: s.wallpaper !== false,
    cell: CELL_CHOICES.includes(Number(s.cell)) ? Number(s.cell) : LOOK.cell,
    motion: s.motion === 'smooth' ? 'smooth' : 'grid',
    speed: number(s.speed, LOOK.speed, .1, 16),
    veil: number(s.veil, LOOK.veil, 0, 1),
    scrim: number(s.scrim, LOOK.scrim, 0, .85),
  }
}

/** One still frame of a wallpaper, into any canvas: the picker previews use it. */
function stillFrame(canvas, theme, { cell = 9, time = 2.4 } = {}) {
  const ctx = canvas?.getContext?.('2d')
  const scene = theme?.wallpaper ? SCENES[theme.wallpaper] : undefined

  if (!ctx || !scene) return
  const was = CELL

  CELL = cell
  ctx.font = `bold ${Math.round(cell * 13 / 22)}px ui-monospace, Menlo, Consolas, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  try {
    // draw() is synchronous, so borrowing the global CELL cannot be caught half way by the loop.
    draw({
      ctx, scene, time, last: 0, measured: performance.now(), col: undefined, grid: true, veil: 0,
      bg: theme.bg, width: canvas.width, height: canvas.height, speed: 1,
    })
  } finally {
    CELL = was
  }
}

export function apply(ctx) {
  const { defineStore } = require('@deepseek-ai/dsh-client-store')
  const React = require('react')
  const h = React.createElement
  const doc = globalThis.document

  let settings = load()
  let releaseTokens = () => {}
  let surfacesTimer
  const boundActions = new Set()

  const themeOf = () => (settings.enabled ? THEMES.find((t) => t.id === settings.theme) : undefined)

  /** Upstream's `paint()`: the wallpaper first, then the surfaces, then the colours and the CSS. */
  const paint = () => {
    const t = themeOf()
    const walling = Boolean(t?.wallpaper) && settings.wallpaper

    if (walling) {
      // (honu-lagoon asks for 18px cells at most: its creatures are drawn at the reference's scale)
      const size = Math.min(settings.cell, SCENES[t.wallpaper]?.size ?? 22)

      if (size !== CELL) {
        CELL = size
        wall?.size()
      }
      startWall(t.wallpaper)
      if (wall) {
        wall.grid = settings.motion === 'grid'
        wall.veil = settings.veil
        wall.bg = t.bg
        wall.speed = settings.speed
        draw(wall)
      }
    } else {
      stopWall()
      clearAttributes()
    }

    paintScrim(walling ? t : undefined)
    paintStyle(t)
    // (the theme's colours always apply; `walling` only decides whether the big surfaces see through)
    paintTokens(t, walling)

    if (walling) surfaces()
    if (surfacesTimer && !walling) {
      globalThis.clearInterval?.(surfacesTimer)
      surfacesTimer = undefined
    } else if (!surfacesTimer && walling) {
      surfacesTimer = globalThis.setInterval?.(surfaces, 1000)
    }
  }

  /**
   * The layer between the chat and the wallpaper. It is a sibling of the wallpaper canvas with the
   * same z-index, appended after it, so it sits over the scene and under every piece of app chrome.
   */
  function paintScrim(t) {
    if (!doc?.documentElement) return
    let el = doc.getElementById(SCRIM_ID)

    if (!t || !ok(t.bg) || settings.scrim <= 0) {
      el?.remove()

      return
    }
    if (!el) {
      el = doc.createElement('div')
      el.id = SCRIM_ID
      el.setAttribute('aria-hidden', 'true')
    }
    el.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;'
      + `background:${rgba(t.bg, settings.scrim)}`
    // (appended last every time: the wallpaper canvas is re-appended when it restarts)
    doc.documentElement.append(el)
  }

  /** The theme's own CSS variables and its page CSS, in one style element (upstream's #desktop-theme). */
  function paintStyle(t) {
    let el = doc?.getElementById(STYLE_ID)

    if (!t) {
      el?.remove()

      return
    }
    const vars = Object.entries(t.vars ?? {})
      .filter(([k, v]) => /^[a-z][a-z0-9-]{0,80}$/.test(k) && typeof v === 'string' && !/[;{}<>]/.test(v))
      .map(([k, v]) => `--${k}:${v}`)
      .join(';')
    const text = `:root{${vars}}\n${pageCss(t)}`

    if (!el) {
      el = doc.createElement('style')
      el.id = STYLE_ID
      doc.head?.append(el)
    }
    if (el.textContent !== text) el.textContent = text
  }

  /** The palette through the harness's own theme API, so light/dark both follow the theme. */
  function paintTokens(t, walling) {
    releaseTokens()
    releaseTokens = () => {}
    // ("Default" has no colours of its own: it hands the harness's own tokens back)
    if (!t || !ok(t.bg) || !ok(t.text) || !ok(t.accent)) return
    releaseTokens = ctx.theme.overrideTokens(SOURCE, buildTokens(t, { wallpaper: walling }))
  }

  function clearAttributes() {
    for (const el of doc?.querySelectorAll('[data-wt-clear], [data-wt-glass]') ?? []) {
      el.removeAttribute('data-wt-clear')
      el.removeAttribute('data-wt-glass')
    }
  }

  function teardown() {
    stopWall()
    clearAttributes()
    doc?.getElementById(STYLE_ID)?.remove()
    doc?.getElementById(SCRIM_ID)?.remove()
    releaseTokens()
    releaseTokens = () => {}
    globalThis.clearInterval?.(surfacesTimer)
    surfacesTimer = undefined
  }

  // ---- state: one store per slot registration (each handle makes its own instance) ----------------
  const update = (patch) => {
    settings = normalize({ ...settings, ...patch })
    save(settings)
    for (const actions of boundActions) actions.sync(settings)
    paint()
  }

  const bind = () => ({
    setTheme: (theme) => update({ theme }),
    setEnabled: (enabled) => update({ enabled }),
    setWallpaper: (wallpaper) => update({ wallpaper }),
    setCell: (cell) => update({ cell }),
    setMotion: (motion) => update({ motion }),
    setSpeed: (speed) => update({ speed }),
    setVeil: (veil) => update({ veil }),
    setScrim: (scrim) => update({ scrim }),
  })

  // ---- the page: a picker, in the main panel and under Settings -----------------------------------
  function ChatThemesPage({ t, useStore, ...api }) {
    const current = useStore((state) => state.settings)
    const row = { display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0', flexWrap: 'wrap' }
    const chip = (active) => ({
      padding: '4px 10px',
      borderRadius: 6,
      cursor: 'pointer',
      color: 'inherit',
      font: 'inherit',
      background: 'var(--dsw-alias-bg-layer-2)',
      border: `1px solid ${active ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'}`,
    })
    const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 }
    const head = { margin: '16px 0 6px', fontSize: 13, fontWeight: 600 }
    const slider = (label, value, { min, max, step, disabled, onChange, format = (v) => v }) => h('label', { style: row },
      label,
      h('input', { type: 'range', min, max, step, value, disabled, onChange: (e) => onChange(Number(e.target.value)) }),
      h('span', { style: { minWidth: 44 } }, format(value)))
    const preview = (theme) => h('canvas', {
      width: 160,
      height: 90,
      style: { display: 'block', width: '100%', height: 'auto', aspectRatio: '16 / 9', background: theme.vars?.['wall-sky'] ?? theme.bg },
      ref: (el) => { if (el) stillFrame(el, theme) },
    })
    const tile = (theme) => h('button', {
      key: theme.id,
      type: 'button',
      title: theme.tagline ?? '',
      'aria-pressed': current.theme === theme.id,
      onClick: () => api.setTheme(theme.id),
      style: {
        display: 'flex',
        flexDirection: 'column',
        padding: 0,
        overflow: 'hidden',
        borderRadius: 8,
        cursor: 'pointer',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: `1px solid ${current.theme === theme.id ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'}`,
      },
    }, theme.wallpaper
      ? preview(theme)
      : h('div', { style: { aspectRatio: '16 / 9', background: `linear-gradient(135deg, ${theme.bg ?? '#1b1b1b'}, ${theme.accent ?? '#888'} 55%, ${theme.text ?? '#eee'})` } }),
    h('span', { style: { padding: '5px 7px', fontSize: 11, lineHeight: 1.25 } }, theme.name))

    return h('div', {
      'data-chat-themes-settings': true,
      style: { display: 'flex', flexDirection: 'column', gap: 2, padding: '18px 22px 28px', overflow: 'auto', height: '100%', color: 'var(--dsw-alias-label-primary)' },
    },
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
      h('h2', { style: { margin: 0, fontSize: 18 } }, t('title')),
      h('span', { style: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 12 } }, t('description'))),
    h('label', { style: row }, h('input', { type: 'checkbox', checked: current.enabled, onChange: (e) => api.setEnabled(e.target.checked) }), t('enabled')),
    h('label', { style: row },
      h('input', { type: 'checkbox', checked: current.wallpaper, disabled: !current.enabled, onChange: (e) => api.setWallpaper(e.target.checked) }),
      t('wallpaper'),
      h('span', { style: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 12 } }, t('wallpaperHint'))),
    h('div', { style: row }, t('cell'), ...CELL_CHOICES.map((size) =>
      h('button', { key: size, type: 'button', onClick: () => api.setCell(size), style: chip(current.cell === size), 'aria-pressed': current.cell === size }, `${size}px`))),
    h('div', { style: row }, t('motion'), ...[['smooth', 'smooth'], ['grid', 'grid']].map(([value, label]) =>
      h('button', { key: value, type: 'button', onClick: () => api.setMotion(value), style: chip(current.motion === value), 'aria-pressed': current.motion === value }, t(label)))),
    slider(t('speed'), current.speed, { min: 0.5, max: 12, step: 0.5, disabled: !current.enabled || !current.wallpaper, onChange: api.setSpeed, format: (v) => `${v}×` }),
    slider(t('veil'), current.veil, { min: 0, max: 1, step: 0.05, disabled: !current.enabled || !current.wallpaper, onChange: api.setVeil, format: (v) => `${Math.round(v * 100)}%` }),
    slider(t('scrim'), current.scrim, { min: 0, max: 0.85, step: 0.05, disabled: !current.enabled || !current.wallpaper, onChange: api.setScrim, format: (v) => `${Math.round(v * 100)}%` }),
    h('p', { style: { margin: '0 0 4px', color: 'var(--dsw-alias-label-tertiary)', fontSize: 11 } }, t('scrimHint')),
    h('h3', { style: head }, `${t('wallpapers')} · ${THEMES.filter((x) => x.wallpaper).length}`),
    h('div', { style: grid }, ...THEMES.filter((x) => x.wallpaper).map(tile)),
    h('h3', { style: head }, `${t('colours')} · ${THEMES.filter((x) => !x.wallpaper).length}`),
    h('div', { style: grid }, ...THEMES.filter((x) => !x.wallpaper).map(tile)))
  }

  /** The sidebar row's glyph: the shell draws the row, the label and the active state. */
  function ChatThemesIcon({ size }) {
    return h('span', { 'aria-hidden': true, style: { fontSize: size ?? 17, lineHeight: 1, display: 'inline-flex' } }, '▦')
  }

  // One store per registration: the slot runtime creates its own instance from each handle.
  const slotEntry = (name, extra) => ({
    name,
    ...extra,
    label: () => ctx.locale.bind(NS)('nav'),
    locale: NS,
    store: defineStore({
      init: () => ({ settings: { ...settings } }),
      actions: { sync: (draft, next) => { draft.settings = { ...next } } },
    }),
    inject: (actions) => {
      boundActions.add(actions)
      actions.sync(settings)

      return bind()
    },
  })

  ctx.effect(() => ctx.locale.register(NS, { en, zh: en }), 'dsh-chat-themes: dictionary')

  ctx.effect(() => {
    paint()
    const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
    const onMotion = () => paint()

    media?.addEventListener?.('change', onMotion)

    return () => {
      media?.removeEventListener?.('change', onMotion)
      teardown()
    }
  }, 'dsh-chat-themes: theme and wallpaper')

  // The sidebar row: order 10 is "Automation tasks" (client-ui-schedule) and the shell's own "More"
  // row is rendered after the list, so 20 lands between them.
  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(slotEntry('sidebar.panellist', { id: PANEL_ID, order: 20 }), ChatThemesIcon))

  ctx.slots.inject('main', () =>
    ctx.slots.register(slotEntry('main', { key: PANEL_ID }), ChatThemesPage))

  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(slotEntry('settings.section', { id: PANEL_ID, order: 7 }), ChatThemesPage))

  // Typing /theme in the composer and pressing Enter opens the picker panel, the way the reference
  // does it from the composer. The shell's own slash-command popup is used, so there is nothing to
  // paint here; if this build has no commandUi service the plugin keeps working without it.
  ctx.effect(() => {
    const commandUi = (() => { try { return ctx.get('commandUi') } catch { return undefined } })()
    const layout = (() => { try { return ctx.get('layout') } catch { return undefined } })()

    if (typeof commandUi?.register !== 'function' || typeof layout?.selectPanel !== 'function') return () => {}
    const dispose = commandUi.register({
      name: 'theme',
      label: () => 'Chat themes',
      description: () => 'Pick a live wallpaper or a colour theme',
      available: () => true,
      ui: { kind: 'action', run: () => layout.selectPanel(PANEL_ID) },
    })

    return () => { if (typeof dispose === 'function') dispose() }
  }, 'dsh-chat-themes: /theme command')
}

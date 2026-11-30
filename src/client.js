// dsh-chat-themes, browser side. Bundled into lib/client.js by tools/build.mjs.
//
// A port of Aohkne/ai-chat-themes (MIT) to DeepSeek Harness. The engine, the scene kit and the
// seventeen themes are the repo's own files, kept as they are under src/upstream/; this file is
// the harness glue that used to be the extension's popup and its chrome.storage bridge:
//   - colours go through the official theme token API (ctx.theme.overrideTokens)
//   - the wallpaper is a fixed canvas behind the app, painted by src/upstream/engine.js
//   - Settings -> Chat themes has the picker with one still frame per wallpaper, saved in this browser
//   - the sidebar's ▦ button opens the same picker as a panel, the way the popup does in the repo

export const inject = ['slots', 'locale', 'theme']

const SOURCE = 'dsh-chat-themes'
const STORAGE_KEY = 'dsh-chat-themes:v1'
const NS = 'dsh.chat-themes'
const STYLE_ID = 'desktop-theme'
const CELL_CHOICES = [14, 18, 22] // the three sizes the reference offers
const PANEL_ID = 'dsh-chat-themes-picker'
const PICK_ATTR = 'data-chat-theme-pick'

// The reference's own look settings (upstream engine.js: const LOOK = { motion: 'grid', speed: 4, cell: 14, veil: .4 })
const LOOK = { theme: 'moonlit', enabled: true, wallpaper: true, cell: 14, motion: 'grid', speed: 4, veil: .4 }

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
  pickHint: 'Pick a theme with the ▦ Chat themes button beside Settings.',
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
  const speed = Number(s.speed)
  const veil = Number(s.veil)

  return {
    theme: THEMES.some((t) => t.id === s.theme) ? s.theme : LOOK.theme,
    enabled: s.enabled !== false,
    wallpaper: s.wallpaper !== false,
    cell: CELL_CHOICES.includes(Number(s.cell)) ? Number(s.cell) : LOOK.cell,
    motion: s.motion === 'smooth' ? 'smooth' : 'grid',
    speed: Number.isFinite(speed) ? Math.max(.1, Math.min(16, speed)) : LOOK.speed,
    veil: Number.isFinite(veil) ? Math.max(0, Math.min(1, veil)) : LOOK.veil,
  }
}

/** One still frame of a wallpaper, into any canvas: the settings previews use it. */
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
  let actions
  let surfacesTimer
  let pickerOpen = false
  const pickerListeners = new Set()

  const notifyPicker = () => {
    for (const fn of pickerListeners) fn(pickerOpen)
  }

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
    releaseTokens()
    releaseTokens = () => {}
    globalThis.clearInterval?.(surfacesTimer)
    surfacesTimer = undefined
    removePicker()
  }

  // ---- the picker: one tile per theme, a still frame and its name -----------------------------------
  function tileElement(theme, active, pick) {
    const button = doc.createElement('button')

    button.type = 'button'
    button.title = theme.tagline ?? ''
    button.setAttribute(PICK_ATTR, theme.id)
    button.setAttribute('aria-pressed', String(theme.id === settings.theme))
    button.style.cssText = 'display:flex;flex-direction:column;gap:0;padding:0;overflow:hidden;border-radius:6px;cursor:pointer;'
      + `background:var(--dsw-alias-bg-layer-2);border:1px solid ${theme.id === settings.theme ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'};`
      + 'color:inherit;font:inherit;text-align:left'

    if (theme.wallpaper) {
      const canvas = doc.createElement('canvas')

      canvas.width = 160
      canvas.height = 90
      canvas.style.cssText = 'display:block;width:100%;height:auto;aspect-ratio:16/9'
      canvas.style.background = theme.vars?.['wall-sky'] ?? theme.bg
      stillFrame(canvas, theme)
      button.append(canvas)
    } else {
      const swatch = doc.createElement('div')

      swatch.style.cssText = `aspect-ratio:16/9;background:linear-gradient(135deg, ${theme.bg ?? '#1b1b1b'}, ${theme.accent ?? '#888'} 55%, ${theme.text ?? '#eee'})`
      button.append(swatch)
    }
    const label = doc.createElement('span')

    label.textContent = theme.name
    label.style.cssText = 'padding:4px 6px;font-size:11px;line-height:1.2'
    button.append(label)
    button.addEventListener('click', () => pick(theme.id))

    return button
  }

  function renderPicker() {
    let panel = doc?.getElementById(PANEL_ID)

    if (!settings.enabled) {
      removePicker()

      return
    }
    if (!panel) {
      panel = doc.createElement('div')
      panel.id = PANEL_ID
      panel.style.cssText = 'position:fixed;top:8px;right:8px;bottom:8px;width:320px;z-index:40;display:flex;flex-direction:column;gap:8px;'
        + 'padding:10px;overflow:auto;border-radius:10px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);'
        + 'color:var(--dsw-alias-label-primary);font:12px system-ui, Segoe UI, sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35)'
      const title = doc.createElement('div')

      title.textContent = 'Chat themes'
      title.style.cssText = 'font-weight:600;font-size:13px'
      const grid = doc.createElement('div')

      grid.setAttribute('data-chat-theme-grid', '')
      grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px'
      for (const theme of THEMES) if (theme.wallpaper) grid.append(tileElement(theme, theme.id === settings.theme, pick))
      panel.append(title, grid)
      doc.body.append(panel)
    }

    for (const el of panel.querySelectorAll(`[${PICK_ATTR}]`)) {
      const on = el.getAttribute(PICK_ATTR) === settings.theme

      el.style.borderColor = on ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'
      el.setAttribute('aria-pressed', String(on))
    }
  }

  function removePicker() {
    doc?.getElementById(PANEL_ID)?.remove()
    if (pickerOpen) {
      pickerOpen = false
      notifyPicker()
    }
  }

  const pick = (id) => update({ theme: id })

  function setPicker(open) {
    if (!open) {
      removePicker()

      return
    }
    if (!settings.enabled || pickerOpen) return
    pickerOpen = true
    renderPicker()
    notifyPicker()
  }

  // ---- state --------------------------------------------------------------------------------------
  const store = defineStore({
    init: () => ({ settings: { ...settings } }),
    actions: { sync: (draft, next) => { draft.settings = { ...next } } },
  })

  const update = (patch) => {
    settings = normalize({ ...settings, ...patch })
    save(settings)
    actions?.sync(settings)
    paint()
    if (pickerOpen) renderPicker()
  }

  // ---- the Settings page --------------------------------------------------------------------------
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
    const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }
    const head = { margin: '14px 0 6px', fontSize: 13, fontWeight: 600 }
    const canvas = (theme) => h('canvas', {
      width: 160,
      height: 90,
      style: {
        display: 'block',
        width: '100%',
        height: 'auto',
        aspectRatio: '16 / 9',
        background: theme.vars?.['wall-sky'] ?? theme.bg,
      },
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
        borderRadius: 6,
        cursor: 'pointer',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: `1px solid ${current.theme === theme.id ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'}`,
      },
    }, theme.wallpaper
      ? canvas(theme)
      : h('div', { style: { aspectRatio: '16 / 9', background: `linear-gradient(135deg, ${theme.bg ?? '#1b1b1b'}, ${theme.accent ?? '#888'} 55%, ${theme.text ?? '#eee'})` } }),
    h('span', { style: { padding: '4px 6px', fontSize: 11, lineHeight: 1.2 } }, theme.name))

    return h('div', { 'data-chat-themes-settings': true, style: { display: 'flex', flexDirection: 'column', color: 'var(--dsw-alias-label-primary)' } },
      h('h2', { style: { margin: 0, fontSize: 18 } }, t('title')),
      h('p', { style: { margin: '4px 0 0', color: 'var(--dsw-alias-label-secondary)' } }, t('description')),
      h('label', { style: row }, h('input', { type: 'checkbox', checked: current.enabled, onChange: (e) => api.setEnabled(e.target.checked) }), t('enabled')),
      h('p', { style: { margin: 0, color: 'var(--dsw-alias-label-tertiary)', fontSize: 12 } }, t('pickHint')),
      h('label', { style: row },
        h('input', { type: 'checkbox', checked: current.wallpaper, disabled: !current.enabled, onChange: (e) => api.setWallpaper(e.target.checked) }),
        t('wallpaper'),
        h('span', { style: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 12 } }, t('wallpaperHint'))),
      h('div', { style: row }, t('cell'), ...CELL_CHOICES.map((size) =>
        h('button', { key: size, type: 'button', onClick: () => api.setCell(size), style: chip(current.cell === size), 'aria-pressed': current.cell === size }, `${size}px`))),
      h('div', { style: row }, t('motion'), ...[['smooth', 'smooth'], ['grid', 'grid']].map(([value, label]) =>
        h('button', { key: value, type: 'button', onClick: () => api.setMotion(value), style: chip(current.motion === value), 'aria-pressed': current.motion === value }, t(label)))),
      h('label', { style: row }, t('speed'),
        h('input', { type: 'range', min: 0.5, max: 12, step: 0.5, value: current.speed, disabled: !current.enabled || !current.wallpaper, onChange: (e) => api.setSpeed(Number(e.target.value)) }),
        h('span', null, `${current.speed}×`)),
      h('label', { style: row }, t('veil'),
        h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: current.veil, disabled: !current.enabled || !current.wallpaper, onChange: (e) => api.setVeil(Number(e.target.value)) }),
        h('span', null, `${Math.round(current.veil * 100)}%`)),
      h('h3', { style: head }, `${t('wallpapers')} · ${THEMES.filter((x) => x.wallpaper).length}`),
      h('div', { style: grid }, ...THEMES.filter((x) => x.wallpaper).map(tile)),
      h('h3', { style: head }, `${t('colours')} · ${THEMES.filter((x) => !x.wallpaper).length}`),
      h('div', { style: grid }, ...THEMES.filter((x) => !x.wallpaper).map(tile)),
    )
  }

  function PickerButton() {
    const label = ctx.locale.bind(NS)('nav')
    const [open, setOpen] = React.useState(pickerOpen)

    React.useEffect(() => {
      pickerListeners.add(setOpen)

      return () => pickerListeners.delete(setOpen)
    }, [])

    return h('button', {
      type: 'button',
      title: label,
      'aria-label': label,
      'aria-pressed': open,
      disabled: !settings.enabled,
      onClick: () => setPicker(!pickerOpen),
      style: { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', cursor: 'pointer', color: 'inherit', background: 'transparent', border: 0, font: 'inherit', borderRadius: 6 },
    }, h('span', { 'aria-hidden': true }, '▦'), h('span', null, label))
  }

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

  ctx.slots.inject('sidebar.footer.action', () =>
    ctx.slots.register({ name: 'sidebar.footer.action', id: 'dsh-chat-themes-picker', order: 21, label: () => ctx.locale.bind(NS)('nav') }, PickerButton))

  ctx.slots.inject('settings.section', () =>
    ctx.slots.register({
      name: 'settings.section',
      id: 'dsh-chat-themes',
      order: 7,
      label: () => ctx.locale.bind(NS)('nav'),
      store,
      locale: NS,
      inject: (bound) => {
        actions = bound
        actions.sync(settings)

        return {
          setTheme: (theme) => update({ theme }),
          setEnabled: (enabled) => update({ enabled }),
          setWallpaper: (wallpaper) => update({ wallpaper }),
          setCell: (cell) => update({ cell }),
          setMotion: (motion) => update({ motion }),
          setSpeed: (speed) => update({ speed }),
          setVeil: (veil) => update({ veil }),
        }
      },
    }, ChatThemesPage))
}

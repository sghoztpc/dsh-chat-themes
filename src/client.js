// dsh-chat-themes, browser side. Bundled into lib/client.js by tools/build.mjs.
//
// A port of Aohkne/ai-chat-themes (MIT) to DeepSeek Harness. The engine, the scene kit and the
// seventeen themes are the repo's own files, kept as they are under src/upstream/; this file is
// the harness glue that used to be the extension's popup and its chrome.storage bridge:
//   - colours go through the official theme token API (ctx.theme.overrideTokens)
//   - the wallpaper is a fixed canvas behind the app, painted by src/upstream/engine.js
//   - a scrim between the wallpaper and the app keeps the chat readable
//   - the picker is the /theme palette inside the prompt box, the chip beside send opens it, and
//     Settings holds the fine controls
//   - a theme change grows the new wallpaper out of the tile that was clicked (the reference's circle)
// Everything is saved in this browser.

export const inject = ['slots', 'locale', 'theme']

const SOURCE = 'dsh-chat-themes'
// Shown in the palette's header line with the last paint result, so it is possible to tell which build
// the running window actually loaded (a client bundle can outlive a refresh).
const BUILD = 'v21'
const STORAGE_KEY = 'dsh-chat-themes:v1'
const NS = 'dsh.chat-themes'
const STYLE_ID = 'desktop-theme'
const SCRIM_ID = 'dsh-chat-themes-scrim'
const WALL_ID = 'desktop-theme-wallpaper' // (the canvas src/upstream/engine.js owns)
const REVEAL_MS = 800 // (the reference is quicker, but at 460 ms the circle reads as a cut: this is the knob)
const PANEL_ID = 'dsh-chat-themes'
const CELL_CHOICES = [12, 14, 18, 22] // 12 is what the reference uses on a 1024px window; 22 the repo's largest
const PICKER = /^\/theme\b\s*/i // the composer text that opens the palette
const PICKER_THEMES = THEMES.filter((theme) => theme.wallpaper) // one thumbnail per wallpaper

// What a theme answers to besides its own name, so a settings search can be short: "koi", "coffee",
// "crt", "mocha", "boats". (canto's themes.json keeps these in the theme record itself; here they are a
// small map so the theme records stay byte-identical to upstream's shape.)
const ALIASES = {
  moonlit: ['moon', 'night'],
  clawd: ['spark', 'ember', 'claude'],
  'cloud-drift': ['clouds', 'sky', 'day'],
  'honu-lagoon': ['turtle', 'lagoon', 'honu'],
  'koi-pond': ['koi', 'fish', 'pond'],
  jellyfish: ['jelly', 'deep', 'ocean'],
  'lantern-night': ['lantern', 'lanterns', 'river'],
  fireflies: ['meadow', 'grass', 'firefly'],
  'neon-rain': ['neon', 'rain', 'city'],
  'sakura-dusk': ['sakura', 'petals', 'cherry'],
  'snow-cabin': ['snow', 'cabin', 'winter'],
  'star-voyage': ['star', 'rocket', 'space'],
  'ha-long': ['halong', 'bay', 'junk'],
  aurora: ['northern lights', 'nordic'],
  'valve-radio': ['radio', 'valve'],
  'paper-boats': ['boats', 'harbour', 'paper'],
  'amber-crt': ['crt', 'amber', 'phosphor', 'retro'],
  'tokyo-rain': ['tokyo', 'rainy', 'neon'],
  cappuccino: ['coffee', 'cup', 'cafe'],
  'e-ink-study': ['eink', 'paper', 'study', 'ink'],
  'catppuccin-mocha': ['mocha', 'catppuccin', 'violet'],
  'rose-pine-sakura': ['rose', 'pine', 'petals'],
}

/** Does this theme answer to the query? (empty query: everything does) */
const themeMatches = (theme, query) => {
  const words = String(query ?? '').toLowerCase().trim().split(/\s+/).filter(Boolean)

  if (!words.length) return true
  const haystack = [theme.id, theme.name, theme.tagline, ...(ALIASES[theme.id] ?? [])].join(' ').toLowerCase()

  return words.every((word) => haystack.includes(word))
}

// The reference's own look settings (upstream engine.js: const LOOK = { motion: 'grid', speed: 4, cell: 14, veil: .4 }),
// plus the scrim: a translucent layer between the wallpaper and the app. Upstream does this with
// half-transparent site surfaces; a scrim does the same job for any scene. It starts at 0 - the
// reference shows the wallpaper at full strength - and is there for when text is hard to read.
const LOOK = { theme: 'moonlit', enabled: true, wallpaper: true, cell: 14, motion: 'grid', speed: 4, veil: .4, scrim: 0, reveal: true }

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
  paletteTitle: 'ASCII wallpapers',
  paletteHint: '↵ apply · esc close',
  pickHint: 'Type /theme in the prompt box to pick one. Settings only holds the fine controls.',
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
    // (the circle over the whole window: on. Keep the guards around it -- a view transition that stalls
    // must never be able to swallow a switch.)
    reveal: s.reveal !== false,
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

  // ---- live thumbnails: one slow ticker for every preview on screen ------------------------------
  // The reference's palette thumbnails are tiny scenes, not stills, so the picker's tiles move.
  // One 4 fps ticker draws them all; with reduced motion each is drawn once and the ticker never runs.
  const previews = new Map()
  let previewTimer

  const tickPreviews = () => {
    for (const [canvas, entry] of previews) {
      entry.t += 0.35
      stillFrame(canvas, entry.theme, { time: entry.t })
    }
  }

  const watchPreview = (canvas, theme) => {
    if (!canvas || !theme?.wallpaper) return () => {}
    const entry = { theme, t: 2.4 }

    previews.set(canvas, entry)
    stillFrame(canvas, theme, { time: entry.t })
    if (typeof calm === 'function' && calm()) {
      return () => previews.delete(canvas)
    }
    if (!previewTimer) previewTimer = globalThis.setInterval?.(tickPreviews, 250)

    return () => {
      previews.delete(canvas)
      if (previews.size === 0 && previewTimer) {
        globalThis.clearInterval?.(previewTimer)
        previewTimer = undefined
      }
    }
  }

  // One preview canvas: the palette's little scene and the Settings grid use the same component.
  function Preview({ theme, width = 68, wide = false }) {
    const ref = React.useRef(null)

    React.useEffect(() => {
      const canvas = ref.current

      return canvas && theme ? watchPreview(canvas, theme) : undefined
    }, [theme?.id])

    return h('canvas', {
      ref,
      width: 160,
      height: 90,
      'aria-hidden': true,
      style: {
        display: 'block',
        width: wide ? '100%' : width,
        height: 'auto',
        aspectRatio: '16 / 9',
        borderRadius: 4,
        background: theme?.vars?.['wall-sky'] ?? theme?.bg,
      },
    })
  }

  /**
   * What the last paint actually did. It is shown in the palette's header while this is being
   * worked on: a page that silently does nothing is the one thing a screenshot cannot explain.
   */
  let lastPaint = 'not painted yet'
  // (how many theme picks this page has seen, shown next to the build: a counter that does not move is a
  // click that never reached the plugin)
  let picks = 0

  const describeSurface = () => {
    const canvas = doc?.getElementById(WALL_ID)
    const rect = canvas?.getBoundingClientRect?.()
    const stack = doc?.elementsFromPoint?.(Math.round(globalThis.innerWidth / 2), Math.round(globalThis.innerHeight / 2)) ?? []
    const top = stack.slice(0, 3).map((el) => {
      const name = typeof el.className === 'string' && el.className ? `.${el.className.split(' ')[0]}` : ''

      return `${String(el.tagName ?? '?').toLowerCase()}${name}`
    }).join(' > ')

    return `canvas ${rect ? `${Math.round(rect.width)}x${Math.round(rect.height)}` : 'MISSING'} · tagged ${doc?.querySelectorAll?.('[data-wt-clear]')?.length ?? 0} · over ${top || '?'}`
  }

  /** Upstream's `paint()`: the wallpaper first, then the surfaces, then the colours and the CSS. */
  const paint = () => {
    try {
      paintNow()
      lastPaint = `${themeOf()?.id ?? 'off'} · ${describeSurface()}`
    } catch (error) {
      lastPaint = `ERROR ${error?.message ?? String(error)}`
      throw error
    }
  }

  const paintNow = () => {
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
    for (const tick of paletteTicks) {
      try {
        tick((n) => n + 1)
      } catch {
        paletteTicks.delete(tick)
      }
    }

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

  /**
   * The theme's own CSS variables, its colour tokens and its page CSS, in one style element
   * (upstream's #desktop-theme). The tokens are written twice on purpose: once through the harness
   * API in paintTokens(), for anything that reads the registry, and once here as `!important`
   * declarations, which is how the reference itself paints a page. If the registry route is dropped
   * by the shell (it owns light/dark and re-applies its own tokens), this one still lands.
   */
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
    const tokens = ok(t.bg) && ok(t.text) && ok(t.accent)
      ? Object.entries(buildTokens(t, { wallpaper: Boolean(t.wallpaper) && settings.wallpaper }))
        .map(([name, value]) => `${name}:${value.dark} !important`)
        .join(';')
      : ''
    const text = `:root{${vars}}\n${tokens ? `*{${tokens}}\n` : ''}${pageCss(t)}`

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
    try {
      releaseTokens = ctx.theme.overrideTokens(SOURCE, buildTokens(t, { wallpaper: walling }))
    } catch (error) {
      // The same colours are already in the page as !important CSS (paintStyle), so a refusal from the
      // API must not take the whole paint down with it -- that used to abort the switch silently.
      lastPaint = `overrideTokens refused: ${error?.message ?? String(error)}`
      try {
        globalThis.console?.warn?.('dsh-chat-themes: overrideTokens refused, using the stylesheet only', error)
      } catch {
        // (nothing to log to is not a reason to lose the theme)
      }
    }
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
    previews.clear()
    globalThis.clearInterval?.(previewTimer)
    previewTimer = undefined
    releaseTokens()
    releaseTokens = () => {}
    globalThis.clearInterval?.(surfacesTimer)
    surfacesTimer = undefined
  }

  // ---- the switch: one circle over the whole window ------------------------------------------------
  // canto solves this the only way it can be solved (public/wallpapers.js revealFrom): the change runs
  // inside document.startViewTransition(), the browser snapshots the window before and after it, and the
  // new snapshot is clipped to a circle that grows from the point that was clicked. The chrome travels
  // with the wallpaper because it is in the same snapshot, and the animation runs on the compositor --
  // which is what per-element colour transitions could never afford (they repainted the whole app every
  // frame and janked). The wallpaper is a still for those ${REVEAL_MS} ms; that is the trade, and it
  // is the reference's own.
  const canReveal = () => settings.reveal === true
    && typeof doc?.startViewTransition === 'function'
    && !(typeof calm === 'function' && calm())
    // (a background tab has no compositor to animate on, and the snapshot would be of a stale frame)
    && doc.visibilityState !== 'hidden'

  const revealTo = (origin, apply) => {
    if (!canReveal()) {
      apply()

      return
    }
    const width = globalThis.innerWidth ?? 0
    const height = globalThis.innerHeight ?? 0
    const x = Number.isFinite(origin?.x) ? origin.x : Math.round(width / 2)
    const y = Number.isFinite(origin?.y) ? origin.y : Math.round(height * .62)
    const full = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 1
    let transition
    let applied = false
    let guard
    const run = () => {
      globalThis.clearTimeout?.(guard)
      if (applied) return
      applied = true
      apply()
    }

    try {
      transition = doc.startViewTransition(run)
    } catch {
      run()

      return
    }
    // (the theme must land even if the transition never gets going: an aborted capture, a browser that
    // accepted the call and then dropped it, or an engine where the callback never runs)
    guard = globalThis.setTimeout?.(() => run(), 120)
    // (and if the transition itself never ends, tear the snapshot layer down: without this a stalled
    // transition would leave the window showing a picture of itself)
    const watchdog = globalThis.setTimeout?.(() => transition.skipTransition?.(), REVEAL_MS + 400)
    const clear = () => globalThis.clearTimeout?.(watchdog)

    try {
      transition.finished.then(clear, clear)
    } catch {
      clear()
    }
    if (typeof transition?.ready?.then !== 'function') {
      run()

      return
    }
    transition.ready.then(() => {
      // (24 frames, the count canto uses: enough for a smooth edge and cheap to apply)
      const frames = []

      for (let i = 0; i <= 24; i++) frames.push({ clipPath: `circle(${full * (1 - (1 - i / 24) ** 2)}px at ${x}px ${y}px)` })
      doc.documentElement?.animate?.(frames, {
        duration: REVEAL_MS,
        easing: 'linear',
        pseudoElement: '::view-transition-new(root)',
      })
    }).catch(() => {}) // (a skipped transition has still applied the theme)
  }

  // ---- state: one store per slot registration (each handle makes its own instance) ----------------
  const commit = (next) => {
    settings = next
    save(settings)
    // Paint first, then tell the mounted pages: a page whose slot has since gone away must not be
    // able to stop the theme from changing.
    paint()
    for (const actions of boundActions) {
      try {
        actions.sync(settings)
      } catch {
        boundActions.delete(actions)
      }
    }
  }

  const update = (patch, origin) => {
    const next = normalize({ ...settings, ...patch })
    const target = THEMES.find((theme) => theme.id === next.theme)
    // (counted before anything can throw, and shown in the palette header: it is what tells a click that
    // never arrived apart from a paint that failed)
    if (patch.theme) picks += 1
    if (patch.theme) {
      try {
        doc.title = `th-pick: ${next.theme}`
      } catch {
        // (a title that cannot be set does not matter)
      }
    }
    // (only a wallpaper-to-wallpaper change has two frames to wipe between; going to a colour theme,
    // to Default, or turning the wallpaper off has no second frame and swaps straight away. Two
    // themes that shared one scene would leave the engine's canvas untouched, so that is not a wipe
    // either)
    const swapping = next.theme !== settings.theme && settings.enabled && settings.wallpaper
      && Boolean(target?.wallpaper) && target?.wallpaper !== themeOf()?.wallpaper

    try {
      if (swapping) revealTo(origin, () => commit(next))
      else commit(next)
    } catch (error) {
      // A throw while painting used to leave the palette open and the theme unchanged, which reads as
      // "the theme will not change" and hides the reason. Put the reason where the palette shows it.
      lastPaint = `ERROR ${error?.message ?? String(error)}`
      try {
        globalThis.console?.error?.('dsh-chat-themes: the switch failed', error)
      } catch {
        // (a console that is not there is not a reason to lose the switch)
      }
    }
  }

  const bind = () => ({
    setTheme: (theme, origin) => update({ theme }, origin),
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
    const [query, setQuery] = React.useState('')
    const shown = THEMES.filter((x) => x.wallpaper && themeMatches(x, query))
    const shownColours = THEMES.filter((x) => !x.wallpaper && themeMatches(x, query))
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
    const preview = (theme) => h(Preview, { key: theme.id, theme, wide: true })
    const tile = (theme) => h('button', {
      key: theme.id,
      type: 'button',
      title: theme.tagline ?? '',
      'aria-pressed': current.theme === theme.id,
      onClick: (event) => api.setTheme(theme.id, originOf(event.currentTarget)),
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
    // (the keyboard-friendly way in: this page is inside the shell's own settings, so its input and keys
    // work. A name or an alias filters the two lists -- "koi", "coffee", "crt", "mocha".)
    h('label', { style: row },
      h('input', {
        type: 'search',
        value: query,
        placeholder: 'koi, coffee, crt, mocha…',
        onChange: (e) => setQuery(e.target.value),
        style: { flex: '1 1 240px', minWidth: 0, padding: '5px 8px', borderRadius: 6, font: 'inherit',
          color: 'inherit', background: 'var(--dsw-alias-bg-layer-2)', border: '1px solid var(--dsw-alias-border-l2)' },
      })),
    h('h3', { style: head }, `${t('wallpapers')} · ${shown.length}`),
    h('div', { style: grid }, ...shown.map(tile)),
    h('h3', { style: head }, `${t('colours')} · ${shownColours.length}`),
    h('div', { style: grid }, ...shownColours.map(tile)))
  }

  // ---- the /theme palette: the picker, inside the composer, the way the reference does it ----------
  // Two ways in, one panel: the shell's own "/" popup can run the theme command (it closes, then the
  // palette opens), or the prompt box itself carries "/theme". Inside it ← / → choose, Enter applies,
  // Esc closes. The field is the shell's, so the palette only reads its text and, while it is open,
  // takes those four keys; it writes back only to clear a "/theme" it put there itself.
  const EDITABLE = 'textarea, [contenteditable=true], [contenteditable=""], [role=textbox]'
  const fieldOf = () => {
    const found = doc?.querySelector(EDITABLE)

    if (found) return found
    const active = doc?.activeElement

    return active && typeof active.closest === 'function' ? active.closest(EDITABLE) : undefined
  }
  const textOf = (el) => (el?.value ?? el?.textContent ?? '').trim()

  const clearField = (el) => {
    if (!el) return
    if ('value' in el) el.value = ''
    else el.textContent = ''
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }

  // One palette for the whole app: the command opens it, the component below listens.
  let paletteOpen = false
  let clickTrace = 'no clicks yet'
  let keyTrace = 'no keys yet'
  // (every mounted palette re-renders after a paint: the header line and the ring are plain values, so a
  // stale render is indistinguishable from "nothing happened")
  const paletteTicks = new Set()
  const paletteListeners = new Set()
  const showPalette = (open) => {
    paletteOpen = open
    for (const fn of paletteListeners) fn(open)
  }

  /** Apply a pick. Used by the tile's own handler and by the document fallback below. */
  const pickTheme = (index, origin) => {
    const theme = PICKER_THEMES[index]

    if (!theme) return
    update({ theme: theme.id }, origin)
    closePalette()
  }

  /** Close the palette from anywhere, and leave the prompt box as it was before /theme was typed. */
  function closePalette() {
    const field = fieldOf()

    showPalette(false)
    if (field && PICKER.test(textOf(field))) clearField(field)
    try {
      field?.focus?.()
    } catch {
      // (a field that will not take focus is not a reason to leave the palette open)
    }
  }

  /**
   * In this shell something can sit above the palette and swallow the click: the palette looks alive,
   * the tiles highlight on hover, and nothing happens when one is clicked. Catch the click here first
   * (capture phase, on the document), and if the point is inside a tile, that is what the click meant.
   * The trace is shown in the palette header so a swallowed click says what took it.
   */
  const onClickCapture = (event) => {
    const name = (el) => (el
      ? `${String(el.tagName ?? '?').toLowerCase()}${typeof el.className === 'string' && el.className ? `.${el.className.split(' ')[0]}` : ''}`
      : '?')
    const top = doc?.elementFromPoint?.(event.clientX, event.clientY)

    clickTrace = `${name(event.target)}↦${name(top)}`
    // (the palette element itself says whether it is open: the typed /theme route never goes through
    // showPalette(), so a flag would miss it)
    const palette = doc?.querySelector?.('[data-chat-themes-palette]')

    if (!palette) return
    const tiles = [...(palette.querySelectorAll?.('[role=option]') ?? [])]
    const index = tiles.findIndex((el) => {
      const rect = el.getBoundingClientRect?.()

      return rect && event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom
    })

    if (index < 0) {
      // A click that is not on a tile: if it is outside the palette and outside the chip that opens it,
      // clicking away has to close it (re-clicking the chip toggles it, see ThemeChip).
      const chip = doc?.querySelector?.('[data-chat-themes-chip]')
      const inside = (el) => Boolean(el) && (palette.contains?.(el) === true || chip?.contains?.(el) === true)

      if (paletteOpen && !inside(event.target) && !inside(top)) closePalette()

      return
    }
    event.preventDefault()
    event.stopPropagation()
    const rect = tiles[index].getBoundingClientRect()

    pickTheme(index, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  }

  function ThemePalette({ t }) {
    const say = (key, fallback) => (typeof t === 'function' ? t(key) : fallback)
    // One source of truth for "is it open": the module-level flag every instance subscribes to. Two
    // sources (typed /theme and the chip) meant a close from one route could not close the other, which
    // is why Enter did nothing and Esc was the only way out.
    const [open, setOpen] = React.useState(paletteOpen)
    const [at, setAt] = React.useState(() => Math.max(0, PICKER_THEMES.findIndex((theme) => theme.id === settings.theme)))
    // Held key repeat beats React: a second press lands before the effect below has rebound with the
    // new `at`, so the walk reads and writes this ref instead of the state it was closed over.
    const atRef = React.useRef(at)

    atRef.current = at

    React.useEffect(() => {
      paletteListeners.add(setOpen)

      return () => paletteListeners.delete(setOpen)
    }, [])

    // Opening it again starts on the theme that is actually on, so the ring never disagrees with
    // the chip next to the send button.
    React.useEffect(() => {
      if (!open) return
      const index = PICKER_THEMES.findIndex((theme) => theme.id === settings.theme)

      if (index >= 0) setAt(index)
    }, [open])

    // Track the prompt box's text: "/theme" in it is the second way in. Typing it opens the palette; a
    // box that no longer says /theme and is not the source of the open state closes it again.
    React.useEffect(() => {
      const el = fieldOf()

      if (!el) return undefined
      const sync = () => {
        if (PICKER.test(textOf(el))) showPalette(true)
      }

      el.addEventListener('input', sync, true)
      sync()

      return () => el.removeEventListener('input', sync, true)
    }, [])

    // The tiles of the row in render order: the arrow keys start the circle on the one they land on.
    const tileAt = (index) => doc?.querySelectorAll?.('[data-chat-themes-palette] [role=option]')?.[index]

    /** While it is open: the arrows walk the row and switch, Enter keeps and Esc closes. */
    const onKey = (event) => {
      // (what the palette has seen, for when a key does nothing: shown in its header line AND in the
      // window title, because the header can only show its last render)
      keyTrace = `${event.key}@${String(doc?.activeElement?.tagName ?? '?').toLowerCase()}`
      try {
        doc.title = `th-key: ${keyTrace}`
      } catch {
        // (a title that cannot be set is not a reason to lose the key)
      }
      // The arrows do not just move a ring: they switch the wallpaper as they walk the row, with the
      // same circle as a click, starting on the tile the cursor lands on. Enter then only means
      // "keep this one and close".
      const walk = (by) => {
        event.preventDefault()
        event.stopPropagation()
        const next = (atRef.current + by + PICKER_THEMES.length) % PICKER_THEMES.length

        atRef.current = next
        setAt(next)
        try {
          tileRefs.current[next]?.focus?.({ preventScroll: true })
        } catch {
          // (focus is a bonus: the update below is what changes the theme)
        }
        update({ theme: PICKER_THEMES[next]?.id ?? settings.theme }, originOf(tileAt(next)))
      }

      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') return walk(1)
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') return walk(-1)
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        // Enter is the "apply" the header promises: paint the tile under the ring (if that is not the one
        // already on) and close. It goes through the same path as a click, so the two can never disagree.
        const index = atRef.current

        if (PICKER_THEMES[index]?.id !== settings.theme) pickTheme(index, originOf(tileAt(index)))
        else closePalette()

        return undefined
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closePalette()
      }

      return undefined
    }

    /**
     * Enter on the way back up. The shell binds Enter itself (it is "send the message"), and a global
     * handler that stops propagation in the capture phase means the keydown never reaches the palette --
     * which is why the arrows work and Enter does not. A keyup listener still sees it, because nothing
     * in the shell cancels that.
     */
    const applyOnEnter = (event) => {
      if (!paletteOpen || event.key !== 'Enter') return
      event.preventDefault()
      event.stopPropagation()
      const index = atRef.current

      if (PICKER_THEMES[index]?.id !== settings.theme) pickTheme(index, originOf(tileAt(index)))
      else closePalette()
    }

    // The palette takes focus when it opens, so the keys are its own: the shell's composer never sees
    // them. The window listener is kept for the case where the shell takes the focus straight back.
    const rootRef = React.useRef(null)
    const tileRefs = React.useRef([])
    const [, setTick] = React.useState(0)

    React.useEffect(() => {
      paletteTicks.add(setTick)

      return () => paletteTicks.delete(setTick)
    }, [])

    React.useEffect(() => {
      if (!open) return undefined

      // (focus the tile, not the panel: a focused button takes Enter natively, which no shell handler can
      // swallow, and the arrows are handled on their way up through the panel)
      try {
        tileRefs.current[atRef.current]?.focus?.({ preventScroll: true })
      } catch {
        try {
          rootRef.current?.focus?.({ preventScroll: true })
        } catch {
          // (an element that cannot take focus still gets the window listener below)
        }
      }
      // (every place a key can arrive: a plugin bundle's globalThis is not guaranteed to be the page's
      // window, so both are used, and the palette element itself is the third route via onKeyDown)
      const targets = [globalThis, doc].filter((it) => it && typeof it.addEventListener === 'function')

      for (const it of targets) {
        it.addEventListener('keydown', onKey, true)
        it.addEventListener('keyup', applyOnEnter, true)
      }

      return () => {
        for (const it of targets) {
          it.removeEventListener('keydown', onKey, true)
          it.removeEventListener('keyup', applyOnEnter, true)
        }
      }
    }, [open]) // (the cursor lives in atRef, so a re-bind per arrow step is not needed)

    if (!open) return null
    const pulse = (theme) => (theme.id === settings.theme ? 'var(--dsw-alias-brand-primary)' : 'transparent')

    return h('div', {
      'data-chat-themes-palette': true,
      role: 'listbox',
      'aria-label': say('nav', 'Chat themes'),
      ref: rootRef,
      tabIndex: -1,
      onKeyDown: onKey,
      style: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 'calc(100% + 8px)',
        zIndex: 1000,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '10px 12px',
        borderRadius: 12,
        background: 'var(--dsw-alias-bg-overlay)',
        border: '1px solid var(--dsw-alias-border-l2)',
        boxShadow: '0 12px 40px rgba(0, 0, 0, .38)',
        color: 'var(--dsw-alias-label-primary)',
        pointerEvents: 'auto',
      },
    },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 } },
      h('span', { style: { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', color: 'var(--dsw-alias-label-secondary)' } }, '/theme'),
      h('span', null, say('paletteTitle', 'ASCII wallpapers')),
      h('span', { style: { marginLeft: 'auto', color: 'var(--dsw-alias-label-tertiary)' } }, say('paletteHint', '↵ apply · esc close'))),
    h('div', { style: { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 10, color: /ERROR|refused/.test(lastPaint) ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-tertiary)' } }, `${BUILD} · #${picks} · ${keyTrace} · ${clickTrace} · ${lastPaint}`),
    // Compact: a grid that fits every wallpaper without a scrollbar (10 per row, so 19 tiles are two rows)
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(10, minmax(0, 1fr))', gap: 6, paddingBottom: 2 } },
      ...PICKER_THEMES.map((theme, index) => h('button', {
        key: theme.id,
        type: 'button',
        role: 'option',
        'aria-selected': index === at,
        // (tabbable: this shell owns Enter and the arrows, so the one route left to a keyboard is Tab to
        // a tile and press Enter, which the button does natively)
        tabIndex: 0,
        ref: (node) => { tileRefs.current[index] = node },
        title: theme.tagline ?? '',
        onMouseEnter: () => setAt(index),
        onClick: (event) => {
          pickTheme(index, { x: event.currentTarget.getBoundingClientRect().left + 34, y: event.currentTarget.getBoundingClientRect().top + 22 })
        },
        style: {
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          padding: 2,
          cursor: 'pointer',
          color: 'inherit',
          font: 'inherit',
          // One ring, not two: the brand colour, the tile behind it lit, and nothing else.
          background: index === at ? 'var(--dsw-alias-bg-layer-3)' : 'transparent',
          border: `2px solid ${index === at ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'}`,
          boxShadow: index === at ? '0 6px 18px rgba(0, 0, 0, .45)' : 'none',
          borderRadius: 8,
        },
      },
      h(Preview, { theme, wide: true }),
      // The ring says "this is what Enter applies"; the dot says "this is what is on".
      h('span', {
        style: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3,
          maxWidth: 74,
          fontSize: 10,
          lineHeight: 1.2,
          textAlign: 'center',
          fontWeight: index === at ? 600 : 400,
          color: index === at ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
        },
      },
      theme.id === settings.theme
        ? h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-brand-primary)' } }, '●')
        : null,
      theme.name)))),
    )
  }

  /** The composer chip: the theme that is on, and a way into the palette. */
  function ThemeChip({ t, useStore }) {
    const current = useStore((state) => state.settings)
    // The chip's slot is handed a session id, not the store's action binding, so nothing ever synced it:
    // it kept showing the theme that was on when the page loaded (Bro's "it still says Paper Boats").
    // It re-renders with every paint now, like the palette does.
    const [, setTick] = React.useState(0)

    React.useEffect(() => {
      paletteTicks.add(setTick)

      return () => paletteTicks.delete(setTick)
    }, [])
    const theme = THEMES.find((row) => row.id === settings.theme)
    const label = (typeof t === 'function' ? t('nav') : 'Chat themes')

    if (!current.enabled && !settings.enabled) return null

    return h('button', {
      type: 'button',
      'data-chat-themes-chip': true,
      title: `${theme?.name ?? label} — ${theme?.tagline ?? ''}`,
      'aria-label': `${label}: ${theme?.name ?? ''}`,
      // (a toggle: pressing it again while the palette is up puts the palette away)
      onClick: () => showPalette(!paletteOpen),
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        maxWidth: 160,
        padding: '3px 8px',
        borderRadius: 7,
        cursor: 'pointer',
        color: 'inherit',
        font: 'inherit',
        fontSize: 12,
        lineHeight: 1.2,
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l2)',
      },
    },
    h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, theme?.name ?? label))
  }

  // One store per registration: the slot runtime creates its own instance from each handle.
  // `inject` is called with whatever props a slot carries: the Settings page gets the store's action
  // binding (it has `sync`), while the composer slots get a session id. Only sync when it is actions.
  const slotEntry = (name, extra) => ({
    name,
    ...extra,
    label: () => ctx.locale.bind(NS)('nav'),
    locale: NS,
    store: defineStore({
      init: () => ({ settings: { ...settings } }),
      actions: { sync: (draft, next) => { draft.settings = { ...next } } },
    }),
    inject: (props) => {
      if (typeof props?.sync === 'function') {
        boundActions.add(props)
        props.sync(settings)
      }

      return bind()
    },
  })

  ctx.effect(() => ctx.locale.register(NS, { en, zh: en }), 'dsh-chat-themes: dictionary')

  ctx.effect(() => {
    paint()
    const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
    const onMotion = () => paint()

    media?.addEventListener?.('change', onMotion)
    doc?.addEventListener?.('click', onClickCapture, true)

    return () => {
      media?.removeEventListener?.('change', onMotion)
      doc?.removeEventListener?.('click', onClickCapture, true)
      teardown()
    }
  }, 'dsh-chat-themes: theme and wallpaper')

  // One bad slot must not take the wallpaper down with it, so each registration is mounted on its own.
  const mount = (key, component, extra) => {
    try {
      ctx.slots.inject(key, () => ctx.slots.register(slotEntry(key, extra), component))
    } catch {
      // (an older or newer shell without this seat: the rest of the plugin still runs)
    }
  }

  // The picker lives in the prompt box now (type /theme). Settings keeps the fine controls.
  mount('conversation.input.overlay', ThemePalette, { id: 'dsh-chat-themes-palette', order: 30 })

  // The chip beside the send button: the theme that is on, and a click into the palette.
  mount('conversation.input.right', ThemeChip, { id: 'dsh-chat-themes-chip', order: 40 })

  mount('settings.section', ChatThemesPage, { id: PANEL_ID, order: 7 })

  // The shell's own "/" popup lists /theme; running it opens the palette above the prompt box. This
  // is the reliable way in (Enter in the popup is the shell's to consume); typing /theme directly in
  // the box is the second way, handled by the component above. A build with no commandUi service
  // simply has no /theme row, and the typed form still works.
  ctx.effect(() => {
    const commandUi = (() => { try { return ctx.get('commandUi') } catch { return undefined } })()

    if (typeof commandUi?.register !== 'function') return () => {}
    const dispose = commandUi.register({
      name: 'theme',
      label: () => ctx.locale.bind(NS)('nav'),
      description: () => ctx.locale.bind(NS)('paletteTitle'),
      available: () => true,
      ui: { kind: 'action', run: () => showPalette(true) },
    })

    return () => {
      showPalette(false)
      if (typeof dispose === 'function') dispose()
    }
  }, 'dsh-chat-themes: /theme command')
}



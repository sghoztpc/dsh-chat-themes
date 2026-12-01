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
const STORAGE_KEY = 'dsh-chat-themes:v1'
const NS = 'dsh.chat-themes'
const STYLE_ID = 'desktop-theme'
const SCRIM_ID = 'dsh-chat-themes-scrim'
const WALL_ID = 'desktop-theme-wallpaper' // (the canvas src/upstream/engine.js owns)
const REVEAL_ID = 'dsh-chat-themes-reveal' // (the old frame, on top for the length of the circle)
const REVEAL_MS = 800 // (the reference is quicker, but at 460 ms the circle reads as a cut: this is the knob)
const PANEL_ID = 'dsh-chat-themes'
const CELL_CHOICES = [12, 14, 18, 22] // 12 is what the reference uses on a 1024px window; 22 the repo's largest
const PICKER = /^\/theme\b\s*/i // the composer text that opens the palette
const PICKER_THEMES = THEMES.filter((theme) => theme.wallpaper) // one thumbnail per wallpaper

// The reference's own look settings (upstream engine.js: const LOOK = { motion: 'grid', speed: 4, cell: 14, veil: .4 }),
// plus the scrim: a translucent layer between the wallpaper and the app. Upstream does this with
// half-transparent site surfaces; a scrim does the same job for any scene. It starts at 0 â€” the
// reference shows the wallpaper at full strength â€” and is there for when text is hard to read.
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
  paletteTitle: 'ASCII wallpapers',
  paletteHint: 'â†µ apply Â· esc close',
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

  const describeSurface = () => {
    const canvas = doc?.getElementById(WALL_ID)
    const rect = canvas?.getBoundingClientRect?.()
    const stack = doc?.elementsFromPoint?.(Math.round(globalThis.innerWidth / 2), Math.round(globalThis.innerHeight / 2)) ?? []
    const top = stack.slice(0, 3).map((el) => {
      const name = typeof el.className === 'string' && el.className ? `.${el.className.split(' ')[0]}` : ''

      return `${String(el.tagName ?? '?').toLowerCase()}${name}`
    }).join(' > ')

    return `canvas ${rect ? `${Math.round(rect.width)}x${Math.round(rect.height)}` : 'MISSING'} Â· tagged ${doc?.querySelectorAll?.('[data-wt-clear]')?.length ?? 0} Â· over ${top || '?'}`
  }

  /** Upstream's `paint()`: the wallpaper first, then the surfaces, then the colours and the CSS. */
  const paint = () => {
    try {
      paintNow()
      // (describeSurface reads what is on top of the canvas, which forces layout; a switch does not
      // need that string and the frame after it does)
      lastPaint = revealing ? `${themeOf()?.id ?? 'off'} Â· revealing` : `${themeOf()?.id ?? 'off'} Â· ${describeSurface()}`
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

    if (walling && !revealing) surfaces() // (the layout passes wait for the frame after a switch)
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
    releaseTokens = ctx.theme.overrideTokens(SOURCE, buildTokens(t, { wallpaper: walling }))
  }

  function clearAttributes() {
    for (const el of doc?.querySelectorAll('[data-wt-clear], [data-wt-glass]') ?? []) {
      el.removeAttribute('data-wt-clear')
      el.removeAttribute('data-wt-glass')
    }
  }

  function teardown() {
    endReveal()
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

  // ---- the switch: the new wallpaper grows out of the tile that was clicked ------------------------
  // The engine throws the old canvas away and starts a new one, so a change is a hard cut. The
  // reference instead opens a circle on the tile you picked and lets the new scene spread from there.
  // Same trick here: the canvas that is already on screen is kept as the frame on top, the new theme
  // is painted under it, and a growing hole in the top frame shows the new one. Nothing is redrawn
  // before the switch, because a full repaint of the old scene (25 000 cells at 1440p) is a stall you
  // can see: that was the "the old theme goes still, then the effect starts" report.
  let revealEl
  let revealRaf
  let revealing = false // (set while the switch is painted, so the layout passes can wait a frame)

  const endReveal = () => {
    globalThis.cancelAnimationFrame?.(revealRaf)
    revealRaf = undefined
    revealEl?.remove()
    revealEl = undefined
    // (the fade is for the length of a switch; once there is no switch, colours must not lag behind)
    doc?.documentElement?.removeAttribute?.(WIPE_ATTR)
  }

  // a hole of radius r at x,y: transparent (masked out) inside, opaque (kept) outside
  const circleMask = (x, y, r) => `radial-gradient(circle at ${x}px ${y}px, transparent ${r}px, #000 ${r + 1}px)`

  /** Where on screen a tile is, so the circle can start on it. */
  const originOf = (element) => {
    const rect = element?.getBoundingClientRect?.()

    return rect?.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined
  }

  const revealTo = (origin, apply) => {
    const canvas = doc?.getElementById?.(WALL_ID)
    const from = wall // the wall object the engine is about to throw away: scene, clock and look
    // The sky behind the characters is CSS on <html> (pageCss), not pixels in the canvas: without it
    // on the frame that stays on top, the background colour of the new theme shows up at once and the
    // circle only wipes the characters â€” which is what "the new theme appears first" looked like.
    const sky = themeOf()?.vars?.['wall-sky']

    // nothing to reveal from (no wallpaper yet), or the person asked for less motion: just swap
    if (!canvas?.width || !canvas?.height || !from?.scene || (typeof calm === 'function' && calm())) {
      endReveal()
      apply()

      return
    }
    const width = globalThis.innerWidth ?? 0
    const height = globalThis.innerHeight ?? 0
    const x = Number.isFinite(origin?.x) ? origin.x : Math.round(width / 2)
    const y = Number.isFinite(origin?.y) ? origin.y : Math.round(height * .62)
    const cell = CELL // the old scene keeps its own scale (honu-lagoon wants 18, the new one may not)
    // The canvas that is on screen right now, with the frame it last drew still in it. The engine
    // takes it out of the page on the switch, so it is put back: same pixels, no repaint.
    const top = from.canvas
    const topCtx = top?.getContext?.('2d')

    if (!topCtx) {
      endReveal()
      apply()

      return
    }
    endReveal()
    // The old wallpaper is a second render loop from here on, not a photograph of one: a frozen frame
    // is exactly what "the theme stopped and then something happened" looks like.
    const view = {
      ctx: topCtx,
      scene: from.scene,
      time: from.time ?? 0,
      last: undefined, // (undefined, not 0: the first rAF timestamp can legitimately be 0)
      measured: 0,
      col: undefined,
      grid: from.grid,
      veil: from.veil,
      bg: from.bg,
      speed: from.speed ?? 1,
    }
    const paintOld = (now) => {
      // The canvas still holds the frame that was on screen, so the first tick only starts the clock:
      // repainting it there would be a full scene paint for zero visible change, in the middle of the
      // switch â€” the same stall as before, one frame later.
      if (view.last === undefined) {
        view.last = now ?? 0

        return
      }
      const was = CELL

      CELL = cell
      topCtx.font = `bold ${Math.round(cell * 13 / 22)}px ui-monospace, Menlo, Consolas, 'Cascadia Code', monospace`
      const dt = Math.min(Math.max(0, (now ?? 0) - view.last), 250) / 1000

      view.last = now ?? 0
      view.time += dt * (view.speed ?? 1)
      try {
        draw(view)
      } finally {
        CELL = was // (the engine's own loop draws the new scene with the value it set)
      }
    }

    // (its id moves aside: the engine's new canvas takes WALL_ID, and two of them would confuse
    // getElementById for the rest of the session)
    top.id = REVEAL_ID
    top.setAttribute('aria-hidden', 'true')
    if (sky) top.style.background = sky // (the old theme's own sky, so the whole frame travels, not just the glyphs)
    // (the hole starts at nothing: the mask has to be on before the frame is on screen, or the first
    // frame is the whole of it and reads as a flash)
    top.style.maskImage = circleMask(x, y, 0)
    top.style.webkitMaskImage = top.style.maskImage

    const started = globalThis.performance?.now?.() ?? 0

    // the only paint in the switch, and the only one that cannot be avoided: the new scene
    // (the chrome travels to the new colours on the same clock instead of flipping in this frame;
    // the attribute is removed with the circle, and its fade is a little shorter)
    doc.documentElement?.setAttribute?.(WIPE_ATTR, '')
    revealing = true
    try {
      apply()
    } catch (error) {
      revealing = false
      endReveal() // (a throw must not leave the transition override on the page)
      throw error
    }
    revealing = false
    doc.documentElement?.append(top)
    // (the scrim is a sibling with the same z-index, appended last on every paint: put it back on top
    // of the old frame, or a raised readability layer would be missing for the length of the circle)
    const scrim = doc.getElementById?.(SCRIM_ID)

    if (scrim) doc.documentElement.append(scrim)
    revealEl = top

    const ray = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 1
    let paintedAt = started
    const tick = (now) => {
      const at = now ?? started
      const progress = Math.min(1, Math.max(0, (at - started) / REVEAL_MS))
      const radius = ray * (1 - (1 - progress) ** 2) // (quadratic, not cubic: cubic is over before it reads)

      top.style.maskImage = circleMask(x, y, radius)
      top.style.webkitMaskImage = top.style.maskImage
      // (the frame on top is sized for the old window: a resize during the wipe ends it rather than
      // stretching one scene over the other)
      const resized = (globalThis.innerWidth ?? 0) !== width || (globalThis.innerHeight ?? 0) !== height

      if (progress >= 1 || resized) {
        endReveal()

        return
      }
      // the old scene moves on, at the engine's own ~30 fps
      if (at - paintedAt >= 33) {
        paintOld(at)
        paintedAt = at
      }
      revealRaf = globalThis.requestAnimationFrame?.(tick)
    }

    revealRaf = globalThis.requestAnimationFrame?.(tick)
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
    // (only a wallpaper-to-wallpaper change has two frames to wipe between; going to a colour theme,
    // to Default, or turning the wallpaper off has no second frame and swaps straight away. Two
    // themes that shared one scene would leave the engine's canvas untouched, so that is not a wipe
    // either)
    const swapping = next.theme !== settings.theme && settings.enabled && settings.wallpaper
      && Boolean(target?.wallpaper) && target?.wallpaper !== themeOf()?.wallpaper

    if (swapping) revealTo(origin, () => commit(next))
    else {
      // (a circle still in flight has to go: the state it was wiping between no longer exists)
      endReveal()
      commit(next)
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
    slider(t('speed'), current.speed, { min: 0.5, max: 12, step: 0.5, disabled: !current.enabled || !current.wallpaper, onChange: api.setSpeed, format: (v) => `${v}Ã—` }),
    slider(t('veil'), current.veil, { min: 0, max: 1, step: 0.05, disabled: !current.enabled || !current.wallpaper, onChange: api.setVeil, format: (v) => `${Math.round(v * 100)}%` }),
    slider(t('scrim'), current.scrim, { min: 0, max: 0.85, step: 0.05, disabled: !current.enabled || !current.wallpaper, onChange: api.setScrim, format: (v) => `${Math.round(v * 100)}%` }),
    h('p', { style: { margin: '0 0 4px', color: 'var(--dsw-alias-label-tertiary)', fontSize: 11 } }, t('scrimHint')),
    h('h3', { style: head }, `${t('wallpapers')} Â· ${THEMES.filter((x) => x.wallpaper).length}`),
    h('div', { style: grid }, ...THEMES.filter((x) => x.wallpaper).map(tile)),
    h('h3', { style: head }, `${t('colours')} Â· ${THEMES.filter((x) => !x.wallpaper).length}`),
    h('div', { style: grid }, ...THEMES.filter((x) => !x.wallpaper).map(tile)))
  }

  // ---- the /theme palette: the picker, inside the composer, the way the reference does it ----------
  // Two ways in, one panel: the shell's own "/" popup can run the theme command (it closes, then the
  // palette opens), or the prompt box itself carries "/theme". Inside it â† / â†’ choose, Enter applies,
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
  const paletteListeners = new Set()
  const showPalette = (open) => {
    paletteOpen = open
    for (const fn of paletteListeners) fn(open)
  }

  function ThemePalette({ t }) {
    const say = (key, fallback) => (typeof t === 'function' ? t(key) : fallback)
    const [fromText, setFromText] = React.useState(false)
    const [fromCommand, setFromCommand] = React.useState(paletteOpen)
    const [at, setAt] = React.useState(() => Math.max(0, PICKER_THEMES.findIndex((theme) => theme.id === settings.theme)))
    // Held key repeat beats React: a second press lands before the effect below has rebound with the
    // new `at`, so the walk reads and writes this ref instead of the state it was closed over.
    const atRef = React.useRef(at)

    atRef.current = at
    const open = fromText || fromCommand

    React.useEffect(() => {
      paletteListeners.add(setFromCommand)

      return () => paletteListeners.delete(setFromCommand)
    }, [])

    // Opening it again starts on the theme that is actually on, so the ring never disagrees with
    // the chip next to the send button.
    React.useEffect(() => {
      if (!open) return
      const index = PICKER_THEMES.findIndex((theme) => theme.id === settings.theme)

      if (index >= 0) setAt(index)
    }, [open])

    // Track the prompt box's text: "/theme" in it is the second way in.
    React.useEffect(() => {
      const el = fieldOf()

      if (!el) return undefined
      const sync = () => setFromText(PICKER.test(textOf(el)))

      el.addEventListener('input', sync, true)
      sync()

      return () => el.removeEventListener('input', sync, true)
    }, [])

    // The tiles of the row in render order: the arrow keys start the circle on the one they land on.
    const tileAt = (index) => doc?.querySelectorAll?.('[data-chat-themes-palette] [role=option]')?.[index]

    // While it is open, the arrow keys walk the row and switch, Enter keeps and Esc closes.
    React.useEffect(() => {
      if (!open) return undefined
      const el = fieldOf()
      const target = el ?? globalThis
      const close = () => {
        const field = fieldOf()

        showPalette(false)
        setFromText(false)
        if (field && PICKER.test(textOf(field))) clearField(field)
      }
      const take = (event) => {
        // The arrows do not just move a ring: they switch the wallpaper as they walk the row, with the
        // same circle as a click, starting on the tile the cursor lands on. Enter then only means
        // "keep this one and close".
        const walk = (by) => {
          event.preventDefault()
          event.stopPropagation()
          const next = (atRef.current + by + PICKER_THEMES.length) % PICKER_THEMES.length

          atRef.current = next
          setAt(next)
          update({ theme: PICKER_THEMES[next]?.id ?? settings.theme }, originOf(tileAt(next)))
        }

        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') return walk(1)
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') return walk(-1)
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault()
          event.stopPropagation()
          // (hovering a tile moves the ring without switching; Enter is the "apply" the header
          // promises, so it paints the tile that is under the ring if that is not the one already on)
          const picked = PICKER_THEMES[atRef.current]

          if (picked && picked.id !== settings.theme) update({ theme: picked.id }, originOf(tileAt(atRef.current)))
          close()

          return undefined
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }

        return undefined
      }

      target.addEventListener('keydown', take, true)

      return () => target.removeEventListener('keydown', take, true)
    }, [open]) // (the cursor lives in atRef, so a re-bind per arrow step is not needed)

    if (!open) return null
    const pulse = (theme) => (theme.id === settings.theme ? 'var(--dsw-alias-brand-primary)' : 'transparent')

    return h('div', {
      'data-chat-themes-palette': true,
      role: 'listbox',
      'aria-label': say('nav', 'Chat themes'),
      style: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 'calc(100% + 8px)',
        zIndex: 30,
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
      h('span', { style: { marginLeft: 'auto', color: 'var(--dsw-alias-label-tertiary)' } }, say('paletteHint', 'â†µ apply Â· esc close'))),
    h('div', { style: { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 10, color: /ERROR/.test(lastPaint) ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-tertiary)' } }, lastPaint),
    h('div', { style: { display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 } },
      ...PICKER_THEMES.map((theme, index) => h('button', {
        key: theme.id,
        type: 'button',
        role: 'option',
        'aria-selected': index === at,
        tabIndex: -1,
        title: theme.tagline ?? '',
        onMouseEnter: () => setAt(index),
        onClick: (event) => {
          update({ theme: theme.id }, originOf(event.currentTarget))
          showPalette(false)
          setFromText(false)
          const field = fieldOf()

          if (field && PICKER.test(textOf(field))) clearField(field)
        },
        style: {
          flex: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          padding: 3,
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
      h(Preview, { theme, width: 68 }),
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
        ? h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-brand-primary)' } }, 'â—')
        : null,
      theme.name)))),
    )
  }

  /** The composer chip: the theme that is on, and a way into the palette. */
  function ThemeChip({ t, useStore }) {
    const current = useStore((state) => state.settings)
    const theme = THEMES.find((row) => row.id === current.theme)
    const label = (typeof t === 'function' ? t('nav') : 'Chat themes')

    if (!current.enabled) return null

    return h('button', {
      type: 'button',
      title: `${theme?.name ?? label} â€” ${theme?.tagline ?? ''}`,
      'aria-label': `${label}: ${theme?.name ?? ''}`,
      onClick: () => showPalette(true),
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
    h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, theme?.name ?? label),
    h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-label-tertiary)' } }, 'â–¾'))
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

    return () => {
      media?.removeEventListener?.('change', onMotion)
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


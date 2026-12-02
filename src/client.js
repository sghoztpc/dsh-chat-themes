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
const BUILD = 'v29'
const STORAGE_KEY = 'dsh-chat-themes:v1'
const NS = 'dsh.chat-themes'
const STYLE_ID = 'desktop-theme'
const SCRIM_ID = 'dsh-chat-themes-scrim'
const WALL_ID = 'desktop-theme-wallpaper' // (the canvas src/upstream/engine.js owns)
const REVEAL_MS = 800 // (the reference is quicker, but at 460 ms the circle reads as a cut: this is the knob)
const PANEL_ID = 'dsh-chat-themes'
// The settings page's stylesheet (src/panel.css, pasted in by tools/build.mjs). It is injected once
// and lives outside every theme repaint: the page is styled by tokens, so it follows the theme by
// itself and never has to be rewritten when the wallpaper changes.
const PANEL_STYLE_ID = 'dsh-chat-themes-panel'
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
  description: '{wallpapers} live ASCII wallpapers and {colours} colour themes, ported from Aohkne/ai-chat-themes. Saved in this browser.',
  reset: 'Reset',
  resetHint: 'Back to the defaults',
  live: 'Live',
  still: 'Still',
  off: 'Chat themes are off',
  offHint: 'Turn them on below to see a wallpaper behind your chat.',
  browse: 'Browse',
  shuffle: 'Shuffle',
  onDevice: 'On this device',
  enabled: 'Use chat themes',
  enabledHint: 'Colours the app with the theme below.',
  wallpaper: 'Live wallpaper',
  wallpaperHint: 'Keeps the scene moving behind the app. One still frame when your system asks for reduced motion.',
  reveal: 'Circle reveal',
  revealHint: 'The new theme grows out of the tile you picked instead of cutting.',
  look: 'Wallpaper look',
  lookNote: 'Live wallpapers only',
  lookNoteOff: 'Pick a live wallpaper to unlock these',
  cell: 'Cell size',
  motion: 'Motion',
  smooth: 'Smooth',
  grid: 'Cell by cell',
  speed: 'Speed',
  veil: 'Panel behind the prompt box',
  readability: 'Readability',
  scrim: 'Readability layer',
  scrimHint: 'A see-through layer between the chat and the wallpaper. Raise it if text is hard to read.',
  wallpapers: 'Wallpapers',
  colours: 'Colour themes',
  search: 'Search: koi, coffee, crt…',
  clearSearch: 'Clear search',
  empty: 'No theme matches “{query}”.',
  hint: 'Tip: type /theme in the prompt box to switch without leaving the chat.',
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
    // (the circle over the whole window: on, unless it has been switched off. The reveal runs inside
    // startViewTransition with a watchdog, so a stalled transition can never swallow a switch.)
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

  // ---- the settings page's stylesheet -------------------------------------------------------------
  // One <style> for the whole plugin, injected before any slot mounts. It only uses .ct-* classes, so
  // it cannot collide with the shell's own sheet, and it is written once: the page is styled by theme
  // tokens, so a wallpaper switch never has to rewrite it.
  const ensurePanelCss = () => {
    if (!doc?.createElement || typeof PANEL_CSS !== 'string') return
    if (doc.getElementById?.(PANEL_STYLE_ID)) return
    const style = doc.createElement('style')

    style.id = PANEL_STYLE_ID
    style.textContent = PANEL_CSS
    ;(doc.head ?? doc.documentElement)?.append?.(style)
  }

  ensurePanelCss()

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
    // (reduced motion can arrive while the ticker is running: stop it, and leave every preview on the
    // frame it already has instead of animating scenes the person asked not to animate)
    if (typeof calm === 'function' && calm()) {
      globalThis.clearInterval?.(previewTimer)
      previewTimer = undefined
      for (const [canvas, entry] of previews) stillFrame(canvas, entry.theme, { time: entry.t })

      return
    }
    for (const [canvas, entry] of previews) {
      entry.t += 0.35
      stillFrame(canvas, entry.theme, { time: entry.t })
    }
  }

  /**
   * Start the one shared ticker if a preview is on screen and motion is allowed.
   * (Reduced motion can be switched on and off while this page is open: the ticker stops itself on the
   * next tick, and this is what starts it again when the person turns motion back on. Without it the
   * open stage stayed frozen and still said "Live".)
   */
  const ensurePreviewTicker = () => {
    if (previewTimer || previews.size === 0) return
    if (typeof calm === 'function' && calm()) return
    previewTimer = globalThis.setInterval?.(tickPreviews, 250)
  }

  const watchPreview = (canvas, theme) => {
    if (!canvas || !theme?.wallpaper) return () => {}
    const entry = { theme, t: 2.4 }

    previews.set(canvas, entry)
    stillFrame(canvas, theme, { time: entry.t })
    ensurePreviewTicker()

    return () => {
      previews.delete(canvas)
      if (previews.size === 0 && previewTimer) {
        globalThis.clearInterval?.(previewTimer)
        previewTimer = undefined
      }
    }
  }

  // One preview canvas: the palette's little scene and the Settings stage and grid use it.
  //   pixels  the canvas backing size, so a big stage is sharp instead of a stretched 160px bitmap
  //   live    join the 4 fps ticker; false draws one still frame and lets the pointer wake it, which
  //           is what keeps a 24-tile grid from animating 24 scenes at once
  //   fill    the caller's CSS owns the box (the stage is a full-bleed frame, not a thumbnail)
  //   cell    the glyph size of a still frame, so the stage's still matches the live look
  // (ratio: width / height. The palette uses a wide strip so a row stays short; Settings keeps 16:9)
  function Preview({
    theme, width = 68, wide = false, ratio = 16 / 9, pixels = 160, live = true, fill = false, cls, cell = 9,
  }) {
    const ref = React.useRef(null)
    const [awake, setAwake] = React.useState(false)

    React.useEffect(() => {
      const canvas = ref.current

      if (!canvas || !theme?.wallpaper) return undefined
      // (a still first, always: a thumbnail that only paints on hover would be a hole in the grid, and
      // a stage with the wallpaper switched off has no ticker to ask for a frame -- it froze on the
      // theme it was showing before, or opened blank)
      if (!live || fill) stillFrame(canvas, theme, fill ? { cell } : undefined)
      if (!live && !awake) return undefined

      return watchPreview(canvas, theme)
    }, [theme?.id, live, awake, fill, cell])

    return h('canvas', {
      ref,
      className: cls,
      width: pixels,
      height: Math.round(pixels / ratio),
      'aria-hidden': true,
      onPointerEnter: live ? undefined : () => setAwake(true),
      onPointerLeave: live ? undefined : () => setAwake(false),
      style: fill ? { background: theme?.vars?.['wall-sky'] ?? theme?.bg } : {
        display: 'block',
        width: wide ? '100%' : width,
        height: 'auto',
        aspectRatio: String(ratio),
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

  // ---- the Windows caption band belongs to the page ------------------------------------------------
  // On Windows the main window has a hidden title bar with Electron's titleBarOverlay, so minimise /
  // maximise / close are drawn by the OS, on top of the page and outside every snapshot a view
  // transition can take. The app's preload keeps them in step with the theme its own way
  // (lib_preload-app.cjs, syncWindowsAppearance): a hidden span carries the sidebar fill as its
  // background and label-primary as its colour, and every time the theme recolours the page that
  // span is measured and setTitleBarOverlay is called with both values. A native repaint cannot be
  // animated, so that band jumped to the new theme the moment a switch started while the rest of the
  // window was still wiping: it was the one hard cut left in the switch.
  // Handing the band back to the page fixes it. This rule makes that probe measure a transparent
  // fill, so the app sends a transparent overlay; the layout frame's own 40px strip (painted with the
  // same --dsw-specific-sidebar-fill) shows through instead, and that strip is DOM, so it is in the
  // snapshot and the circle covers it like every panel. The glyphs are still native, so they are
  // pinned to one neutral too: a hairline that also changed colour at t=0 would be the same flash in
  // a smaller place. Alpha is 1/255 rather than 0 on purpose: Electron has been known to fall back to
  // the frame colour for an exactly zero alpha.
  const CHROME_CSS = 'html[data-windows-titlebar] body > span[style*="--dsw-specific-sidebar-fill"]'
    + '{background-color:rgba(0,0,0,0.004)!important;color:#6b7280!important}'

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
    const text = `:root{${vars}}\n${tokens ? `*{${tokens}}\n` : ''}${pageCss(t)}\n${CHROME_CSS}`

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
    setReveal: (reveal) => update({ reveal }),
    // (one commit, so a reset is one paint and one circle, not eight wipes)
    reset: () => update({ ...LOOK }),
  })

  // ---- the page: a studio for the theme that is on, under Settings -------------------------------
  // This is the only place where a wallpaper and its knobs are seen together, so the frame that is on
  // sits at the top and the fine controls read as settings under it. The look lives in src/panel.css
  // (tools/build.mjs pastes it in as PANEL_CSS) so tools/preview.mjs can screenshot the real
  // stylesheet; the markup below is plain elements carrying .ct-* classes, and the only inline styles
  // are the ones that ARE a value (a slider's fill, a theme's three colours).
  function ChatThemesPage({ t, useStore, ...api }) {
    const current = useStore((state) => state.settings)
    const [query, setQuery] = React.useState('')
    const searchRef = React.useRef(null)
    const theme = THEMES.find((row) => row.id === current.theme)
    const wallpapers = THEMES.filter((row) => row.wallpaper)
    const colours = THEMES.filter((row) => !row.wallpaper)
    const shown = wallpapers.filter((row) => themeMatches(row, query))
    const shownColours = colours.filter((row) => themeMatches(row, query))
    const live = current.enabled && current.wallpaper && Boolean(theme?.wallpaper)
    const custom = Object.keys(LOOK).some((key) => current[key] !== LOOK[key])
    const text = (key, vars) => Object.entries(vars ?? {})
      .reduce((out, [name, value]) => out.replace(`{${name}}`, String(value)), t(key))
    const fillOf = (row) => ({
      '--ct-fill-a': row?.bg ?? '#1b1b1b',
      '--ct-fill-b': row?.accent ?? '#888',
      '--ct-fill-c': row?.text ?? '#eee',
    })

    // The circle reveal grows out of the point that was clicked, which is what attaches a tile to the
    // window it changes. (This used to call an origin helper that was never defined anywhere in the
    // bundle, so every tile in Settings threw ReferenceError on click and nothing changed.)
    const pick = (row, event) => api.setTheme(row.id, {
      x: Number.isFinite(event?.clientX) ? event.clientX : undefined,
      y: Number.isFinite(event?.clientY) ? event.clientY : undefined,
    })

    const shuffle = () => {
      const pool = wallpapers.filter((row) => row.id !== current.theme)
      const next = pool[Math.floor(Math.random() * pool.length)]

      if (next) api.setTheme(next.id)
    }

    const browse = () => {
      const box = searchRef.current

      box?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      // (the focus lands after the scroll, or the field pulls the panel back to itself)
      globalThis.setTimeout?.(() => box?.focus?.(), 280)
    }

    const switchRow = ({ title, desc, checked, disabled, onChange, first }) => h('div', {
      className: 'ct-row',
      'data-first': first ? 'true' : undefined,
      'data-disabled': disabled ? 'true' : undefined,
    },
    h('div', { className: 'ct-row-text' },
      h('span', { className: 'ct-row-title' }, title),
      desc ? h('span', { className: 'ct-row-desc' }, desc) : null),
    h('button', {
      type: 'button',
      role: 'switch',
      className: 'ct-switch',
      'aria-checked': checked ? 'true' : 'false',
      'aria-label': title,
      disabled: disabled || undefined,
      onClick: () => onChange(!checked),
    }))

    const segRow = ({ title, value, options, onChange, disabled, first }) => h('div', {
      className: 'ct-row',
      'data-first': first ? 'true' : undefined,
      'data-disabled': disabled ? 'true' : undefined,
    },
    h('div', { className: 'ct-row-text' }, h('span', { className: 'ct-row-title' }, title)),
    h('div', {
      className: 'ct-seg',
      role: 'group',
      'aria-label': title,
      style: { '--ct-count': options.length },
    },
    h('span', {
      className: 'ct-seg-thumb',
      'aria-hidden': 'true',
      style: { transform: `translateX(${Math.max(0, options.findIndex((option) => option.value === value)) * 100}%)` },
    }),
    ...options.map((option) => h('button', {
      key: String(option.value),
      type: 'button',
      // (a dimmed card has to be a dead card: pointer-events alone still leaves the control tabbable,
      // so Tab + Enter could change a setting the card said was unavailable)
      disabled: disabled || undefined,
      'aria-pressed': option.value === value ? 'true' : 'false',
      onClick: () => onChange(option.value),
    }, option.label))))

    const slideRow = ({ title, desc, value, min, max, step, onChange, format, disabled, first }) => h('div', {
      className: 'ct-row ct-row--slide',
      'data-first': first ? 'true' : undefined,
      'data-disabled': disabled ? 'true' : undefined,
    },
    h('div', { className: 'ct-row-text' },
      h('span', { className: 'ct-row-title' }, title),
      desc ? h('span', { className: 'ct-row-desc' }, desc) : null),
    h('div', { className: 'ct-slider' },
      h('input', {
        className: 'ct-range',
        type: 'range',
        min,
        max,
        step,
        value,
        disabled: disabled || undefined,
        'aria-label': title,
        style: { '--ct-fill': `${Math.round(((value - min) / (max - min)) * 100)}%` },
        onChange: (event) => onChange(Number(event.target.value)),
      }),
      h('span', { className: 'ct-value' }, format(value))))

    const checkIcon = h('svg', { width: 11, height: 11, viewBox: '0 0 12 12', fill: 'none' },
      h('path', {
        d: 'M2.6 6.3 4.9 8.6 9.4 3.9',
        stroke: 'currentColor',
        strokeWidth: 1.9,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    const searchIcon = h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
      h('circle', { cx: 7, cy: 7, r: 4.4, stroke: 'currentColor', strokeWidth: 1.5 }),
      h('path', { d: 'm10.4 10.4 3.1 3.1', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))

    const tile = (row) => h('button', {
      key: row.id,
      type: 'button',
      className: 'ct-tile',
      title: row.tagline ?? '',
      'aria-pressed': current.theme === row.id ? 'true' : 'false',
      onClick: (event) => pick(row, event),
    },
    row.wallpaper
      ? h(Preview, { theme: row, wide: true, pixels: 240, live: false })
      // (the ratio is inline like Preview's: a span carrying an aspect-ratio in a stylesheet was the one
      // thing that did not survive the grid, and a swatch that is not 16:9 reads as a different kind of
      // thing than the wallpapers beside it)
      : h('span', {
        className: 'ct-tile-fill',
        style: { ...fillOf(row), display: 'block', width: '100%', aspectRatio: '16 / 9' },
        'aria-hidden': 'true',
      }),
    h('span', { className: 'ct-tile-name' }, row.name),
    h('span', { className: 'ct-check', 'aria-hidden': 'true' }, checkIcon))

    return h('div', { className: 'ct-panel', 'data-chat-themes-settings': true },
    h('div', { className: 'ct-head' },
      h('div', { className: 'ct-head-row' },
        h('h2', { className: 'ct-title' }, t('title')),
        custom
          ? h('button', { type: 'button', className: 'ct-btn', title: t('resetHint'), onClick: () => api.reset() }, t('reset'))
          : null),
      h('p', { className: 'ct-sub' }, text('description', { wallpapers: wallpapers.length, colours: colours.length }))),

    h('div', { className: 'ct-stage', 'data-off': current.enabled ? undefined : 'true' },
      current.enabled && theme?.wallpaper
        ? h(Preview, { theme, fill: true, cls: 'ct-stage-canvas', pixels: 480, live, cell: current.cell })
        : h('span', {
          className: 'ct-stage-fill',
          style: current.enabled && theme ? fillOf(theme) : { background: 'var(--ct-surface-2)' },
          'aria-hidden': 'true',
        }),
      h('span', { className: 'ct-stage-shade', 'aria-hidden': 'true' }),
      h('div', { className: 'ct-stage-top' },
        h('span', { className: 'ct-live', 'data-live': live ? 'true' : 'false' },
          h('i', { className: 'ct-dot' }),
          live ? t('live') : t('still')),
        h('div', { className: 'ct-stage-actions' },
          h('button', { type: 'button', className: 'ct-btn ct-btn--glass', onClick: browse }, t('browse')),
          h('button', {
            type: 'button',
            className: 'ct-btn ct-btn--glass',
            disabled: !current.enabled || wallpapers.length < 2,
            onClick: shuffle,
          }, t('shuffle')))),
      h('div', { className: 'ct-stage-meta' },
        h('span', { className: 'ct-stage-name' }, current.enabled ? (theme?.name ?? t('title')) : t('off')),
        h('span', { className: 'ct-stage-tag' }, current.enabled ? (theme?.tagline ?? '') : t('offHint')))),

    h('div', { className: 'ct-card' },
      h('div', { className: 'ct-card-head' }, h('span', { className: 'ct-label' }, t('onDevice'))),
      switchRow({ first: true, title: t('enabled'), desc: t('enabledHint'), checked: current.enabled, onChange: api.setEnabled }),
      switchRow({
        title: t('wallpaper'),
        desc: t('wallpaperHint'),
        checked: current.wallpaper,
        disabled: !current.enabled,
        onChange: api.setWallpaper,
      }),
      switchRow({
        title: t('reveal'),
        desc: t('revealHint'),
        checked: current.reveal === true,
        disabled: !current.enabled,
        onChange: api.setReveal,
      })),

    h('div', { className: 'ct-card', 'data-dim': live ? undefined : 'true' },
      h('div', { className: 'ct-card-head' },
        h('span', { className: 'ct-label' }, t('look')),
        h('span', { className: 'ct-card-note' }, live ? t('lookNote') : t('lookNoteOff'))),
      segRow({
        first: true,
        title: t('cell'),
        value: current.cell,
        disabled: !live,
        onChange: api.setCell,
        options: CELL_CHOICES.map((size) => ({ value: size, label: `${size}px` })),
      }),
      segRow({
        title: t('motion'),
        value: current.motion,
        disabled: !live,
        onChange: api.setMotion,
        options: [{ value: 'smooth', label: t('smooth') }, { value: 'grid', label: t('grid') }],
      }),
      slideRow({
        title: t('speed'),
        value: current.speed,
        min: .5,
        max: 12,
        step: .5,
        disabled: !live,
        onChange: api.setSpeed,
        format: (value) => `${value}×`,
      }),
      slideRow({
        title: t('veil'),
        value: current.veil,
        min: 0,
        max: 1,
        step: .05,
        disabled: !live,
        onChange: api.setVeil,
        format: (value) => `${Math.round(value * 100)}%`,
      })),

    h('div', { className: 'ct-card', 'data-dim': live ? undefined : 'true' },
      h('div', { className: 'ct-card-head' }, h('span', { className: 'ct-label' }, t('readability'))),
      slideRow({
        first: true,
        title: t('scrim'),
        desc: t('scrimHint'),
        value: current.scrim,
        min: 0,
        max: .85,
        step: .05,
        disabled: !live,
        onChange: api.setScrim,
        format: (value) => `${Math.round(value * 100)}%`,
      })),

    h('div', { className: 'ct-gallery' },
      h('div', { className: 'ct-search' },
        searchIcon,
        h('input', {
          ref: searchRef,
          type: 'text',
          value: query,
          'aria-label': t('search'),
          placeholder: t('search'),
          onChange: (event) => setQuery(event.target.value),
        }),
        query
          ? h('button', { type: 'button', className: 'ct-clear', 'aria-label': t('clearSearch'), onClick: () => setQuery('') }, '×')
          : null),
      shown.length
        ? h('span', { className: 'ct-label' }, `${t('wallpapers')} · ${shown.length}`)
        : null,
      shown.length ? h('div', { className: 'ct-grid' }, ...shown.map(tile)) : null,
      shownColours.length
        ? h('span', { className: 'ct-label' }, `${t('colours')} · ${shownColours.length}`)
        : null,
      shownColours.length ? h('div', { className: 'ct-grid' }, ...shownColours.map(tile)) : null,
      !shown.length && !shownColours.length
        ? h('div', { className: 'ct-empty' },
          h('span', null, text('empty', { query: query.trim() })),
          h('div', { className: 'ct-empty-actions' },
            h('button', { type: 'button', className: 'ct-btn', onClick: () => setQuery('') }, t('clearSearch'))))
        : null),

    h('span', { className: 'ct-card-note' }, t('hint')))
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

  const PER_ROW = 12 // 24 wallpapers = two rows; up/down move by this many

  function ThemePalette({ t }) {
    const say = (key, fallback) => (typeof t === 'function' ? t(key) : fallback)
    const [open, setOpen] = React.useState(paletteOpen)
    const [at, setAt] = React.useState(0)
    const atRef = React.useRef(at)

    atRef.current = at

    React.useEffect(() => {
      paletteListeners.add(setOpen)

      return () => paletteListeners.delete(setOpen)
    }, [])

    // what was on when the palette opened: Esc puts it back, like canto's picker
    const revertRef = React.useRef(settings.theme)

    // Typing "/theme" in the prompt box opens it: the loss of this watcher is what made the typed route
    // stop working when the picker was rebuilt. (The shell's own "/" popup is the other way in.)
    React.useEffect(() => {
      let bound
      let sync = () => {}
      const bind = () => {
        const field = fieldOf()

        if (!field || field === bound) return
        if (bound?.removeEventListener) bound.removeEventListener('input', sync, true)
        bound = field
        sync = () => {
          if (PICKER.test(textOf(field))) showPalette(true)
        }
        field.addEventListener('input', sync, true)
        sync()
      }

      bind()
      // (the shell can swap the composer element under us: re-check when focus moves)
      doc?.addEventListener?.('focusin', bind, true)

      return () => {
        doc?.removeEventListener?.('focusin', bind, true)
        if (bound?.removeEventListener) bound.removeEventListener('input', sync, true)
      }
    }, [])

    React.useEffect(() => {
      if (!open) return
      const index = PICKER_THEMES.findIndex((theme) => theme.id === settings.theme)

      revertRef.current = settings.theme
      setAt(Math.max(0, index))
    }, [open])

    const tileAt = (index) => doc?.querySelectorAll?.('[data-chat-themes-palette] [role=option]')?.[index]

    const choose = (index) => {
      const clamped = Math.max(0, Math.min(PICKER_THEMES.length - 1, index))
      const theme = PICKER_THEMES[clamped]

      if (!theme) return
      atRef.current = clamped
      setAt(clamped)
      // the circle grows out of the tile that was chosen, for the arrows as much as for a click
      const rect = tileAt(clamped)?.getBoundingClientRect?.()
      const origin = rect && rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined

      update({ theme: theme.id }, origin)
    }

    // canto keeps the focus in the composer's input and listens there (public/composer.js: the picker is
    // inert, the input is not). The same here: the keys are handled on the prompt box, in the capture
    // phase, so the shell's own arrow/Enter handling never sees them. Nothing else takes focus.
    React.useEffect(() => {
      if (!open) return undefined
      const onKey = (event) => {
        // a grid has two axes: left/right step one tile, up/down jump a whole row
        const stepBy = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: PER_ROW, ArrowUp: -PER_ROW }[event.key]

        if (stepBy) {
          event.preventDefault()
          event.stopImmediatePropagation?.()
          choose(Math.max(0, Math.min(PICKER_THEMES.length - 1, atRef.current + stepBy)))
        } else if (event.key === 'Enter') {
          // Enter keeps what is highlighted: it applies it if the arrows have not already, then closes
          event.preventDefault()
          event.stopImmediatePropagation?.()
          const picked = PICKER_THEMES[atRef.current]

          if (picked && picked.id !== settings.theme) update({ theme: picked.id })
          closePalette()
        } else if (event.key === 'Escape') {
          // Esc puts back whatever was on when the palette opened
          event.preventDefault()
          event.stopImmediatePropagation?.()
          if (revertRef.current && revertRef.current !== settings.theme) update({ theme: revertRef.current })
          closePalette()
        }
      }
      // window first: it is the first thing a key reaches, and stopImmediatePropagation keeps the rest out
      const targets = [globalThis, doc, fieldOf()]
        .filter((it, i, all) => it && typeof it.addEventListener === 'function' && all.indexOf(it) === i)

      for (const it of targets) it.addEventListener('keydown', onKey, true)

      return () => {
        for (const it of targets) it.removeEventListener('keydown', onKey, true)
      }
    }, [open])

    if (!open) return null
    const mono = 'ui-monospace, Menlo, Consolas, monospace'

    return h('div', {
      'data-chat-themes-palette': true,
      role: 'listbox',
      'aria-label': say('nav', 'Chat themes'),
      style: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 'calc(100% + 8px)',
        zIndex: 1000,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '6px 8px',
        borderRadius: 10,
        background: 'var(--dsw-alias-bg-overlay)',
        border: '1px solid var(--dsw-alias-border-l2)',
        boxShadow: '0 10px 30px rgba(0, 0, 0, .36)',
        color: 'var(--dsw-alias-label-primary)',
        pointerEvents: 'auto',
      },
    },
    // one caption for the highlighted theme (name + what it is) instead of 22 unreadable ones
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 11, minHeight: 16 } },
      h('span', { style: { fontFamily: mono, color: 'var(--dsw-alias-label-tertiary)' } }, '/theme'),
      h('b', { style: { fontWeight: 600 } }, PICKER_THEMES[at]?.name ?? ''),
      h('span', { style: { color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 } }, PICKER_THEMES[at]?.tagline ?? ''),
      h('span', { style: { marginLeft: 'auto', flex: 'none', color: 'var(--dsw-alias-label-tertiary)', fontSize: 10 } }, '←↑↓→ choose · ↵ keep · esc undo')),
    // two short rows: wide 2:1 strips keep each row low, and every tile still has its name
    h('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${PER_ROW}, minmax(0, 1fr))`, gap: 3 } },
      ...PICKER_THEMES.map((theme, index) => h('button', {
        key: theme.id,
        type: 'button',
        role: 'option',
        'aria-selected': theme.id === settings.theme,
        tabIndex: -1,
        title: theme.name + ' — ' + (theme.tagline ?? ''),
        onMouseEnter: () => setAt(index),
        onClick: () => {
          choose(index)
          closePalette()
        },
        style: {
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          padding: 1,
          cursor: 'pointer',
          color: 'inherit',
          font: 'inherit',
          textAlign: 'center',
          background: index === at ? 'var(--dsw-alias-bg-layer-3)' : 'transparent',
          border: '2px solid ' + (index === at ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'),
          borderRadius: 6,
        },
      },
      h(Preview, { theme, wide: true, ratio: 2 }),
      h('span', {
        style: {
          fontSize: 9,
          lineHeight: 1.1,
          padding: '0 1px 1px',
          maxWidth: '100%',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          color: theme.id === settings.theme ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-secondary)',
        },
      }, theme.id === settings.theme ? '✓ ' + theme.name : theme.name)))),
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
    // (a motion preference that flips while the page is open: repaint the wallpaper, and let the
    // preview ticker come back if it stopped for the old preference)
    const onMotion = () => {
      paint()
      ensurePreviewTicker()
    }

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



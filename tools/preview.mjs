#!/usr/bin/env node
// Renders every wallpaper to one page and, if a Chrome/Edge is around, screenshots it.
// This is the only way to know a scene looks right: the tests count characters, they cannot see them.
//
// Run: node tools/preview.mjs [--no-shot]
// Out: .preview/wallpapers.png (and .preview/preview.html to open by hand)

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.preview')

// Options: --only ha-long,aurora  --width 900  --height 480  --cols 1  --cell 14  --no-shot
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`)

  return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback
}

const CELL = Number(arg('cell', 10))
const W = Number(arg('width', 340))
const H = Number(arg('height', 190))
const COLS = Number(arg('cols', 3))
const ONLY = arg('only', '').split(',').map((s) => s.trim()).filter(Boolean)

const bundle = readFileSync(join(ROOT, 'lib', 'client.js'), 'utf8')
  .replace('return { apply, inject }', 'return { apply, inject, SCENES, THEMES, draw }')
  .replace('return module.exports', 'module.exports.api = api\n    return module.exports')

const page = `<!doctype html>
<meta charset="utf-8">
<title>dsh-chat-themes wallpapers</title>
<style>
  body { margin: 0; padding: 16px; background: #0b0b0d; color: #e6e6ea; font: 12px/1.3 system-ui, Segoe UI, sans-serif; }
  h1 { font-size: 15px; margin: 0 0 12px; }
  .grid { display: grid; grid-template-columns: repeat(${COLS}, ${W}px); gap: 12px; }
  figure { margin: 0; }
  canvas { display: block; width: ${W}px; height: ${H}px; border-radius: 6px; }
  figcaption { padding: 4px 0 0; color: #a8a8b4; }
</style>
<h1>dsh-chat-themes: 22 wallpapers (12 from Aohkne/ai-chat-themes, 10 samples)</h1>
<div class="grid" id="grid"></div>
<script>window.__ModuleLoader__ = { load: (entry) => { window.__plugin = entry.factory(() => ({})) } }</script>
<script>${bundle}</script>
<script>
  const api = window.__plugin.api
  const grid = document.getElementById('grid')
  const CELL = ${CELL}
  const ONLY = ${JSON.stringify(ONLY)}
  const shown = api.THEMES.filter((t) => t.wallpaper && (!ONLY.length || ONLY.includes(t.id)))
  for (const theme of shown) {
    const figure = document.createElement('figure')
    const canvas = document.createElement('canvas')
    canvas.width = ${W}
    canvas.height = ${H}
    canvas.style.background = theme.vars['wall-sky']
    const ctx = canvas.getContext('2d')
    ctx.font = 'bold ' + Math.round(CELL * 13 / 22) + 'px ui-monospace, Menlo, Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // (a still, later frame: every scene has drifted into its weather by then)
    api.draw({ ctx, scene: api.SCENES[theme.wallpaper], time: 6.4, last: 0, measured: performance.now(),
      col: undefined, grid: true, veil: 0, bg: theme.bg, width: ${W}, height: ${H}, speed: 1 })
    figure.append(canvas)
    const caption = document.createElement('figcaption')
    caption.textContent = theme.name + ' — ' + theme.tagline
    figure.append(caption)
    grid.append(figure)
  }
  document.title = 'wallpapers: ' + api.THEMES.filter((t) => t.wallpaper).length
</script>
`

mkdirSync(OUT, { recursive: true })
const html = join(OUT, 'preview.html')

writeFileSync(html, page, 'utf8')
console.log(`wrote ${html}`)

if (process.argv.includes('--no-shot')) process.exit(0)

const browsers = [
  process.env.CHROME_PATH,
  join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1254', 'chrome-win64', 'chrome.exe'),
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean)
const browser = browsers.find((p) => existsSync(p))

if (!browser) {
  console.log('no Chrome or Edge found: open .preview/preview.html by hand')
  process.exit(0)
}

const png = join(OUT, 'wallpapers.png')
const rows = Math.max(1, Math.ceil((ONLY.length || 15) / COLS))
const windowSize = `${COLS * W + 40},${rows * (H + 44) + 60}`

execFileSync(browser, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
  `--window-size=${windowSize}`, '--virtual-time-budget=4000', `--screenshot=${png}`, `file:///${html.replace(/\\/g, '/')}`,
], { stdio: 'pipe' })
console.log(`wrote ${png}`)

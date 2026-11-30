# How Aohkne/ai-chat-themes makes a theme

Studied with **craft-anything** on 2026-12-01 against the shipped artifact
`extension/theme.js` (80 698 bytes, sha256 `8cde130d…`), not only the source:

```
craft-anything-cli --project … triage extension/theme.js        → kind: script, 1 file, recommends the javascript toolset
craft-anything-cli --project … js-app-map extension/theme.js    → function graph (ev_8f831bc1…)
```

Findings recorded in the project: `fnd_1` (a theme is one record; three colours), `fnd_2` (a wallpaper
is a scene object plus one render loop). Labels below follow the skill: **observed** = read in the
bytes, **derived** = computed from them, **inferred** = judgement.

## 1. A theme is a record, not code (observed)

`THEMES` is a plain array. One entry:

```js
{ id, name, tagline, bg, text, accent, font?, vars?, wallpaper? }
```

Five colour themes write those five strings and stop. `vars` carries only the wallpaper's own CSS
values (`wall-sky`, `wall-glass`, `wall-halo`, `wall-rim`); a wallpaper entry gets them from one
helper, `live(id, name, tagline, [bg, text, accent], sky, glass, rim)`.

The load-bearing idea (**derived**): everything else is computed from `bg`, `text` and `accent`.
`paletteOf(t)` builds `s1/s2/s3` (3 %, 6 %, 9 % of the way from bg to text), `line` (14 %), `second`
and `muted` (text faded 35 % / 55 % toward bg), `hover`, `tint`, and `on` (black or white by luma).
The per-site adapter then only spells those derived colours in that site's own variable names. On
DeepSeek Harness the same palette is spelled in `--dsw-*` tokens instead (`src/sites.js`).

## 2. A wallpaper is a scene object (observed)

`SCENES['<id>']` is a `{ cell, sprites, size? }`:

- `cell(x, y, cols, rows, t)` shades exactly one cell, or returns nothing. A cell is
  `{ ch?, fg, bg?, a?, floor? }`: `bg` turns it into a rounded tile, `ch` is the character on it
  (default: a random one from `GLYPHS` with a tile, `LOOSE` without), `a` is alpha, and `a` is
  scaled down near the prompt box (`keep()`), so text stays readable.
- `sprites(cols, rows, t)` returns objects drawn from ASCII art: `{ art, pal, x, y, key, a, glow?,
  halo?, shadow? }`, or a `field(gx, gy)` patch when the shape changes every frame. `x`/`y` are in
  cells (fractional, unless motion is "cell by cell"), `pal` maps one art character to a cell, so a
  sprite is "letters to shade with".
- `size` is the smallest cell size a scene will accept (honu-lagoon asks for 18: its turtle is drawn
  at the reference's scale).

## 3. One render loop draws everything (observed)

`draw(w)` clears the canvas, strokes the faint cell grid, walks every cell calling `scene.cell`,
then paints each sprite: optional radial `glow` in `screen` blend mode, optional `shadow` offset by
0.8 of a cell, optional `halo` of characters around the art, then the art's own cells. Finally the
veil: a horizontal gradient of the theme's `bg` behind the prompt box, so typed text never sits on
characters. `startWall(name)` owns the canvas, the resize handler and a ~30 fps loop; `stopWall`
gives them back. `calm()` (reduced motion) paints one still frame and never starts the loop.

## 4. The bundle is the sources in one scope (derived)

The shipped `theme.js` is `themes.js`, `sites.js`, `core.js`, each scene in its own block, then
`engine.js`, all inside one IIFE. The craft-anything call graph reaches every scene helper
(`cabinAt`, `lilyAt`, `planetOf`, `rocketAt`, `street`, `matrix`, `carp`…) from a single shared
`cell()`/`draw()`, and `apply → paint → calm` is the runtime path. So a scene may use any kit
function and must not export anything. `dsh-chat-themes/tools/build.mjs` keeps that shape.

**Non-obvious trap (observed, and in a test here):** a sprite's `art` may use any letter, but every
character that is not `.` must have an entry in `pal`, or that cell is silently skipped. `tint()`
only ever makes the keys `1`–`4`.

## 5. Worked example: add a theme

1. Add a wallpaper entry to the list: `live('ha-long', 'Ha Long', 'one line about it', [bg, text,
   accent], 'linear-gradient(…)', 'rgba(r,g,b,.6)', 'rgba(r,g,b,.3)')`.
2. Write `src/scenes/ha-long.js`: `SCENES['ha-long'] = { cell(x, y, cols, rows, t) {…}, sprites(cols,
   rows, t) {…} }`. Fill shapes with `{ bg, fg }` tiles to read as a silhouette; use characters for
   texture; keep the palette values it names here (a scene carries its own colours).
3. Build, then *look*: `node tools/build.mjs && node tools/preview.mjs --only ha-long --width 900
   --height 470 --cols 1 --cell 14`. Counting characters does not tell you whether it reads.

That is exactly how Ha Long, Aurora and Valve Radio were made.

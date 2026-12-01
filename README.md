# dsh-chat-themes

[**Aohkne/ai-chat-themes**](https://github.com/Aohkne/ai-chat-themes) (MIT) for the DeepSeek Harness
web UI: **12 live ASCII wallpapers** and **5 colour themes**, ported so the scene code is the repo's
own, plus **3 sample themes** written for the harness.

The wallpaper is a fixed `<canvas>` behind the app: a faint grid of cells, one character per cell,
rounded tiles behind the letters, characters that re-roll over time, and objects built as ASCII-art
sprites in four shading steps with a glow. Each wallpaper carries its own sky gradient in CSS.

| | |
|---|---|
| Wallpapers (15) | Moonlit, Clawd, Cloud Drift, Honu Lagoon, Koi Pond, Jellyfish, Lantern Night, Fireflies, Neon Rain, Sakura Dusk, Snow Cabin, Star Voyage — **and Ha Long, Aurora, Valve Radio (samples)** |
| Colour themes (5) | Sunset Cloud, Sakura, Terminal, Night Sea, Old Paper |
| Default | hands the harness's own colours back |

## What is the repo's code and what is ours

`src/upstream/` is the repo's source, unchanged apart from the two notes below:

```
upstream/core.js      the scene kit: hash, glyph, ell, drift, twinkle, sketch, shape, frame, tint…
upstream/engine.js    draw(w) and the canvas loop (startWall/stopWall), plus the surface tagging
upstream/themes.js    the 12 wallpaper palettes, the 5 colour themes and live()
upstream/scenes/*.js  the 12 wallpapers
```

Two changes only: `draw()` takes an optional `w.width`/`w.height` so the settings page can paint a
still frame into a small preview canvas, and the `data-mode` bridge plus its `MutationObserver` are
gone (the harness owns light/dark, and every token is handed over with both values).

Everything else is new, because the repo is a browser extension and this is a harness plugin:

- `src/sites.js` — the adapter in place of the repo's `sites.js` (which speaks to claude.ai,
  chatgpt.com and gemini.google.com): the harness's sidebar/composer selectors, the page CSS a
  wallpaper needs, and `buildTokens()`, which turns a theme's palette into harness theme tokens.
- `src/client.js` — what used to be the popup and the `chrome.storage` bridge: Settings → Chat
  themes, the ▦ panel, the colour tokens through `ctx.theme.overrideTokens`, the canvas lifecycle.
- `src/themes-mine.js`, `src/scenes/{ha-long,aurora,valve-radio}.js` — the three samples.
- `tools/build.mjs` bundles `src/` into `lib/client.js` in one shared scope, the way the repo's own
  `tools/build.mjs` does, so the vendored files need no `import`/`export` rewrites.

## Where it lives

**The picker is the `/theme` palette in the prompt box**, the way the reference does it: one row of
**live** thumbnail previews above the composer, `←`/`→` switch as they walk the row, `Enter` keeps
the one you are on and closes, `Esc` closes, with the `/theme · ASCII wallpapers · ↵ apply · esc
close` header line. Two ways in: the shell's own slash popup lists `/theme` (an action contribution,
`ctx.get('commandUi').register`), and typing `/theme` in the box opens the same palette directly. A
build with no `commandUi` service keeps the typed form. Next to the send button there is also a
**chip with the theme that is on** (`Moonlit ▾`), which opens the palette on a click.

**Switching is a circle**, the reference's own move: the wallpaper you are on is copied, the new one
is painted under it, and a growing circular hole in the copy takes it away in **800 ms**, starting on
the tile that was clicked or the tile an arrow key lands on. It is deliberately slower than the
reference's quarter second, which reads as a cut at this window size: `REVEAL_MS` at the top of
`src/client.js` is the knob. A change with no second frame — a colour theme, Default, the wallpaper
switched off, reduced motion — swaps straight away. The copy is a sibling of the wallpaper canvas
with the same `z-index: -1`, so it never covers the app's chrome, and the scrim is put back on top of
it.

**The chrome does not fade.** It was tried: a 700 ms colour transition on every element for the
length of a switch. It looks right and it is far too expensive — it repaints the whole app every
frame on top of two canvases and the mask, and on a long session it stops keeping up altogether.
Tokens are applied in one frame instead: the sidebar, labels and borders change in a cut while the
wallpaper wipes. Making the chrome part of the circle properly needs a compositor-only effect (a
View Transition snapshot with a `clip-path: circle()`), which freezes the wallpaper for the length of
the wipe; that is the next thing to try if the cut still reads wrong.

Slots: `conversation.input.overlay` (id `dsh-chat-themes-palette`) and `conversation.input.right`
(id `dsh-chat-themes-chip`). There is no sidebar row and no main panel any more; **Settings → Chat
themes** keeps the fine controls only: wallpaper on/off, **cell size** (12 / 14 / 18 / 22 px, and a
scene may ask for a smaller maximum), **motion** (smooth, or cell by cell, which snaps objects to
whole cells), **speed**, the **veil** band behind the prompt box, and the **readability layer**
(below). Saved in this browser (`localStorage`, key `dsh-chat-themes:v1`). With reduced motion the
wallpaper paints one still frame, the previews stay still, and the loop never starts.

**The readability layer** is a see-through `<div id="dsh-chat-themes-scrim">` between the wallpaper and
the app: same `z-index: -1` as the canvas, appended after it, filled with the theme's background at
**0 % by default** (the reference shows the wallpaper at full strength), up to 85 %. Raise it when text
is hard to read, and it goes away with the wallpaper.

Only one theme plugin at a time: this and any other plugin that sets `--dsw-*` tokens both win.

## Build, test, look

```
node tools/build.mjs                      # src/ -> lib/client.js
node --test test/*.test.js                # 29 tests
node tools/preview.mjs                    # every wallpaper to .preview/wallpapers.png
node tools/preview.mjs --only ha-long,aurora --width 900 --height 470 --cols 1 --cell 14
```

`tools/preview.mjs` is the only way to know a scene looks right: the tests count characters, they
cannot see them. It needs a Chrome or Edge (`CHROME_PATH` overrides the search).

## Credit

Themes, engine and scenes by **Aohkne** (MIT, see `LICENSE-upstream-MIT.txt`); the idea of live ASCII
wallpapers for an AI chat comes from a post by **Marko Vineli**. The harness port, the colour-token
mapping and the three sample themes are ours.

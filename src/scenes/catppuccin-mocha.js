// Catppuccin Mocha: a warm violet night. Soft mauve waves breathing across the screen, slow sparks
// drifting up from the bottom, one bright star. canto's palette, drawn on the repo's kit.
const BASE = '#181825', MAUVE = '#cba6f7', PINK = '#f5c2e7', TEAL = '#94e2d5', TEXT = '#cdd6f4'
const WAVES = tint('#8b7bd8', '#181825', [.9, .7, .5, .32, .18])

SCENES['catppuccin-mocha'] = {
  cell: (x, y, cols, rows, t) => {
    // three slow waves, each a little further down and fainter than the last
    for (let i = 0; i < 3; i++) {
      const base = rows * (.42 + i * .16)
      const crest = Math.sin(x * .12 + t * (.35 + i * .12) + i * 1.7) * (1.6 + i * .8)
        + Math.sin(x * .05 - t * .2) * 2.2

      if (Math.abs(y - (base + crest)) < .7) return { ch: '1', fg: MAUVE, a: .55 - i * .13 }
      if (y > base + crest && y < base + crest + 1.1) return { bg: WAVES[String(2 + i)].bg, fg: BASE, a: .22 - i * .05 }
    }
    // sparks rising
    if (hash(x, y, Math.floor(t * .6)) > .995) return { ch: "'", fg: PINK, a: .8 }
    // the bright star
    const sx = Math.round(cols * .78), sy = Math.round(rows * .18)
    if (x === sx && y === sy) return { bg: TEXT, fg: BASE, a: .95 }
    if (Math.abs(x - sx) <= 1 && Math.abs(y - sy) <= 1 && hash(x, y, 3) > .5) return { fg: TEAL, a: .5 }
    return undefined
  },
}

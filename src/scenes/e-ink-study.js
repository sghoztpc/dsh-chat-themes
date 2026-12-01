// E-Ink Study: a warm page read in daylight. Rows of text that breathe in and out of legibility, a
// red-pencil circle in the margin, a slow page that never quite settles. The set's second light theme.
const PAPER = '#f2ece1', INK = '#2c221e', FADE = '#cfc4b2', PENCIL = '#b0463c'

SCENES['e-ink-study'] = {
  cell: (x, y, cols, rows, t) => {
    // ruled paper faint enough to read text on
    if (y % 4 === 3) return { bg: '#e7dfd0', fg: PAPER, a: .5 }

    // a paragraph: runs of characters with ragged right edges, each row's length from its own hash
    const top = Math.round(rows * .24), bottom = Math.round(rows * .62)
    if (y >= top && y <= bottom) {
      const width = cols * (.35 + .4 * hash(y, 3))
      const left = cols * .12
      // the refresh: a band of cells that darkens as the "page" redraws, then goes back
      const phase = (t * .5 + y * .05) % 1
      if (x > left && x < left + width && hash(x, y, 7) > (y % 2 ? .28 : .18)) {
        return { ch: '1', fg: INK, a: phase < .5 ? .55 + .35 * phase : .9 - .3 * phase }
      }
    }
    // the pencil circle: an arc in the margin
    const cx = cols * .82, cy = rows * .56, r = 3.2
    const d = Math.hypot((x - cx) * 1.1, y - cy)
    if (Math.abs(d - r) < .55) return { ch: String(1 + Math.floor(hash(x, y) * 4)), fg: PENCIL, a: .7 }

    // paper grain
    if (hash(x, y, 11) > .99) return { fg: FADE, a: .5 }
    return undefined
  },
}

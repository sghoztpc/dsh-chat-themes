// E-Ink Study, drawn the way the reference does it: warm paper with a small sage plant, a terracotta pot
// and a few ink specks. No paragraph, no pencil marks -- the original is a quiet page, not a document.
const INK = '#3e302a'
const SAGE = '#60765c'
const TERRA = '#8c4a32'
const PAPER_FLECK = '#b4a591'

SCENES['e-ink-study'] = {
  cell: (x, y, cols, rows, t) => {
    // paper fibre: a faint rule every few rows, and a scatter of specks
    if (y % 7 === 3 && hash(x, y, 7) > .55) return { ch: '·', fg: PAPER_FLECK, a: .18 }
    if (hash(x, y, 401) > .995) return { ch: '·', fg: INK, a: .2 }

    const s = Math.max(.5, cols / 84)
    const bx = Math.round(cols * .74), by = Math.round(rows * .7)
    const dx = x - bx, dy = y - by

    // the two sage leaves: ellipses leaning off the stem, breathing very slightly
    const sway = Math.sin(t * .25) * .4
    const leaf1 = ((dx + 1 + sway) / (4.5 * s)) ** 2 + ((dy + 4 * s) / (2.6 * s)) ** 2
    const leaf2 = ((dx - 2.5 * s - sway) / (3.2 * s)) ** 2 + ((dy + 2.4 * s) / (2 * s)) ** 2

    if (leaf1 <= 1) return { bg: SAGE, fg: INK, a: .5 }
    if (leaf2 <= 1) return { bg: SAGE, fg: INK, a: .44 }

    // the stem
    if (dx === 0 && dy < 0 && dy > -Math.max(2, 4 * s)) return { bg: INK, fg: INK, a: .55 }

    // the pot: a terracotta rim, then a narrower body under it
    const potW = Math.max(3, Math.round(3.2 * s))
    if (dy >= 0 && dy <= 1 && Math.abs(dx) <= potW) return { bg: TERRA, fg: '#5a2c1c', a: .62 }
    if (dy > 1 && dy <= Math.max(2, 2.4 * s) && Math.abs(dx) <= potW - 1) return { bg: TERRA, fg: '#5a2c1c', a: .5 }

    return undefined
  },
}

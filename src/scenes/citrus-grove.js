// Citrus Grove: afternoon light through a small grove. Oranges hanging with their highlights, dark leaves,
// a low sun haze, and the odd leaf drifting down. (New theme, the light one of the pair.)
const LEAF = '#2f5d34', LEAF_DARK = '#22452a'
const ORANGE = '#e07a2f', ORANGE_LIT = '#f2a24a', ORANGE_SHADE = '#a8501c'
const SUN = '#fff2cf'

const groveSize = (cols) => Math.max(.55, cols / 84)

SCENES['citrus-grove'] = {
  cell: (x, y, cols, rows, t) => {
    const s = groveSize(cols)

    // the low sun, top right, with a haze around it
    const sx = cols * .86, sy = rows * .16
    const sd = Math.hypot(x - sx, y - sy)

    if (sd < 3.2 * s) return { bg: SUN, fg: '#8a6a2a', a: .8 }
    if (sd < 7 * s && hash(x, y, 3) > .55) return { ch: '·', fg: SUN, a: .3 }

    // oranges and leaves, each pinned by its own hash so they never move between frames
    for (let i = 0; i < 9; i++) {
      const cx = cols * (.08 + .84 * hash(i, 11)) + Math.sin(t * .25 + i) * .8
      const cy = rows * (.16 + .74 * hash(i, 12)) + Math.cos(t * .2 + i * 2) * .6
      const r = (2.2 + hash(i, 13) * 1.6) * s
      const d = Math.hypot(x - cx, y - cy)

      if (d <= r) {
        // a highlight up and to the left, shade round the bottom right
        const lit = ((x - cx) + (y - cy)) < -r * .3

        if (lit) return { bg: ORANGE_LIT, fg: '#6a3208', a: .82 }
        if (d > r * .78) return { bg: ORANGE_SHADE, fg: '#4a2008', a: .82 }

        return { bg: ORANGE, fg: '#6a3208', a: .8 }
      }

      // a leaf tucked beside each orange
      const lx = cx - r * 1.5, ly = cy - r * 1.1
      const lu = (x - lx) / (r * 1.5), lv = (y - ly) / (r * .62)

      if (lu * lu + lv * lv <= 1) return { bg: LEAF, fg: LEAF_DARK, a: .55 }
    }

    // falling leaves
    for (let i = 0; i < 4; i++) {
      const span = rows + 10
      const ly = ((hash(i, 21) * span + t * (.5 + hash(i, 22) * .5)) % span) - 5
      const lx = cols * (.1 + .8 * hash(i, 23)) + Math.sin(t * .6 + i * 1.7) * 2.2

      if (Math.round(ly) === y && Math.round(lx) === x) return { ch: '~', fg: LEAF, a: .6 }
    }

    // warm shade between the fruit
    if (hash(x, y, 31) > .996) return { ch: '.', fg: '#b58a4a', a: .35 }

    return undefined
  },
}

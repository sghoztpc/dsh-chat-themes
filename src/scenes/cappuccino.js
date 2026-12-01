// Cappuccino: a warm page with a cup on it. Crema ring, a saucer, three curls of steam rising and
// drifting, a few coffee freckles. The one light theme in the set: warm paper instead of sky.
const PAPER = '#fff7eb', RULE = '#efe2cd', INK = '#3a2214', CREMA = '#b5733c', FOAM = '#d9b98d'
const CUP = { x: .6, y: .54, r: 4.4 }

SCENES['cappuccino'] = {
  cell: (x, y, cols, rows, t) => {
    const cx = cols * CUP.x, cy = rows * CUP.y
    const d = Math.hypot(x - cx, (y - cy) * 1.12)

    // the cup: a ring of crema, foam inside it, a saucer line under it
    if (d <= CUP.r && d > CUP.r - 1.1) return { bg: CREMA, fg: INK, a: .85 }
    if (d <= CUP.r - 1.1) {
      if (hash(x, y, 2) > .55) return { bg: FOAM, fg: INK, a: .5 + .2 * hash(x, y, 5) }
      return { bg: CREMA, fg: INK, a: .3 }
    }
    if (y === Math.round(cy + CUP.r + 1.4) && Math.abs(x - cx) < CUP.r + 2.5) return { fg: CREMA, a: .35 }

    // ruled lines down the page, like a notebook
    if (y % 5 === 0) return { bg: RULE, fg: PAPER, a: .5 }

    // a few coffee freckles
    if (hash(x, y, 9) > .995) return { ch: "'", fg: CREMA, a: .6 }

    return undefined
  },
  sprites: (cols, rows, t) => {
    const cx = Math.round(cols * CUP.x)
    const top = Math.round(rows * (CUP.y - CUP.r / rows * 1.6))

    // three curls of steam: a column of characters that sways and fades as it rises
    return [0, 1, 2].map((i) => {
      const sway = (y) => Math.round(1.6 * Math.sin((y + t * 3 + i * 2.4) * .7))
      const art = shape(5, 6, (x, y) => (x === 2 + sway(y) ? '1' : '.'))

      return {
        art,
        pal: { 1: { fg: CREMA, a: .8 } },
        key: 30 + i,
        x: cx - 2 + (i - 1) * 2,
        y: top - 6 - i,
        a: .8 - i * .12,
      }
    })
  },
}

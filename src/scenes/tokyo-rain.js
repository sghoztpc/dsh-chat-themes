// Tokyo Rain: a night skyline in the rain, seen from across the street. Buildings as blocks of
// characters, rain streaks falling through them, two neon signs glowing, wet reflections under the line.
const DARK = '#12131c', BLOCK = '#1b1d2b', LIT = '#c0caf5', NEON = '#7aa2f7', PINK = '#f7768e'
const GROUND = .66

// one deterministic skyline: a column's building height comes from its own hash, so it never changes
const height = (x, cols) => Math.round(3 + hash(Math.floor(x / 5), 9) * 9)

SCENES['tokyo-rain'] = {
  cell: (x, y, cols, rows, t) => {
    const horizon = rows * GROUND
    const rain = hash(x, y, Math.floor(t * 9)) > .965

    if (y >= horizon) {
      // the wet street: the skyline smeared downward, plus rain hitting it
      if (rain) return { ch: "'", fg: LIT, a: .35 }
      const mirror = horizon - (y - horizon) * 1.2
      if (hash(x, Math.round(mirror), 7) > .82) return { bg: BLOCK, fg: LIT, a: .18 }
      return undefined
    }

    // every fifth column is a gap between buildings: the skyline needs a silhouette, not a wall
    if (x % 5 === 4) return rain ? { ch: '|', fg: LIT, a: .3 } : undefined
    const top = horizon - Math.min(rows * .45, height(x, cols) * 1.5)

    if (y > top) {
      // inside a building: dark windows with a few lit ones
      if (rain) return { ch: '|', fg: LIT, a: .5 }
      if (hash(x, y, 4) > .93) return { bg: '#2b3048', fg: LIT, a: .8 } // a lit window
      if (y === Math.ceil(top)) return { bg: BLOCK, fg: LIT, a: .85 } // the roofline
      return { bg: BLOCK, fg: DARK, a: .92 }
    }

    // the sky: rain, and the two signs
    if (rain) return { ch: '|', fg: LIT, a: .28 + .2 * hash(x, y, 11) }
    return undefined
  },
  sprites: (cols, rows, t) => {
    const horizon = rows * GROUND
    const sign = (x, y, colour, w, h) => ({
      art: shape(w, h, () => '1'),
      pal: { 1: { bg: colour, fg: '#0d0e14', a: .9 } },
      key: x * 7 + y,
      x,
      y,
      glow: { r: w * 3, color: colour, a: .22 },
      a: .82 + .18 * Math.sin(t * 2 + x),
    })

    return [
      sign(Math.round(cols * .22), Math.round(horizon - 14), PINK, 2, 4),
      sign(Math.round(cols * .74), Math.round(horizon - 20), NEON, 3, 2),
    ]
  },
}

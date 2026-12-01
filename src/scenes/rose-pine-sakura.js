// Rose Pine Sakura: a dark rose evening. Petals falling past a bare branch, a low moon behind it, the
// ground catching what has already fallen. canto's "rose-pine-sakura" record on the repo's kit.
const NIGHT = '#232136', BARK = '#393552', PETAL = '#ea9a97', GOLD = '#f6c177', INK = '#e0def4'

// one bare branch: a diagonal limb with two twigs, drawn as cells so it never changes shape
const BRANCH = new Map()
const branchAt = (cols, rows) => {
  const key = `${cols}x${rows}`

  if (!BRANCH.has(key)) {
    const cells = new Set()
    const x0 = cols * .08, y0 = rows * .3

    for (let i = 0; i < cols * .3; i++) {
      cells.add(`${Math.round(x0 + i * .9)},${Math.round(y0 + Math.sin(i * .22) * 1.6 + i * .12)}`)
    }
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 3 + (i % 3); j++) {
        cells.add(`${Math.round(x0 + cols * .18 + i * 1.6)},${Math.round(y0 + 1 + j + i * .5)}`)
      }
    }
    BRANCH.set(key, cells)
  }

  return BRANCH.get(key)
}

SCENES['rose-pine-sakura'] = {
  cell: (x, y, cols, rows, t) => {
    const branch = branchAt(cols, rows)

    if (branch.has(`${x},${y}`)) return { bg: BARK, fg: INK, a: .95 }

    // a low moon behind the branch
    const cx = cols * .72, cy = rows * .2, d = Math.hypot(x - cx, y - cy)

    if (d <= 1.7) return { bg: GOLD, fg: '#4a3a20', a: .9 }
    if (d <= 2.9 && hash(x, y, 5) < .6) return { fg: GOLD, a: .3 }

    // petals: drifting down and right, each column a little out of phase
    const fall = (y + t * (2.2 + hash(x, x, 1) * 1.6) + hash(x, 9) * rows) % (rows + 8)
    if (Math.round(rows - fall + Math.round(Math.sin(x * .4 + t) * 1.2)) === y
      && Math.round(rows - fall) > rows * .06) {
      return hash(x, Math.floor(t), 2) > .45
        ? { ch: "'", fg: PETAL, a: .8 }
        : { ch: '`', fg: INK, a: .55 }
    }

    // the ground: a drift of fallen petals along the bottom
    if (y > rows * .88 && hash(x, y, 4) > .72) return { bg: PETAL, fg: NIGHT, a: .35 }

    return undefined
  },
}

// Paper Boats: a dusk harbour. Two folded-paper boats drift on banded water, a few gulls cross the sky.
// (The theme from the reference video's own theme row -- it is a data problem, not a new engine: one
// scene here, one live() record in themes-mine.js, and the palette in buildTokens does the rest.)
const BOAT = [
  '...1...',
  '...1...',
  '..121..',
  '..121..',
  '.12321.',
  '1233321',
  '.33333.',
]
const SAIL = {
  1: { bg: '#f9f1dd', fg: '#3b2a1e', a: .96 },
  2: { bg: '#f0e0c2', fg: '#3b2a1e', a: .88 },
  3: { bg: '#e8a13c', fg: '#46280f', a: .92 },
}
const GULL = ['1.1', ' .1.']
const GULLPAL = {
  1: { fg: '#d8e6ea', a: .6 },
}
const WATER = ['#12606d', '#0e4f5b', '#0a3d48', '#072e37']
const HORIZON = .44
const MOON = { x: .72, y: .14, r: 3.6 }

SCENES['paper-boats'] = {
  cell: (x, y, cols, rows, t) => {
    const hor = rows * HORIZON
    const mx = cols * MOON.x, my = rows * MOON.y
    const d = Math.hypot(x - mx, y - my)

    // a low dusk moon
    if (d <= MOON.r) return { bg: '#ffe9bd', fg: '#5a4620', a: .92 }
    if (d <= MOON.r + 1.4 && hash(x, y, 5) < .4) return { fg: '#ffe9bd', a: .22 }

    if (y < hor - 1) return twinkle(x, y, t, '#ffe6bb', .012)
    if (y < hor + 1) return { fg: '#ffcf8a', a: .4 + .18 * Math.sin(t * 1.2 + x * .12) }

    const depth = (y - hor) / Math.max(1, rows - hor)
    const wave = Math.sin(x * .42 - t * 1.4 + depth * 6)

    // the moon's road on the water, straight down from the moon
    if (Math.abs(x - mx) < 2.4 && depth > 0 && hash(x, y, 2) < .55 && wave > -.2) {
      return { ch: "'", fg: '#ffe9bd', a: .55 }
    }
    if (wave > .93) return { ch: "'", fg: '#cdeef4', a: .8 }
    if (hash(x, y, Math.floor(t * .7)) > .93) return { ch: '~', fg: '#a8e0e8', a: .5 }
    return { bg: WATER[Math.min(WATER.length - 1, Math.floor(depth * WATER.length))], fg: '#0a3038', a: .62 }
  },
  sprites: (cols, rows, t) => {
    const hor = rows * HORIZON
    const boats = [[.16, .5, .3], [.58, -.3, .52]].map(([fx, v, yF], i) => ({
      art: BOAT,
      pal: SAIL,
      key: 70 + i,
      x: drift(cols, fx, t, v, 7),
      y: hor + (rows - hor) * yF + Math.sin(t * .85 + i * 2.1) * .9,
      halo: '#7fd6e2',
      a: i ? .95 : .8,
    }))
    const gulls = [[.22, .12, .8], [.44, .18, .55], [.8, .08, .35]].map(([fx, fy, v], i) => ({
      art: GULL,
      pal: GULLPAL,
      key: 90 + i,
      x: drift(cols, fx, t, v, 3),
      y: rows * fy - 1 + Math.sin(t * .7 + i) * .6,
      a: .8,
    }))

    return [...boats, ...gulls]
  },
}

// Cappuccino, drawn the way the reference does it: a cup seen from above. Saucer, rim, crema, a milk
// heart turning slowly inside it, cocoa dust, beans drifting past, sugar cubes, steam curling up.
const CREAM = '#fffdf8', CREMA = '#faead6'
const SAUCER_A = '#ecd6b6', SAUCER_B = '#ccae8a', CUP_SHADOW = '#96704e'
const COFFEE_A = '#925a30', COFFEE_B = '#542e18'

const cappSize = (cols) => Math.max(.55, cols / 84)

SCENES.cappuccino = {
  cell: (x, y, cols, rows, t) => {
    const s = cappSize(cols)
    const cx = cols * .62, cy = rows * .52
    const saucer = 11.5 * s, rim = 8.6 * s, coffee = 7.3 * s
    const dx = x - cx, dy = y - cy
    const d = Math.hypot(dx, dy)

    // the handle, wrapping round the lower right
    const ang = Math.atan2(dy, dx)
    if (ang > .35 && ang < 1.25 && d > rim + .4 * s && d < rim + 4.4 * s) return { bg: CREAM, fg: '#b08a5e', a: .97 }

    if (d <= saucer) {
      if (Math.abs(d - rim) < 1.1 * s) return { bg: CUP_SHADOW, fg: '#3a2a1a', a: .95 }
      if (d > rim) {
        const k = Math.max(0, Math.min(1, (dx + dy) * .5 / saucer * 1.8 + .5))

        return { bg: k > .5 ? SAUCER_A : SAUCER_B, fg: '#6a5238', a: .95 }
      }
      if (d > coffee) return { bg: CREAM, fg: '#b08a5e', a: .98 }

      // inside the coffee: a single milk heart, turning slowly
      const turn = t * .04, cos = Math.cos(turn), sin = Math.sin(turn)
      const u = (dx / coffee) * cos + (dy / coffee) * sin
      const v = -(dx / coffee) * sin + (dy / coffee) * cos
      const au = Math.abs(u)
      const lobes = (au - .3) ** 2 + (v + .2) ** 2 < .14
      const point = v >= -.2 && au < .56 * (1 - (v + .2) / .82)

      if (lobes || point) return { bg: CREMA, fg: '#7a5432', a: .99 }

      const depth = Math.min(1, d / coffee)

      return { bg: depth > .55 ? COFFEE_B : COFFEE_A, fg: '#2a1a0c', a: .99 }
    }

    // steam: three wisps rising off the cup, drawn as they fade
    for (let wisp = 0; wisp < 3; wisp++) {
      const base = cx + (wisp - 1) * 3.6 * s
      const height = 13 * s
      const k = (cy - 1 * s - y) / height

      if (k < 0 || k > 1) continue
      const wx = base + Math.sin((cy - 1 * s - y) * .42 - t * 1.25 + wisp * 2.1) * (.8 + k * 2.6) * s

      if (Math.abs(x - wx) < .6) return { bg: '#fffcfa', fg: '#c9b7a2', a: .9 * (1 - k) ** 1.1 }
    }

    // cocoa dust
    if (hash(x, y, 91) > .982) return { ch: '.', fg: '#70462a', a: .35 }
    if (hash(x, y, 93) > .994) return { ch: ':', fg: '#70462a', a: .3 }

    // beans drifting past the cup
    for (let i = 0; i < 6; i++) {
      const span = rows + 16 * s
      const bx = cols * (.04 + .92 * hash(i, 96)) + Math.sin(t * .2 + i) * 1.5
      const by = ((hash(i, 97) * span + t * (.32 + hash(i, 98) * .3)) % span) - 8 * s
      const size = .62 + hash(i, 99) * .5
      const angle = hash(i, 100) * 6.28 + t * .14 * (i % 2 ? 1 : -1)
      const rx = 4.3 * size * s, ry = 2.7 * size * s
      const c = Math.cos(angle), sn = Math.sin(angle)
      const u = ((x - bx) * c + (y - by) * sn) / rx
      const v = (-(x - bx) * sn + (y - by) * c) / ry

      if (u * u + v * v <= 1) {
        const crease = Math.abs(v - .28 * Math.sin(u * 3)) < .17

        return { bg: crease ? '#3a2012' : '#8e5830', fg: '#20100a', a: .97 }
      }
    }

    // sugar cubes
    for (let i = 0; i < 4; i++) {
      const edge = Math.max(1, Math.round(2.2 * s))
      const sx = Math.round((hash(i, 101) * cols - t * .22 + cols) % cols)
      const sy = Math.round((hash(i, 102) * rows + t * .26) % rows)

      if (x >= sx && x < sx + edge && y >= sy && y < sy + edge) {
        const edgeCell = x === sx + edge - 1 || y === sy + edge - 1

        return { bg: edgeCell ? '#e6d8c4' : '#fffefa', fg: '#b9a68c', a: .98 }
      }
    }

    return undefined
  },
}

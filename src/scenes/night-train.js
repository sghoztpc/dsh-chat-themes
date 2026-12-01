// Night Train: a lit carriage sliding across a dark landscape. Warm windows, a dark hill line, stars, and
// the train's own glow on the ground. (New theme, second of the two added after the reference set.)
const SKY = '#0b1020'
const HILL = '#1a2338'
const CARRIAGE = '#26314a'
const WINDOW = '#f0b45c'
const STEEL = '#46557a'

SCENES['night-train'] = {
  cell: (x, y, cols, rows, t) => {
    const hill = rows * .72 + Math.sin(x * .09) * 1.7 + Math.sin(x * .021 + 1.3) * 2.4

    // stars above the hills
    if (y < hill - 2) {
      const star = twinkle(x, y, t, '#dfe6f5', .012)

      if (star) return star
    }

    // the hills, then the dark valley under them
    if (Math.abs(y - hill) < .7) return { bg: '#2a3752', fg: SKY, a: .75 }
    if (y > hill && y < rows * .86) return { bg: HILL, fg: SKY, a: .75 }

    // the train: a band that slides left to right and wraps around
    const bandTop = rows * .5, bandBottom = bandTop + 5
    const travel = (t * 2.2) % (cols + 40)
    const trainX = ((cols * .2 + travel) % (cols + 40)) - 20
    const carLen = 14

    if (y >= bandTop && y <= bandBottom) {
      const local = x - trainX

      if (local >= 0 && local <= carLen) {
        // carriage roof line, body, and the wheels below
        if (y === bandTop) return { bg: STEEL, fg: SKY, a: .85 }

        const inWindow = (local - 3) % 5 < 3 && y > bandTop + .6 && y < bandBottom - 1

        if (inWindow) {
          // a lit window, each one a little different, with a warm spill around it
          return { bg: WINDOW, fg: '#4a2f10', a: .78 + .2 * hash(travel, y) }
        }

        return { bg: CARRIAGE, fg: SKY, a: .9 }
      }

      // the glow the train throws ahead of it on the ground
      if (y > bandBottom && x > trainX && x < trainX + carLen + 8) {
        const k = 1 - (x - trainX) / (carLen + 8)

        return { bg: WINDOW, fg: SKY, a: .12 * Math.max(0, k) }
      }
    }

    return undefined
  },
}

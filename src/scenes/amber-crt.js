// Amber CRT: a phosphor monitor idling. Scanlines, a bright sweep that crawls down the tube, a prompt
// block that blinks, and a waveform breathing along the bottom. (canto's "amber-crt" record, drawn with
// the repo's own cell kit: no sprites here, every mark is a cell.)
const TUBE = '#1a1610'
const DIM = '#3a2c14'
const PHOS = '#ffd782'
const HOT = '#ffb000'
const SWEEP = '#8a5f1e'

SCENES['amber-crt'] = {
  cell: (x, y, cols, rows, t) => {
    // the sweep: a band that crawls down the tube, brighter than the rest
    const sweepY = ((t * 5) % (rows + 12)) - 6
    const near = Math.abs(y - sweepY) < 1.5
    const scan = y % 3 === 0

    // the waveform along the bottom third: a line of characters that breathes
    const base = rows * .72
    const wave = Math.sin(x * .34 + t * 2.4) * 1.6 + Math.sin(x * .11 - t * .9) * .8
    if (Math.abs(y - (base + wave)) < .6) {
      return { ch: '1', fg: near ? PHOS : HOT, a: near ? 1 : .7 + .3 * hash(x, y, 3) }
    }

    // the prompt block waiting at the bottom left, blinking twice a second
    const promptY = Math.round(rows * .9)
    if (y === promptY && x === 2) {
      return hash(0, 0, Math.floor(t * 2)) > .45 ? { bg: PHOS, fg: TUBE, a: .9 } : { fg: DIM, a: .6 }
    }
    if (y === promptY && x === 4) return { ch: '>', fg: DIM, a: .8 }

    if (near) return scan ? { bg: SWEEP, fg: TUBE, a: .22 } : { fg: SWEEP, a: .1 }
    if (scan) return { bg: TUBE, fg: DIM, a: .45 }
    if (hash(x, y, Math.floor(t * 1.5)) > .997) return { fg: PHOS, a: .85 } // phosphor flecks

    return undefined
  },
}

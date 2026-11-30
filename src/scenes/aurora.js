// Aurora: three ribbons of light breathing over a snow ridge, stars behind them.
// A sample scene written for DeepSeek Harness, in the same shape as the scenes in upstream/scenes/.
// Each ribbon is a band whose height comes from a slow sine along the width; the light falls off above
// and below it, so the ribbons hang like curtains. Green on the left, violet on the right, one sheet.

const AURORA_HIGH = '#7ff0b4';
const AURORA_LOW = '#a678e8';
const SNOW = '#cfe4f5';

// [phase, speed, half height as a share of the screen, strength]
const RIBBON = [
  [0, 1.0, .26, .85],
  [2.4, 1.5, .21, .62],
  [4.3, .7, .16, .5],
];

SCENES.aurora = {
  cell: (x, y, cols, rows, t) => {
    const ridge = rows * (.80 + .04 * Math.sin(x * .06) + .03 * Math.sin(x * .23 + 1.2));

    // Snow: a bright crust along the ridge, a colder body under it.
    if (y >= ridge) {
      const near = y - ridge < 1.4;
      if (!near && hash(x, y, 55) > .34) return;
      return { ch: near ? '*' : glyph(".:,'", x, y, 0), fg: SNOW, a: near ? .65 : .16 + .18 * hash(x, y, 56) };
    }

    // The ribbons: the strongest one at this cell wins, so they read as layers of the same light.
    // Each column gets its own streak, which is what breaks the sheet into hanging strands.
    const streak = .3 + .7 * (.5 + .5 * Math.sin(x * .7 + t * .8 + hash(x, 2) * 7));
    let best;
    for (const [phase, speed, spread, strength] of RIBBON) {
      const base = rows * (.16 + .07 * Math.sin(x * .05 + t * speed * .5 + phase))
        + rows * .02 * Math.sin(x * .17 - t * speed * .3 + phase * 2);
      const d = (y - base) / (rows * spread);
      const a = Math.exp(-d * d * 1.3) * strength * streak * (.75 + .25 * Math.sin(t * 1.2 + x * .3 + phase * 3));
      if (a > (best?.a ?? .05)) best = { a, phase };
    }
    if (best) {
      const hue = Math.min(1, Math.max(0, (x / cols) * .95 + best.phase * .06));
      const ink = hex(mix(rgb(AURORA_HIGH), rgb(AURORA_LOW), hue));
      // The core of a ribbon is solid light over the dark sky, the fringe turns into hanging
      // characters, and the tail is a faint rain of dots, so the sheet has no hard edge.
      if (best.a > .3) return { bg: ink, fg: '#08131c', ch: hash(x, y, 63) < .3 ? '|' : undefined, a: Math.min(.82, .12 + best.a * 1.05) };
      if (best.a > .12) return { bg: ink, fg: '#08131c', ch: '|', a: Math.min(.4, best.a * 1.6) };
      return { ch: hash(x, y, 61) < .5 ? '|' : ':', fg: ink, a: Math.min(.4, .02 + best.a * 1.4) };
    }

    // Stars, sparse, only in the upper sky.
    if (y < rows * .42 && hash(x, y, 31) < .014) return twinkle(x, y, t * .8, '#cfe0f2', .014);
  },
};

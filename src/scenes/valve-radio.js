// Valve Radio: an old radio on a wood floor, its needle drifting along the dial, the level meters pulsing
// to the right of it, a warm lamp behind. A sample scene written for DeepSeek Harness, in the same shape
// as the scenes in upstream/scenes/: solid tiles for the cabinet, field sprites for the meters.

// 15 wide, 10 tall. The dial row is generated per frame so the needle can slide along it.
const CABINET = [
  'TTTTTTTTTTTTTTT',
  'LFFFFFFFFFFFFFL',
  'LFFDDDDDDDDDFFL',
  'LFFDDDDDDDDDFFL',
  'LFFFFFFFFFFFFFL',
  'LFFGGGGGGGGGFFL',
  'LFFGGGGGGGGGFFL',
  'LFFFFFFFFFFFFFL',
  'LBBBBBBBBBBBBBL',
  '..SS.......SS..',
];
// The needle is three cells wide and slides across the nine-cell window.
const dial = (at) => CABINET.map((row, y) => (y === 3
  ? `LFF${'D'.repeat(at)}NNN${'D'.repeat(6 - at)}FFL`
  : row));
const DIALS = [0, 1, 2, 3, 4, 5, 6].map(dial);

const RADIO_PAL = {
  T: { bg: '#4a3526', fg: '#1a120c', a: .95 },
  L: { bg: '#2b1f16', fg: '#0e0906', a: .95 },
  F: { bg: '#3a2a1e', fg: '#150e08', a: .95 },
  D: { bg: '#8a6a34', fg: '#2a1c0c', a: .9 },
  N: { bg: '#f2c169', fg: '#4a2a08', a: .98 },
  G: { bg: '#120d09', fg: '#2e2318', a: .95 },
  B: { bg: '#241a13', fg: '#0b0705', a: .95 },
  S: { bg: '#2b1f16', fg: '#0e0906', a: .9 },
};

const FLOOR = .80; // where the wall meets the floor, as a share of the height
const METERS = { w: 6, h: 6 };

SCENES['valve-radio'] = {
  cell: (x, y, cols, rows, t) => {
    const floor = Math.round(rows * FLOOR);

    // Wood below: a seam every three rows, grain in between, and one slow highlight across it.
    if (y >= floor) {
      if ((y - floor) % 3 === 0) return { ch: '-', fg: '#6a4526', a: .32 };
      const sheen = .5 + .5 * Math.sin((y - floor) * .6 - t * .25 + x * .01);
      if (hash(x, y, 71) > .62) return { ch: glyph(".,'", x, y, 0), fg: '#4a2c18', a: .14 + .18 * hash(x, y, 72) };
      if (sheen > .86 && hash(x, y, 73) < .3) return { ch: ':', fg: '#c08a4a', a: .1 };

      return;
    }

    // Wall above: striped paper, brighter around the lamp in the upper left.
    const lamp = Math.exp(-((x / cols - .2) ** 2 + (y / rows - .3) ** 2) * 7);
    if (hash(x, y, 74) < .12 + lamp * .5) {
      return { ch: glyph('.:,', x, y, t * .1), fg: hex(mix(rgb('#3a2a1e'), rgb('#c08a4a'), lamp * .75)), a: .06 + .26 * lamp + .08 * hash(x, y, 75) };
    }
  },
  sprites: (cols, rows, t) => {
    const floor = Math.round(rows * FLOOR);
    const rx = Math.round(cols * .18); // the cabinet's left edge, in cells
    const ry = floor - CABINET.length; // (standing on the floor)

    return [
      // The lamp behind the cabinet: one soft, screen-blended glow.
      { w: METERS.w, h: METERS.h, key: 90, x: rx - 5, y: ry - 4, field: () => undefined, a: 0,
        glow: { r: 12, color: '#e8894a', a: .2 + .05 * Math.sin(t * .9) } },
      { art: frame(DIALS, t, .8), pal: RADIO_PAL, key: 91, x: rx, y: ry, a: 1, shadow: '#080504' },
      // Six meters, each a column of solid bars with one empty cell between them, on a thin shelf.
      {
        w: METERS.w * 2 - 1, h: METERS.h + 1, key: 92, x: rx + 17, y: ry + 4, a: .95,
        field: (gx, gy) => {
          // (the bottom row is the shelf the meters stand on, so it runs unbroken)
          if (gy === METERS.h) return { c: { bg: '#2b1f16', fg: '#120c08', a: .95 } }
          if (gx % 2) return
          const level = 2 + Math.round(3 * (.5 + .5 * Math.sin(t * 2.3 - (gx / 2) * .85 + hash(gx, 3) * 2.2)))
          if (gy < METERS.h - level) return
          return { c: { bg: gy === METERS.h - level ? '#c88a44' : '#7a4a1e', fg: '#f2b65a', a: .92 } }
        },
      },
    ];
  },
};

// Ha Long Bay: limestone karsts stacked in three depths of mist, a junk boat crossing the water.
// A sample scene written for DeepSeek Harness, in the same shape as the scenes in upstream/scenes/:
//   cell(x, y, cols, rows, t) -> a cell or nothing, sprites(cols, rows, t) -> things drawn as ASCII art.
// The rock is drawn as filled tiles, not as characters, so a layer reads as a silhouette; each layer is
// paler the further away it is, the way the bay turns grey-blue with distance.

// Towers, not a random skyline: each one is [centre, half width, top], as shares of the screen.
// The far row is higher and paler, the near row lower and darker, so the peaks of the far row show
// above the near one the way they do in the bay.
const TOWERS = [
  // far, pale
  [[.06, .05, .40], [.21, .075, .31], [.37, .055, .43], [.53, .085, .28], [.70, .05, .41], [.86, .08, .33]],
  // near, dark
  [[.14, .10, .55], [.32, .07, .62], [.61, .11, .50], [.84, .09, .58]],
];
// far to near: [rock, its lit top edge]
const KARST_INK = [['#2f6d7c', '#9ad2dc'], ['#0b2b35', '#2f6b78']];

// A junk: a battened sail, a dark hull, and the water it sits in.
const BOAT = [
  '...H......',
  '..SH......',
  '.SSH......',
  'SSSH......',
  'BBBBBBBB..',
  'WWWWWWWWWW',
];
const BOAT_PAL = {
  H: { bg: '#3a2418', fg: '#f4e4c0', a: .9 },
  S: { bg: '#f0e2c4', fg: '#4a3a28', a: .92 },
  B: { bg: '#8a5a2e', fg: '#2a1a0c', a: .95 },
  W: { bg: '#14424f', fg: '#7fb8c4', a: .8 },
};

SCENES['ha-long'] = {
  cell: (x, y, cols, rows, t) => {
    const horizon = rows * .70;

    // The water, worked out first: the rock in front of it wins above, and this is where a tower's
    // reflection would be. A drifting run of ripples, brightest right under the horizon.
    if (y > horizon) {
      const deep = (y - horizon) / Math.max(1, rows - horizon);
      const wave = hash(Math.floor(x + t * 1.7), y, 4);
      if (wave > .58) return deep < .3 ? { ch: '.', fg: '#8fcad6', a: .26 } : undefined;
      return { ch: glyph('~-=_', x, y, t * .4), fg: wave < .2 ? '#a8dbe4' : '#4d94a6', a: .22 + .36 * (1 - deep) };
    }

    // The rock: far row first, near row last, so the nearest tower is the one that shows. A tower
    // rises out of the water and stops there: below the horizon it is a reflection, not stone.
    let rock;
    if (y <= horizon) {
      for (let i = 0; i < TOWERS.length; i++) {
        for (const [c, w, top] of TOWERS[i]) {
          if (Math.abs(x + .5 - c * cols) > w * cols) continue;
          // (the crest is ragged: a limestone tower does not have a level top)
          const edge = Math.round((top + (hash(x, i, 9) - .5) * .05) * rows);
          if (y < edge) continue;
          const [ink, lit] = KARST_INK[i];
          rock = y === edge
            ? { bg: ink, fg: lit, a: .95 }
            : { bg: ink, fg: ink, a: i ? .92 : .8 };
        }
      }
    }
    if (rock) return rock;

    // Mist lying between the layers, and a brighter band right above the water.
    const band = Math.exp(-((y / rows - .62) ** 2) * 26);
    if (hash(x, y, 41) < .1 + band * .5) return { ch: band > .5 ? '-' : ':', fg: KARST_INK[0][1], a: .07 + band * .22 };

    // The sky, with a few stars high above the rock line.
    if (y < rows * .34 && hash(x, y, 31) < .018) return twinkle(x, y, t, '#d5e6ef', .018);
  },
  sprites: (cols, rows, t) => [{
    art: BOAT,
    pal: BOAT_PAL,
    key: 7,
    x: drift(cols, .12, t, .55, 12),
    y: Math.round(rows * .70) - 4,
    a: .95,
  }],
};

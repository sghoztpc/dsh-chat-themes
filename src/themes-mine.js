// The four sample themes written for DeepSeek Harness. They use upstream's own `live()` helper, so a
// sample is shaped exactly like the twelve wallpapers in themes.js: a palette, a sky and one scene.
//   themes.js  -> 12 wallpapers + 5 colour themes
//   this file  -> 4 more wallpapers, scenes in src/scenes/

THEMES.push(
  live('ha-long', 'Ha Long', 'Limestone karsts in the mist, a junk boat drifting',
    ['#0c2028', '#e3efee', '#e8b779'], 'linear-gradient(#08141f 0%, #123a44 45%, #0b2733 72%, #071a22 100%)',
    'rgba(12, 32, 40, .6)', 'rgba(232, 183, 121, .3)'),
  live('aurora', 'Aurora', 'A green curtain breathing over a snow ridge',
    ['#080f18', '#e2ecf7', '#7ce0b0'], 'linear-gradient(#050a10 0%, #0a1a26 40%, #081420 70%, #050a10 100%)',
    'rgba(8, 15, 24, .6)', 'rgba(124, 224, 176, .3)'),
  live('valve-radio', 'Valve Radio', 'A warm old radio, its needle drifting, the bars pulsing',
    ['#1a1410', '#f3e7d6', '#e8a35a'], 'radial-gradient(110% 90% at 22% 28%, #2f231a, #1a1410 60%, #100c09)',
    'rgba(26, 20, 16, .65)', 'rgba(232, 163, 90, .28)'),
  live('paper-boats', 'Paper Boats', 'Folded paper boats drifting out on a dusk harbour',
    ['#07313a', '#e9f4f2', '#e8a13c'], 'radial-gradient(120% 90% at 72% 12%, #1b4a5e, #0a2e3c 55%, #05232c)',
    'rgba(7, 49, 58, .6)', 'rgba(232, 161, 60, .3)'),
  live('amber-crt', 'Amber CRT', 'A phosphor monitor idling: scanlines, a sweep, a blinking prompt',
    ['#1a1610', '#ffd782', '#ffb000'], 'radial-gradient(120% 100% at 50% 40%, #241d12, #1a1610 60%, #120f0a)',
    'rgba(26, 22, 16, .66)', 'rgba(255, 176, 0, .28)'),
  live('tokyo-rain', 'Tokyo Rain', 'A night skyline in the rain, two neon signs glowing',
    ['#12131c', '#c0caf5', '#7aa2f7'], 'linear-gradient(#0a0b12, #14161f 45%, #1b1d2b)',
    'rgba(18, 19, 28, .66)', 'rgba(122, 162, 247, .3)'),
  live('cappuccino', 'Cappuccino', 'A cup of coffee on a warm ruled page, steam curling up',
    ['#fff7eb', '#3a2214', '#b5733c'], 'radial-gradient(120% 100% at 30% 20%, #fffdf7, #fbf0dd 60%, #f3e6cf)',
    'rgba(255, 247, 235, .62)', 'rgba(181, 115, 60, .28)'),
  live('e-ink-study', 'E-Ink Study', 'Text on warm paper, red pencil in the margin, a page that redraws',
    ['#f2ece1', '#2c221e', '#b0463c'], 'radial-gradient(120% 100% at 40% 10%, #f7f2e8, #efe7d8 65%, #e6dccb)',
    'rgba(242, 236, 225, .66)', 'rgba(176, 70, 60, .26)'),
  live('catppuccin-mocha', 'Catppuccin Mocha', 'A warm violet night: soft mauve waves, sparks drifting up',
    ['#181825', '#cdd6f4', '#cba6f7'], 'radial-gradient(120% 100% at 50% 0%, #2a2438, #181825 60%, #11111b)',
    'rgba(24, 24, 37, .68)', 'rgba(203, 166, 247, .3)'),
  live('rose-pine-sakura', 'Rosé Pine Sakura', 'Petals falling past a bare branch, a low moon behind it',
    ['#232136', '#e0def4', '#ea9a97'], 'linear-gradient(#1b1a2b, #232136 55%, #2c2841)',
    'rgba(35, 33, 54, .66)', 'rgba(234, 154, 151, .3)'),
);

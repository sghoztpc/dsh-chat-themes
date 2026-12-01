// The DeepSeek Harness adapter: the only file with anything site-specific, in the place of upstream's
// sites.js (which speaks to claude.ai, chatgpt.com and gemini.google.com).
//   sidebar   selector of the sidebar (shape-checked in engine.js sidebar(), so a guess is safe)
//   composer  selector of the prompt box: the wallpaper dims around its column and the box gets glass
//   hide      the page's own opaque root
//   halo      message text, given a soft outline so it reads over a wallpaper
//   vars(c)   the site's own colour variables; the harness takes colours through ctx.theme instead
//   mode(m)   the harness owns light/dark, so this does nothing
// The scene kit (core.js paletteOf) does the colour maths, so a theme keeps upstream's look exactly.

const SITE = {
  id: 'dsh',
  sidebar: 'nav, aside, [class*=sidebar]',
  composer: 'textarea',
  hide: 'body',
  halo: '[class*=markdown], [class*=message]',
  vars: () => [],
  fonts: [],
  mode: () => {},
};

// One still frame instead of a moving wallpaper, when the person asked for less motion.
const calm = () => root.dataset.reduceMotion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;

// The attribute client.js puts on <html> for the length of a switch: it turns the colour fade on.
const WIPE_ATTR = 'data-theme-wipe';
// A little shorter than the circle, so the fade has already finished when the wipe takes it away.
const FADE_MS = 700;

const rgba = (h, a) => `rgba(${rgb(h).map(v => Math.round(v * 255)).join(', ')}, ${a})`;

// The CSS a wallpaper needs in the page. No url(), @import or backslashes: the same rules as upstream.
// --wall-sky, --wall-glass, --wall-rim and --wall-halo come from the theme's own vars, set by client.js.
const pageCss = t => `
::selection { background: ${t.accent}; color: ${t.bg}; }
::-webkit-scrollbar { width: 9px; height: 9px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: ${t.accent}66; border-radius: 9px; }
${t.wallpaper ? `
html { background: var(--wall-sky) fixed !important; }
${SITE.hide} { background: transparent !important; }
${SITE.halo} { text-shadow: 0 0 3px var(--wall-halo), 0 0 6px var(--wall-halo), 0 0 10px var(--wall-halo); }
${SITE.composer} { background: var(--wall-glass) !important; backdrop-filter: blur(6px); }
[data-wt-clear] { background: transparent !important; background-image: none !important; }
[data-wt-glass] { background: transparent !important; }
[data-wt-glass=root] {
  background: var(--wall-glass) !important; border-right: 1px solid var(--wall-rim) !important;
  backdrop-filter: blur(16px) saturate(1.3); -webkit-backdrop-filter: blur(16px) saturate(1.3);
}
/* While a theme switch is in flight the tokens change in one go, which flips every surface in a single
   frame. This is the only reason the app looked like it switched before the wallpaper did: for the ~0.7 s
   the attribute is on <html>, colours travel to the new theme instead of jumping to it. */
html[${WIPE_ATTR}] *, html[${WIPE_ATTR}] *::before, html[${WIPE_ATTR}] *::after {
  transition: background-color ${FADE_MS}ms ease, color ${FADE_MS}ms ease,
    border-color ${FADE_MS}ms ease, outline-color ${FADE_MS}ms ease,
    fill ${FADE_MS}ms ease, stroke ${FADE_MS}ms ease,
    transform 150ms ease, opacity 150ms ease !important;
}
` : ''}`;

/**
 * The theme as harness colour tokens, for ctx.theme.overrideTokens (which wants { light, dark }).
 * The colours are upstream's own palette, so a theme looks here the way it looks in the repo;
 * with a wallpaper on, the big surfaces turn see-through so the scene shows behind them, and
 * menus and dialogs stay solid so text on them stays readable.
 */
const buildTokens = (t, { wallpaper = true } = {}) => {
  const p = paletteOf(t), light = luma(rgb(p.bg)) > .5, toward = light ? '#000000' : '#ffffff';
  const see = (hexed, a) => (wallpaper ? rgba(hexed, a) : hexed);
  const up = k => mix(rgb(p.s3), rgb(toward), k);
  const value = {
    '--dsw-alias-bg-base': see(p.bg, .35),
    '--dsw-alias-bg-layer-1': see(p.s1, .8),
    '--dsw-alias-bg-layer-2': p.s2,
    '--dsw-alias-bg-layer-3': p.s3,
    '--dsw-alias-bg-module-platform': see(p.s1, .85),
    '--dsw-alias-bg-overlay': p.s2,
    '--dsw-alias-border-l1': p.line,
    '--dsw-alias-border-l2': hex(mix(rgb(p.s3), rgb(p.line), .5)),
    '--dsw-alias-border-l3': hex(up(.12)),
    '--dsw-alias-border-l4': hex(up(.28)),
    '--dsw-alias-brand-primary': p.accent,
    '--dsw-alias-button-info-fill': p.accent,
    '--dsw-alias-button-info-hover': p.hover,
    '--dsw-alias-label-primary': p.text,
    '--dsw-alias-label-secondary': p.second,
    '--dsw-alias-label-tertiary': p.muted,
    '--dsw-alias-label-caption': p.muted,
    '--dsw-alias-label-dimmed': hex(mix(rgb(p.text), rgb(p.bg), .72)),
    '--dsw-alias-markdown-inline-code': p.s3,
    '--dsw-alias-state-business-primary': p.accent,
    '--dsw-alias-state-business-tertiary': p.tint,
    '--dsw-alias-interactive-bg-hover': see(hex(up(.05)), .85),
    '--dsw-alias-interactive-bg-hover-solid': hex(up(.07)),
    '--dsw-alias-interactive-bg-hover-accent': p.tint,
    '--dsw-alias-interactive-bg-active': see(hex(up(.1)), .9),
    '--dsw-specific-sidebar-fill': see(p.bg, .3),
    '--dsw-specific-sidebar-nav-item-active': hex(up(.11)),
    '--dsw-specific-sidebar-nav-item-active-accent': hex(mix(rgb(p.bg), rgb(p.accent), .14)),
    '--dsw-specific-sidebar-nav-item-hover': hex(up(.07)),
    '--dsw-specific-bubble': hex(mix(rgb(p.bg), rgb(p.accent), .12)),
    '--dsw-specific-bubble-highlight': hex(mix(rgb(p.bg), rgb(p.accent), .22)),
    '--dsw-static-deepseek-500': p.accent,
    '--dsw-static-deepseek-450': p.accent,
    '--dsw-static-deepseek-200': hex(mix(rgb(p.bg), rgb(p.accent), .4)),
  };

  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, { light: v, dark: v }]));
};

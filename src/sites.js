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
/* The theme reveal. The browser snapshots the old window and clips the new one to a growing circle
   (see revealTo in client.js), so every panel changes with it. The old default cross-fade is switched
   off and the new snapshot is put on top, which is what makes the circle the only motion. */
::view-transition-group(root) { animation: none; }
::view-transition { pointer-events: none; }
::view-transition-old(root), ::view-transition-new(root) { animation: none; mix-blend-mode: normal; }
::view-transition-old(root) { z-index: 1; }
::view-transition-new(root) { z-index: 2; }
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
  // (p.on is upstream's threshold pick off the gamma luma, which is not a contrast measure: for a dark
  // text colour it picks black on black-brown, 1.7:1. Contrast needs the linearised luminance, and the
  // better of the two ends is the one to take -- a mid-tone accent has no comfortable end at all.)
  const relLuma = (hexed) => {
    const [r, g, b] = rgb(hexed).map((v) => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));

    return .2126 * r + .7152 * g + .0722 * b;
  };
  const onColor = (hexed) => {
    const l = relLuma(hexed);

    return 1.05 / (l + .05) >= (l + .05) / .05 ? '#ffffff' : '#000000';
  };
  // (the app puts label-primary-inverted inside button-contrast-fill, which is painted with p.text, so
  // that label has to read on the text colour -- not on the accent the way p.on does)
  const onText = onColor(p.text);
  // (a semantic hue pulled toward the theme's accent: an error still reads as an error, but it belongs to
  // the palette instead of being the app's own red on every theme. canto does this with
  // color-mix(in oklch, var(--accent) 25%, #c5283d); sRGB mixing is what the scene kit has.)
  const hue = (hexed, k) => mix(rgb(p.accent), rgb(hexed), k);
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
    '--dsw-static-deepseek-200': hex(mix(rgb(p.bg), rgb(p.accent), .4)),
    // (500 and the rest of the brand ramp come from the ramp below)
    // The rest of the interface. The shipped CSS declares 182 --dsw-* names; the 33 above were the ones
    // the theme registry lists, so everything else below kept the app's own dark values: the menu, the
    // settings and usage cards, the New Session button, tooltips, elevation strokes and scrollbars never
    // followed a theme at all. Same palette, spelled in the names those components actually use.
    '--dsw-alias-bg-skeleton': p.s2,
    '--dsw-alias-bg-mask-1': rgba(p.bg, .55),
    '--dsw-alias-bg-document-preview': p.s2,
    '--dsw-alias-card-fill': p.s2,
    '--dsw-alias-card-fill-hover': p.s3,
    '--dsw-alias-card-tile-fill': p.s3,
    '--dsw-alias-settings-card-fill': p.s2,
    '--dsw-alias-settings-card-stroke': p.line,
    '--dsw-alias-markdown-code-block': p.s2,
    '--dsw-alias-tooltip-bg': p.s3,
    '--dsw-alias-menu-icon': p.second,
    '--dsw-alias-link': p.accent,
    '--dsw-alias-trajectory-accent': p.accent,
    '--dsw-specific-menu': p.s2,
    '--dsw-specific-input-major': p.s2,
    '--dsw-specific-sidebar-glass-fill': see(p.s1, .55),
    '--dsw-specific-sidebar-glass-hover': see(p.s3, .8),
    '--dsw-alias-button-primary-fill': p.accent,
    '--dsw-alias-button-primary-hover': p.hover,
    '--dsw-alias-button-elevated-fill': p.s2,
    '--dsw-alias-button-floating-fill': p.s2,
    '--dsw-alias-button-floating-hover': p.s3,
    '--dsw-alias-button-contrast-fill': p.text,
    '--dsw-alias-button-ghost-active-fill': see(hex(up(.1)), .9),
    '--dsw-alias-button-ghost-active-border': p.line,
    '--dsw-alias-label-primary-inverted': onText,
    '--dsw-alias-label-on-color': onColor(p.accent),
    '--dsw-alias-label-primary-foreground': p.text,
    '--dsw-alias-label-primary-dimmed': hex(mix(rgb(p.text), rgb(p.bg), .35)),
    '--dsw-alias-label-shimmer': p.second,
    '--dsw-alias-label-deep-diving': p.second,
    '--dsw-alias-hovercard-label-primary': p.text,
    '--dsw-alias-hovercard-label-secondary': p.second,
    '--dsw-alias-hovercard-label-tertiary': p.muted,
    '--dsw-alias-border-selected': p.accent,
    '--dsw-alias-border-l2-darkmode-thin': p.line,
    // (--dsw-elevation-* are box-shadow strings in the shipped CSS, not colours: overriding them with
    // one would make the shadow declaration invalid. Only the stroke colour inside the shadow is a
    // colour, and re-tinting it is what makes a card's rim follow the theme.)
    '--dsw-elevation-stroke-color': p.line,
    '--dsw-alias-scrollbar-bg-l1': p.s1,
    '--dsw-alias-scrollbar-bg-l2': p.s2,
    '--dsw-alias-scrollbar-hover-l2': p.s3,
    // the layer family the app actually paints with (bg-l1 / bg-l2 sit next to layer-1..3)
    '--dsw-alias-bg-l1': p.s1,
    '--dsw-alias-bg-l2': p.s2,
    '--dsw-alias-bg-layer-4': p.s3,
    '--dsw-alias-bg-elevated': p.s3,
    '--dsw-alias-bg-multi-select': p.tint,
    '--dsw-alias-bg-document-selection': rgba(p.accent, .25),
    '--dsw-alias-bg-mask-2': rgba(p.bg, .7),
    '--dsw-alias-bg-mask-3': rgba(p.bg, .82),
    '--dsw-alias-toast-bg': p.s3,
    '--dsw-alias-toast-label': p.text,
    '--dsw-alias-toast-action': p.accent,
    '--dsw-alias-tooltip-label': p.text,
    '--dsw-alias-tooltip-key-bg': p.s2,
    '--dsw-alias-hovercard-bg': p.s2,
    '--dsw-alias-menu-group-header-fill': p.s1,
    '--dsw-alias-onboarding-card-fill': p.s2,
    '--dsw-alias-turn-trigger-bg-hover': p.s3,
    '--dsw-specific-sidebar-tint': p.tint,
    '--dsw-specific-login-input': p.s2,
    '--dsw-specific-sidebar-glass-collapsed-fill': see(p.s1, .55),
    '--dsw-specific-sidebar-glass-collapsed-hover': see(p.s3, .8),
    // The popover surface the account menu and the slash-command list are painted with
    // (--dsw-specific-menu: var(--dsw-menu-surface-fill)), and it is neither an alias nor a specific.
    '--dsw-menu-surface-fill': p.s3,
    // The composer and toolbar buttons are painted from literals, not from the ramps -- the attach
    // button is #54555780, which is why the + stayed a dark grey circle on a light theme no matter
    // which theme was on. Anything with a literal value has to be named here.
    '--dsw-alias-button-tool-bar-fill': see(hex(up(.12)), .55),
    '--dsw-alias-button-tool-bar-hover': see(hex(up(.18)), .8),
    '--dsw-alias-button-tool-bar-fill-invisible': 'transparent',
    '--dsw-alias-button-ghost-active-hover': see(hex(up(.16)), .9),
    '--dsw-alias-button-primary-dimmed': see(p.accent, .55),
    // (the drop and photo masks are literals too: #ffffffb3 and a white wash, which would glare on a
    // dark theme)
    '--dsw-alias-bg-mask-drop': rgba(p.bg, .7),
    '--dsw-alias-bg-mask-photo': rgba(p.bg, .62),
    // Everything else the app paints that is a literal rather than a ramp step: the state colours (as
    // canto derives them, a hue pulled toward the theme's accent so an error still reads as an error but
    // belongs to the palette), diffs, JSON tree syntax, charts, illustrations, markdown chrome, the
    // onboarding surfaces and the odds and ends. Nothing is left on the app's own colours.
    '--dsw-alias-state-error-primary': hex(hue('#c5283d', .72)),
    '--dsw-alias-state-error-secondary': hex(hue('#c5283d', .48)),
    '--dsw-alias-state-success-primary': hex(hue('#3fa66b', .72)),
    '--dsw-alias-state-success-secondary': hex(hue('#3fa66b', .48)),
    '--dsw-alias-state-success-tertiary': rgba(hex(hue('#3fa66b', .72)), .2),
    '--dsw-alias-state-warn-primary': hex(hue('#b26b00', .72)),
    '--dsw-alias-state-warn-secondary': hex(hue('#b26b00', .48)),
    '--dsw-alias-state-warn-tertiary': rgba(hex(hue('#b26b00', .72)), .2),
    '--dsw-alias-state-warn-label': p.text,
    '--dsw-alias-state-idle-primary': p.muted,
    '--dsw-alias-state-done-primary': hex(hue('#3fa66b', .72)),
    '--dsw-alias-hovercard-state-done': hex(hue('#3fa66b', .72)),
    '--dsw-alias-hovercard-state-error': hex(hue('#c5283d', .72)),
    '--dsw-alias-interactive-bg-hover-danger': rgba(hex(hue('#c5283d', .72)), .16),
    '--dsw-alias-file-diff-added-bg': rgba(hex(hue('#3fa66b', .72)), .16),
    '--dsw-alias-file-diff-added-gutter': hex(hue('#3fa66b', .72)),
    '--dsw-alias-file-diff-added-marker': hex(hue('#3fa66b', .72)),
    '--dsw-alias-file-diff-deleted-bg': rgba(hex(hue('#c5283d', .72)), .16),
    '--dsw-alias-file-diff-deleted-gutter': hex(hue('#c5283d', .72)),
    '--dsw-alias-file-diff-deleted-marker': hex(hue('#c5283d', .72)),
    '--dsw-alias-code-diff-added': rgba(hex(hue('#3fa66b', .72)), .16),
    '--dsw-alias-code-diff-deleted': rgba(hex(hue('#c5283d', .72)), .16),
    '--dsw-specific-file-upload-track': see(p.s2, .8),
    '--dsw-alias-json-tree-keyword': p.accent,
    '--dsw-alias-json-tree-string': hex(hue('#3fa66b', .58)),
    '--dsw-alias-json-tree-number': hex(hue('#b26b00', .58)),
    '--dsw-alias-json-tree-property': p.text,
    '--dsw-alias-json-tree-punctuation': p.muted,
    '--dsw-alias-json-tree-icon': p.second,
    '--dsw-alias-json-tree-hover': see(p.s3, .8),
    '--dsw-alias-chart-messages': p.accent,
    '--dsw-alias-chart-system': p.second,
    '--dsw-alias-chart-tools': p.muted,
    '--dsw-alias-illustration-background': p.s1,
    '--dsw-alias-illustration-backing': p.s2,
    '--dsw-alias-illustration-inset': p.s3,
    '--dsw-alias-illustration-surface': p.s2,
    '--dsw-alias-illustration-detail': p.accent,
    '--dsw-alias-illustration-shadow': rgba(p.bg, .5),
    '--dsw-alias-markdown-code-block-banner': p.s3,
    '--dsw-alias-markdown-code-segment-selected': p.tint,
    '--dsw-alias-markdown-code-segment-unselected': p.s2,
    '--dsw-alias-markdown-placeholder': p.muted,
    '--dsw-alias-markdown-tag': p.accent,
    '--dsw-alias-label-quaternary': p.muted,
    '--dsw-alias-label-primary-bluish': p.text,
    '--dsw-alias-label-document-preview': p.second,
    '--dsw-alias-label-deep-diving-shimmer': p.second,
    '--dsw-alias-label-error': hex(hue('#c5283d', .72)),
    '--dsw-alias-brand-primary-invert': p.text,
    '--dsw-alias-brand-text': p.text,
    '--dsw-alias-brand-primary-new-colorprimary-new-color': p.accent,
    '--dsw-alias-fill-l1': p.s1,
    '--dsw-alias-fill-l2': p.s2,
    '--dsw-alias-fill-tsp-secondary': see(p.s3, .5),
    '--dsw-alias-border-inverted': 'transparent',
    '--dsw-alias-border-inverted2': 'transparent',
    '--dsw-alias-border-selected': p.accent,
    '--dsw-alias-switch-thumb': p.text,
    '--dsw-specific-selector': p.s2,
    '--dsw-specific-tip': p.s3,
    '--dsw-specific-guide-hero': p.s2,
    '--dsw-alias-switch-thumb': p.text,
    '--dsw-alias-scrollbar-hover-l1': p.s3,
    '--dsw-alias-turn-trigger-bg': p.s2,
    '--dsw-alias-hovercard-bg': p.s2,
    '--dsw-alias-onboarding-accent': p.accent,
    '--dsw-alias-onboarding-checkbox-border': p.line,
    '--dsw-alias-onboarding-secondary-fill': p.s2,
    '--dsw-specific-sidebar-right-flash': p.accent,
    '--dsw-specific-sidebar-wash-top': 'transparent',
    '--dsw-specific-sidebar-wash-bottom': 'transparent',
    '--dsw-specific-sidebar-wash-top-clear': 'transparent',
    '--dsw-specific-sidebar-wash-bottom-clear': 'transparent',
  };

  // The primitives every alias is spelled with. The app defines --dsw-alias-bg-base as
  // var(--dsw-static-neutral-bluish-00) and --dsw-alias-label-primary as ...-1000, so owning the ramp
  // owns every surface the explicit list can miss: the account menu, and the names built at runtime
  // (--dsw-chart-*, --dsw-json-tree-*, --dsw-file-diff-*) that no list can ever enumerate. Same idea as
  // canto's own palette (public/styles.css): one set of colours at the root, every component derives
  // from it, so nothing can be left on the app's own colours.
  const BLUISH = ['00', '50', '55', '60', '75', '90', '100', '150', '200', '300', '310', '400', '500', '600', '700', '750', '800', '850', '875', '900', '950', '1000'];
  const NEUTRAL = ['00', '50', '100', '150', '200', '250', '300', '400', '500', '550', '600', '700', '800', '850', '900', '1000'];
  const BRAND = ['50', '100', '200', '300', '400', '450', '500', '600', '700', '800', '900'];
  const ramp = (steps, at) => Object.fromEntries(steps.map((step) => [`${step}`, at(Number(step))]));
  const grey = (n) => hex(mix(rgb(p.bg), rgb(p.text), Math.min(1, n / 1000)));
  // (the brand ramp reads as a tint of the accent near the canvas up to the accent at 500, then as a
  // deeper shade of the same hue -- not toward the text colour, which would wash the hue out entirely
  // in a dark theme)
  const brand = (n) => hex(n <= 500
    ? mix(rgb(p.bg), rgb(p.accent), n / 500)
    : mix(rgb(p.accent), [0, 0, 0], ((n - 500) / 400) * .75));
  const primitives = Object.fromEntries([
    ...Object.entries(ramp(BLUISH, grey)).map(([step, colour]) => [`--dsw-static-neutral-bluish-${step}`, colour]),
    ...Object.entries(ramp(NEUTRAL, grey)).map(([step, colour]) => [`--dsw-static-neutral-${step}`, colour]),
    ...Object.entries(ramp(BRAND, brand)).map(([step, colour]) => [`--dsw-static-deepseek-${step}`, colour]),
  ])

  return Object.fromEntries(Object.entries({ ...value, ...primitives }).map(([k, v]) => [k, { light: v, dark: v }]));
};

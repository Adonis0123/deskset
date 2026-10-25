// The Panel page's styles. The design tokens and pageStyles() are copied from sideby src/panel/page-styles.ts
// (sideby ADR-0006: the Kit starts as a copy), so a Portal's theme lands on the same CSS variables; the rules below
// them are deskset's.
import { type ResolvedTheme, resolveTheme } from './theme.ts'

// Colors defined from other tokens; repeated in both schemes so they follow that scheme's base colors.
const DERIVED_COLORS = `
  --primary-border: var(--primary); --primary-hover-border: var(--primary-hover); --btn-text: var(--text);
  --btn-hover-border: var(--border-strong); --btn-hover-text: var(--text); --check: var(--primary);
  --logo-bg: #f6f0e5; --logo-fg: #349c95; --logo-line: #e2d6c2;
  --focus-outline: 2px solid var(--focus); --focus-ring: none;`
// Design tokens. A host theme (theme.ts) layers its values over these: light values after LIGHT_TOKENS, dark values after
// DARK_TOKENS. DARK_TOKENS sets every color token again, so a host's light colors never leak into dark mode, while
// type, shape and layout tokens are shared by both schemes.
const LIGHT_TOKENS = `
  --font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --font-size: 14px; --small: 12.5px; --control-size: 13.5px; --heading-size: 15px; --large: 16px; --title-size: 22px;
  --title-weight: 750; --heading-weight: 650; --strong-weight: 600; --button-weight: 600; --primary-weight: var(--button-weight);
  --radius: 14px; --ctl-radius: 8px; --chip-radius: 999px; --ctl-h: 34px; --ctl-h-sm: 28px; --field-h: 36px;
  --content-width: 1180px; --gutter: 24px;
  --bg: #f5f6f8; --surface: #ffffff; --surface-2: #f0f2f5; --border: #e2e5ea; --border-strong: #cfd4dc;
  --text: #15171c; --muted: #5b6372; --faint: #8b93a1; --accent: #4f46e5; --accent-soft: #eef0ff;
  --primary: #4f46e5; --primary-hover: #4338ca; --primary-active: #3730a3; --on-primary: #ffffff;
  --hover: #eceef2; --active: #e2e5ea; --focus: #6366f1;
  --ok: #15803d; --ok-bar: #22c55e; --ok-soft: #e8f7ee; --warn: #b45309; --warn-bar: #f59e0b; --warn-soft: #fdf3e2;
  --fail: #c81e1e; --fail-bar: #ef4444; --fail-soft: #fdecec; --track: #e9ecf1;
  --shadow: 0 1px 2px rgba(16,24,40,.04), 0 2px 8px rgba(16,24,40,.05); --wall-filter: none;
  --float-shadow: 0 10px 30px rgba(16,24,40,.14), 0 2px 6px rgba(16,24,40,.06);${DERIVED_COLORS}`
const DARK_TOKENS = `
  --bg: #0d0f12; --surface: #15181d; --surface-2: #1c2026; --border: #262b33; --border-strong: #353c47;
  --text: #e7e9ee; --muted: #a0a8b5; --faint: #6c7480; --accent: #8b87ff; --accent-soft: #23224a;
  --primary: #5b54e8; --primary-hover: #6a64ef; --primary-active: #4f46e5; --on-primary: #ffffff;
  --hover: #22272e; --active: #2a3038; --focus: #8b87ff;
  --ok: #4ade80; --ok-bar: #22c55e; --ok-soft: #13291c; --warn: #fbbf24; --warn-bar: #f59e0b; --warn-soft: #2d2410;
  --fail: #f87171; --fail-bar: #ef4444; --fail-soft: #331717; --track: #252a32;
  --shadow: 0 1px 2px rgba(0,0,0,.3); --wall-filter: brightness(.72) saturate(.9); --float-shadow: 0 12px 32px rgba(0,0,0,.5), 0 2px 6px rgba(0,0,0,.3);${DERIVED_COLORS}`

/**
 * The page's style block: default tokens, the host's tokens over them, then the rules that read them. With
 * `colorScheme: 'auto'` the page follows the system unless the viewer picked light or dark in the Panel, which sets
 * `data-theme` on the root element.
 */
export function pageStyles(theme: ResolvedTheme = resolveTheme(undefined)): string {
  const rule = (decls: string[], sel = ':root') => (decls.length ? `${sel} { ${decls.join('; ')}; }\n` : '')
  const scheme = theme.colorScheme === 'auto' ? 'light dark' : theme.colorScheme
  let css = `:root {${LIGHT_TOKENS}\n  color-scheme: ${scheme};\n}\n${rule(theme.light)}`
  if (theme.colorScheme === 'auto') {
    const sel = ':root:not([data-theme=light])'
    css += `@media (prefers-color-scheme: dark) {\n${sel} {${DARK_TOKENS}\n}\n${rule(theme.dark, sel)}}\n`
    css += `:root[data-theme=dark] {${DARK_TOKENS}\n  color-scheme: dark;\n}\n${rule(theme.dark, ':root[data-theme=dark]')}`
    css += ':root[data-theme=light] { color-scheme: light; }\n'
  } else if (theme.colorScheme === 'dark') css += `:root {${DARK_TOKENS}\n}\n${rule(theme.dark)}`
  return css + CSS
}

const CSS = `
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--text); font: var(--font-size)/1.5 var(--font); font-variant-numeric: tabular-nums; }
[hidden] { display: none !important; }
.top-in, .wrap { max-width: var(--content-width); margin: 0 auto; }
.top-in { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 28px var(--gutter) 0; }
.wrap { padding: 20px var(--gutter) 40px; }
.header-bar .top { background: var(--surface); border-bottom: 1px solid var(--border); }
.header-bar .top-in { min-height: 84px; padding: 14px var(--gutter); }
h1, h2, h3 { margin: 0; letter-spacing: -0.01em; }
h2 { font-size: var(--heading-size); font-weight: var(--heading-weight); }
h3 { font-size: var(--large); font-weight: var(--heading-weight); }
b, strong { font-weight: var(--strong-weight); }
p { margin: 0; }
code { font-family: var(--mono); font-size: 0.92em; }
.muted { color: var(--muted); }
.faint { color: var(--faint); }
.small { font-size: var(--small); }
.sep { color: var(--faint); margin: 0 6px; }
.sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.brand h1 { font-size: var(--title-size); font-weight: var(--title-weight); line-height: 1.3; letter-spacing: -0.02em; }
.tagline { color: var(--muted); font-size: 13px; }
.logo { display: inline-flex; flex: none; width: 40px; height: 40px; border-radius: 10px; background: var(--logo-bg); box-shadow: inset 0 0 0 1px var(--logo-line); }
.logo svg { display: block; width: 100%; height: 100%; fill: var(--logo-fg); }
.top-actions { display: flex; align-items: center; gap: 8px; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
.section-head h2 { display: flex; align-items: center; gap: 10px; }
.block { margin-bottom: 22px; }
.ic { width: 15px; height: 15px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

/* Actions: the buttons, the layout path and the one-line summary of the Plan. */
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 0; color: var(--muted); font-size: var(--small); margin-bottom: 18px; }
.summary-line { color: var(--text); font-weight: var(--strong-weight); }
.summary-line.lvl-warn { color: var(--warn); } .summary-line.lvl-fail { color: var(--fail); } .summary-line.lvl-ok { color: var(--ok); }

/* Chips */
.chip { display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px; border-radius: var(--chip-radius); background: var(--surface-2); border: 1px solid var(--border); color: var(--muted); font: inherit; font-size: 12px; line-height: 20px; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.chip-accent { background: var(--accent-soft); border-color: transparent; color: var(--accent); }
.chip-ok { background: var(--ok-soft); border-color: transparent; color: var(--ok); }
.chip-warn { background: var(--warn-soft); border-color: transparent; color: var(--warn); }
.chip-fail { background: var(--fail-soft); border-color: transparent; color: var(--fail); }
.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--faint); flex: none; }
.dot-ok { background: var(--ok-bar); } .dot-fail { background: var(--fail-bar); } .dot-warn { background: var(--warn-bar); }

/* Panels and Display cards */
.panel, .card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow); }
.panel { padding: 18px; }
.cards { display: flex; flex-direction: column; gap: 14px; }
.card { padding: 16px; display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.card-off { border-style: dashed; box-shadow: none; }
.card-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
.card-head h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-head .count { margin-left: auto; color: var(--muted); font-size: var(--small); }
.card-head .count.lvl-warn { color: var(--warn); font-weight: var(--strong-weight); }
/* Desk: each Display drawn like Mission Control, a row of Desktop thumbnails with a window per Placement.
   Window places are set inline from tileRects(); the wallpaper hue comes from --hue. */
.desk-top { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 32px; padding: 0 2px; }
.arr { margin: 0; display: flex; flex-direction: column; gap: 6px; }
.arr-box { position: relative; }
.arr-screen { position: absolute; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 2px 4px; overflow: hidden; border: 1.5px solid var(--border-strong); border-radius: 5px; background: linear-gradient(145deg, color-mix(in srgb, var(--accent) 22%, var(--surface)), color-mix(in srgb, var(--accent) 8%, var(--surface))); color: var(--text); font: inherit; cursor: pointer; transition: border-color .12s; }
.arr-screen:hover { border-color: var(--accent); }
.arr-screen:focus-visible { outline: var(--focus-outline); outline-offset: 2px; }
.arr-menubar { position: absolute; inset: 0 0 auto; height: 4px; background: var(--surface); opacity: .9; }
.arr-name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: var(--strong-weight); }
.arr-desk { font-size: 11px; color: var(--muted); white-space: nowrap; }
.display-row { display: grid; grid-template-columns: repeat(var(--n, 1), minmax(0, 1fr)); gap: 14px; }
.legend-wrap { display: flex; flex-direction: column; gap: 8px; max-width: 640px; }
.legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; }
.legend-item { display: inline-flex; align-items: center; gap: 6px; }
.legend-item .win-badge { position: static; flex: none; }
.legend-item.lvl-ok .win-badge { background: var(--ok-bar); } .legend-item.lvl-accent .win-badge { background: var(--accent); }
.legend-item.lvl-warn .win-badge { background: var(--warn-bar); } .legend-item.lvl-fail .win-badge { background: var(--fail-bar); }
.legend-dock { display: inline-flex; gap: 2px; padding: 2px 4px; border-radius: 5px; background: var(--surface-2); border: 1px solid var(--border); }
.legend-dock i { width: 7px; height: 7px; border-radius: 2px; background: var(--faint); }
.dock { position: absolute; left: 50%; bottom: 3%; transform: translateX(-50%); display: flex; align-items: center; gap: 3px; max-width: 92%; padding: 3px 5px; border-radius: 7px; background: rgba(255,255,255,.35); border: 1px solid rgba(255,255,255,.45); backdrop-filter: blur(8px); }
.dock-icon { flex: none; width: 16px; height: 16px; object-fit: contain; }
.dock-icon.glyph { display: grid; place-items: center; border-radius: 4px; background: hsl(var(--hue) 65% 52%); color: #fff; font-size: 9px; font-weight: 700; }
.dock-more { font-size: 10px; font-weight: var(--strong-weight); color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,.35); padding: 0 2px; }
.display { padding: 18px 18px 20px; gap: 16px; }
.device { width: 22px; height: 22px; flex: none; fill: none; stroke: var(--muted); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.spaces { display: grid; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); gap: 18px 16px; }
.space { min-width: 0; display: flex; flex-direction: column; gap: 9px; }
.thumb { --hue: 222; position: relative; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden; isolation: isolate; box-shadow: 0 0 0 1px rgba(0,0,0,.08), 0 6px 16px rgba(16,24,40,.12); transition: transform .18s ease, box-shadow .18s ease; }
.thumb::before { content: ""; position: absolute; inset: 0; z-index: -1; filter: var(--wall-filter);
  background:
    radial-gradient(110% 80% at 12% 0%, hsl(calc(var(--hue) + 35) 95% 80% / .9), transparent 60%),
    radial-gradient(90% 90% at 100% 100%, hsl(calc(var(--hue) - 30) 85% 50% / .85), transparent 65%),
    linear-gradient(145deg, hsl(var(--hue) 72% 64%), hsl(calc(var(--hue) + 40) 66% 42%)); }
.is-builtin .thumb { aspect-ratio: 16 / 10; }
.space:hover .thumb { transform: translateY(-2px); box-shadow: 0 0 0 1px rgba(0,0,0,.08), 0 10px 22px rgba(16,24,40,.16); }
.space.is-current .thumb { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4.5px var(--accent), 0 8px 20px rgba(16,24,40,.16); }
.menubar { position: absolute; inset: 0 0 auto; height: 7%; min-height: 7px; background: rgba(255,255,255,.3); backdrop-filter: blur(6px); }
.wins { list-style: none; margin: 0; padding: 0; position: absolute; inset: 0; }
.win { position: absolute; display: flex; flex-direction: column; overflow: hidden; container-type: size; border-radius: 7px; border: 1px solid rgba(255,255,255,.5); background: color-mix(in srgb, var(--surface) 90%, transparent); backdrop-filter: blur(10px) saturate(1.4); box-shadow: 0 6px 14px rgba(10,20,40,.22), 0 1px 2px rgba(10,20,40,.14); cursor: default; }
.win-bar { flex: none; display: flex; align-items: center; gap: 3px; height: 11px; padding: 0 5px; }
.win-bar i { width: 4px; height: 4px; border-radius: 50%; background: #ff5f57; }
.win-bar i:nth-child(2) { background: #febc2e; } .win-bar i:nth-child(3) { background: #28c840; }
.win-body { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 0 6px 7px; text-align: center; }
.win-icon { flex: none; width: clamp(18px, 38cqmin, 54px); height: clamp(18px, 38cqmin, 54px); object-fit: contain; filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.18)); user-select: none; }
.win-icon.glyph { display: grid; place-items: center; border-radius: 24%; background: linear-gradient(145deg, hsl(var(--hue) 70% 60%), hsl(calc(var(--hue) + 30) 70% 44%)); color: #fff; font-weight: 700; font-size: clamp(10px, 18cqmin, 26px); }
.win-name, .win-detail { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.25; }
.win-name { font-size: 12px; font-weight: var(--strong-weight); color: var(--text); }
.win-detail { font-size: 10.5px; color: var(--muted); }
.win-state { max-width: 100%; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: 10.5px; font-weight: var(--strong-weight); line-height: 1.3; padding: 1px 7px; border-radius: 6px; }
/* The thumbnail or the Display already says it, so the windows do not repeat it. */
.thumb-missing .win-state, .card-off .win-state { display: none; }
.win-badge { position: absolute; top: 3px; right: 4px; display: grid; place-items: center; width: 14px; height: 14px; border-radius: 50%; color: #fff; background: var(--faint); box-shadow: 0 1px 2px rgba(0,0,0,.2); }
.win-badge svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.win.lvl-ok .win-badge { background: var(--ok-bar); }
.win.lvl-accent { border: 1.5px dashed var(--accent); background: color-mix(in srgb, var(--surface) 60%, transparent); box-shadow: none; }
.win.lvl-accent .win-icon { opacity: .55; } .win.lvl-accent .win-name { color: var(--muted); }
.win.lvl-accent .win-badge { background: var(--accent); }
.win.lvl-accent .win-state { background: var(--accent-soft); color: var(--accent); }
.win.lvl-warn { border: 1.5px dashed var(--warn-bar); background: color-mix(in srgb, var(--surface) 70%, transparent); box-shadow: none; }
.win.lvl-warn .win-icon { opacity: .6; }
.win.lvl-warn .win-badge { background: var(--warn-bar); }
.win.lvl-warn .win-state { background: var(--warn-soft); color: var(--warn); }
.win.lvl-fail { border: 1.5px solid var(--fail-bar); }
.win.lvl-fail .win-badge { background: var(--fail-bar); }
.win.lvl-fail .win-state { background: var(--fail-soft); color: var(--fail); }
.win.lvl-muted { opacity: .75; box-shadow: none; }
@container (max-height: 100px) { .win-detail { display: none; } }
@container (max-height: 84px) or (max-width: 90px) { .win-state { display: none; } }
@container (max-height: 56px) or (max-width: 64px) { .win-name { display: none; } }
.thumb-empty { position: absolute; inset: 7% 0 0; display: grid; place-items: center; padding: 0 12px; text-align: center; color: rgba(255,255,255,.9); font-size: var(--small); font-weight: var(--strong-weight); text-shadow: 0 1px 3px rgba(0,0,0,.3); }
.thumb-missing { box-shadow: none; outline: 1.5px dashed var(--warn-bar); outline-offset: -1.5px; }
.thumb-missing::before { background: var(--surface-2); filter: none; }
.thumb-missing .wins, .thumb-missing .menubar { opacity: .45; }
.thumb-missing .thumb-empty { color: var(--faint); text-shadow: none; }
.thumb-flag { position: absolute; left: 50%; top: 54%; transform: translate(-50%, -50%); box-shadow: var(--float-shadow); max-width: calc(100% - 16px); padding: 1px 8px; border-radius: var(--chip-radius); background: var(--warn-soft); color: var(--warn); font-size: 11.5px; font-weight: var(--strong-weight); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.space-cap { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 20px; padding: 0 2px; font-size: var(--small); }
.space-cap b { white-space: nowrap; }
.space-cap .faint { margin-left: auto; white-space: nowrap; }
.space-cap .chip { font-size: 11px; line-height: 18px; }
.space-errors { list-style: none; margin: -3px 0 0; padding: 0 2px; display: flex; flex-direction: column; gap: 2px; color: var(--fail); font-size: var(--small); overflow-wrap: anywhere; }
.card-off .thumb { filter: grayscale(1); opacity: .6; }

/* Buttons: .btn is the secondary (outlined) variant; .btn-primary is the one main action of a block; .btn-ghost is a
   quiet action such as Close. */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: var(--ctl-h); padding: 0 14px; border-radius: var(--ctl-radius); border: 1px solid var(--border-strong); background: var(--surface); color: var(--btn-text); font: inherit; font-size: var(--control-size); font-weight: var(--button-weight); line-height: 1; cursor: pointer; white-space: nowrap; text-decoration: none; user-select: none; transition: background-color .12s, border-color .12s, color .12s; }
.btn:hover:not(:disabled) { background: var(--hover); border-color: var(--btn-hover-border); color: var(--btn-hover-text); }
.btn:active:not(:disabled) { background: var(--active); }
.btn-primary { background: var(--primary); border-color: var(--primary-border); color: var(--on-primary); font-weight: var(--primary-weight); }
.btn-primary:hover:not(:disabled) { background: var(--primary-hover); border-color: var(--primary-hover-border); color: var(--on-primary); }
.btn-primary:active:not(:disabled) { background: var(--primary-active); border-color: var(--primary-hover-border); }
.btn-ghost { border-color: transparent; background: transparent; color: var(--muted); }
.btn-ghost:hover:not(:disabled) { border-color: transparent; color: var(--text); }
.btn-sm { height: var(--ctl-h-sm); padding: 0 10px; font-size: var(--small); }
.btn svg { width: 15px; height: 15px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.btn:disabled { background: var(--surface-2); border-color: var(--border); color: var(--faint); cursor: not-allowed; }
.btn-ghost:disabled { background: transparent; border-color: transparent; }
/* A busy button is disabled but keeps its variant, so a running action does not look unavailable. */
.btn[aria-busy=true]:disabled { background: var(--surface); border-color: var(--border-strong); color: var(--btn-text); cursor: progress; opacity: .85; }
.btn-primary[aria-busy=true]:disabled { background: var(--primary); border-color: var(--primary-border); color: var(--on-primary); }
.btn-ghost[aria-busy=true]:disabled { background: transparent; border-color: transparent; color: var(--muted); }
.is-spinning svg { animation: spin .8s linear infinite; }
.icon-btn { display: inline-grid; place-items: center; width: var(--ctl-h-sm); height: var(--ctl-h-sm); padding: 0; border: 1px solid transparent; border-radius: var(--ctl-radius); background: transparent; color: var(--muted); cursor: pointer; font: inherit; }
.icon-btn:hover:not(:disabled) { background: var(--hover); color: var(--text); }
.icon-btn:disabled { color: var(--faint); cursor: not-allowed; }
.top-actions .icon-btn { width: var(--ctl-h); height: var(--ctl-h); border-color: var(--border-strong); background: var(--surface); }
.top-actions .icon-btn:hover { background: var(--hover); }
.lang-switch { display: inline-flex; align-items: center; gap: 2px; height: var(--ctl-h); padding: 2px; border: 1px solid var(--border-strong); border-radius: var(--ctl-radius); background: var(--surface); }
.lang-switch button { height: 100%; min-width: 36px; padding: 0 9px; border: 0; border-radius: calc(var(--ctl-radius) - 2px); background: transparent; color: var(--muted); font: inherit; font-size: 12.5px; font-weight: var(--button-weight); cursor: pointer; }
.lang-switch button[aria-pressed=false]:hover { background: var(--hover); color: var(--text); }
.lang-switch button[aria-pressed=true] { background: var(--accent-soft); color: var(--accent); cursor: default; }
.lang-switch button:focus-visible { outline: var(--focus-outline); outline-offset: 1px; }
.link-btn { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-weight: var(--strong-weight); cursor: pointer; }
.link-btn:hover { text-decoration: underline; }
.btn:focus-visible, .icon-btn:focus-visible, .link-btn:focus-visible { outline: var(--focus-outline); outline-offset: 2px; box-shadow: var(--focus-ring); }
.btn:focus-visible { border-color: var(--focus); }

/* Notes and banners */
.note { background: var(--surface-2); border-radius: calc(var(--radius) - 6px); padding: 8px 11px; font-size: 13px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
.note-fail { background: var(--fail-soft); color: var(--fail); }
.note-warn { background: var(--warn-soft); color: var(--warn); }
.note-accent { background: var(--accent-soft); color: var(--accent); justify-content: space-between; }
.card-foot { display: flex; justify-content: flex-end; margin-top: 8px; }
.banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 11px 14px; border-radius: calc(var(--radius) - 2px); margin-bottom: 12px; border: 1px solid var(--border); background: var(--surface); }
.banner > div { min-width: 0; overflow-wrap: anywhere; }
.banner-quiet { padding: 8px 14px; background: transparent; border-style: dashed; }
.banner-fail { background: var(--fail-soft); border-color: transparent; color: var(--fail); }
.banner-warn { background: var(--warn-soft); border-color: transparent; color: var(--warn); }
.banner-busy { background: var(--accent-soft); border-color: transparent; color: var(--accent); align-items: center; justify-content: flex-start; }
.spin { display: inline-block; width: 13px; height: 13px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin .8s linear infinite; vertical-align: -2px; flex: none; }
@keyframes spin { to { transform: rotate(360deg); } }

/* Checks (Doctor Findings) */
.findings { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.finding { display: flex; gap: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: calc(var(--radius) - 4px); }
.finding .dot { margin-top: 7px; }
.finding.lvl-fail { border-color: transparent; background: var(--fail-soft); }
.finding.lvl-warn { border-color: transparent; background: var(--warn-soft); }
.finding-body { min-width: 0; display: flex; flex-direction: column; gap: 3px; overflow-wrap: anywhere; }
.finding-fix { color: var(--muted); font-size: var(--small); }
.finding-id { color: var(--faint); font-size: 11.5px; font-family: var(--mono); }
.finding-ask { margin-top: 4px; }
.more-findings { margin-top: 10px; }

/* Dialog */
.dialog { padding: 0; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); width: min(560px, calc(100vw - 24px)); max-height: calc(100vh - 48px); box-shadow: var(--float-shadow); }
.dialog[open] { display: flex; flex-direction: column; }
.dialog::backdrop { background: rgba(10, 12, 16, .4); }
.dlg-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 18px 4px; }
.dlg-head h2 { font-size: var(--large); }
.dlg-body { padding: 10px 18px 16px; overflow: auto; display: flex; flex-direction: column; gap: 12px; overflow-wrap: anywhere; }
.dlg-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 18px; border-top: 1px solid var(--border); background: var(--surface-2); border-radius: 0 0 var(--radius) var(--radius); }
.diff { margin: 0; max-height: 260px; overflow: auto; background: var(--surface); border: 1px solid var(--border); border-radius: calc(var(--radius) - 4px); padding: 10px 0; font: 12px/1.55 var(--mono); }
.diff span { display: block; padding: 0 12px; white-space: pre-wrap; }
.diff .add { background: var(--ok-soft); color: var(--ok); } .diff .del { background: var(--fail-soft); color: var(--fail); } .diff .chg { background: var(--warn-soft); color: var(--warn); }
.cmd { display: block; padding: 8px 11px; background: var(--surface-2); border-radius: calc(var(--radius) - 6px); font: 12px/1.55 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
.plain-list { margin: 0; padding-left: 18px; }

/* Toasts */
.toasts { position: fixed; inset: auto auto 20px 50%; margin: 0; padding: 0; border: 0; background: none; color: inherit; overflow: visible; transform: translateX(-50%); z-index: 50; display: flex; flex-direction: column; align-items: center; gap: 8px; width: max-content; max-width: calc(100vw - 24px); pointer-events: none; }
.toast { pointer-events: auto; display: flex; align-items: center; gap: 10px; max-width: min(460px, calc(100vw - 24px)); min-height: 40px; padding: 6px 6px 6px 14px; border-radius: calc(var(--ctl-radius) + 2px); background: var(--surface); color: var(--text); border: 1px solid var(--border); box-shadow: var(--float-shadow); font-size: 13px; animation: toast-in .18s ease-out; }
.toast-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--ok); }
.toast-fail .toast-dot { background: var(--fail); } .toast-plain .toast-dot { background: var(--faint); } .toast-warn .toast-dot { background: var(--warn); }
.toast-text { min-width: 0; overflow-wrap: anywhere; }
.toast-x { flex: none; display: inline-grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--faint); cursor: pointer; }
.toast-x:hover { color: var(--text); background: var(--hover); }
.toast-x .ic { width: 13px; height: 13px; }
@keyframes toast-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }

/* Empty, error and loading states */
.empty { text-align: center; padding: 36px 20px; background: var(--surface); border: 1px dashed var(--border-strong); border-radius: var(--radius); display: flex; flex-direction: column; align-items: center; gap: 12px; }
.empty-fail { border-color: var(--fail); border-style: solid; background: var(--fail-soft); color: var(--fail); }
.empty h3 { font-size: 17px; }
.empty p { max-width: 560px; overflow-wrap: anywhere; }
.empty ul { text-align: left; max-width: 560px; margin: 0; padding-left: 18px; overflow-wrap: anywhere; }
.sk { display: block; border-radius: 6px; background: linear-gradient(90deg, var(--surface-2) 25%, var(--track) 50%, var(--surface-2) 75%); background-size: 200% 100%; animation: shimmer 1.3s ease-in-out infinite; }
.sk-line { height: 12px; margin: 8px 0; }
.sk-card { height: 150px; border-radius: var(--radius); }
.w50 { width: 50%; } .w70 { width: 70%; }
@keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
.foot { margin-top: 28px; text-align: center; }

@media (max-width: 560px) {
  :root { --gutter: 14px; }
  .top-in { padding: 16px var(--gutter) 0; }
  .header-bar .top-in { min-height: 0; padding: 12px var(--gutter); }
  .wrap { padding: 14px var(--gutter) 32px; }
  .hide-sm { display: none; }
  .display-row { grid-template-columns: 1fr; }
  .tagline { display: none; }
  .brand .logo { width: 34px; height: 34px; }
  .brand h1 { font-size: 19px; }
  #updated { display: none; }
  .banner { flex-direction: column; }
  .actions .btn { flex: 1 1 auto; }
  .panel, .card { padding: 14px; }
  .dlg-head { padding: 14px 14px 2px; } .dlg-body { padding: 10px 14px 14px; } .dlg-foot { padding: 10px 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .sk, .spin, .is-spinning svg, .toast { animation: none; }
  .thumb { transition: none; } .space:hover .thumb { transform: none; }
}
`

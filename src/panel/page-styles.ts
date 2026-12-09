// The Panel page's styles. The page layout started as a copy of sideby src/panel/page-styles.ts (sideby ADR-0006: the
// Kit starts as a copy); buttons, badges, notes, dialogs, toasts and loading states come from the shared UI component
// library (ui-css.ts, generated: do not edit it), and every color below is one of that library's roles.
import { type ResolvedTheme, resolveTheme } from './theme.ts'
import { UI_CSS, UI_TOKENS_DARK, UI_TOKENS_LIGHT } from './ui-css.ts'

// deskset's own font and layout tokens, shared by both schemes. Cards carry no shadow: the shared design keeps
// shadows for floating layers, so --shadow is there only for a host theme that wants one. Type sizes, weights and
// radii are fixed by the shared design system, so the rules below write them
// as values; a host theme's size, weight and radius tokens still resolve but change nothing.
const BASE_TOKENS = `
  --font: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --font-size: 13px; --content-width: 1180px; --gutter: 24px;
  --logo-bg: var(--plate); --logo-fg: var(--primary); --logo-line: var(--plate-border);`
// Colors: the shared roles of the default theme, then deskset's few extras. A host theme (theme.ts) layers its values
// over these: light values after LIGHT_TOKENS, dark values after DARK_TOKENS. DARK_TOKENS sets every color again, so a
// host's light colors never leak into dark mode.
const LIGHT_TOKENS = `${BASE_TOKENS}
  ${UI_TOKENS_LIGHT}
  --shadow: none; --wall-filter: none;`
const DARK_TOKENS = `
  ${UI_TOKENS_DARK}
  --shadow: none; --wall-filter: brightness(.72) saturate(.9);`

/**
 * The page's style block: default tokens, the host's tokens over them, the shared component rules, then deskset's
 * rules. With `colorScheme: 'auto'` the page follows the system unless the viewer picked light or dark in the Panel,
 * which sets `data-theme` on the root element.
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
  return css + UI_CSS + CSS
}

const CSS = `
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--background); color: var(--foreground); font: var(--font-size)/1.5 var(--font); font-variant-numeric: tabular-nums; }
[hidden] { display: none !important; }
:where(button, input, select, textarea) { font: inherit; }
.top-in, .wrap { max-width: var(--content-width); margin: 0 auto; }
.top-in { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 28px var(--gutter) 0; }
.wrap { padding: 20px var(--gutter) 40px; }
.header-bar .top { background: var(--card); border-bottom: 1px solid var(--border); }
.header-bar .top-in { min-height: 84px; padding: 12px var(--gutter); }
h1, h2, h3 { margin: 0; letter-spacing: -0.01em; }
h2 { font-size: 14px; font-weight: 600; }
h3 { font-size: 14px; font-weight: 600; }
b, strong { font-weight: 600; }
p { margin: 0; }
code { font-family: var(--mono); font-size: 12px; }
.muted { color: var(--muted-foreground); }
.faint { color: var(--subtle-foreground); }
.small { font-size: 12px; }
.sep { color: var(--subtle-foreground); margin: 0 4px; }
.sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.brand h1 { font-size: 20px; font-weight: 600; line-height: 1.3; letter-spacing: -0.02em; }
.tagline { color: var(--muted-foreground); font-size: 13px; }
.logo { display: inline-flex; flex: none; width: 40px; height: 40px; border-radius: 10px; background: var(--logo-bg); box-shadow: inset 0 0 0 1px var(--logo-line); }
.logo svg { display: block; width: 100%; height: 100%; fill: var(--logo-fg); }
.top-actions { display: flex; align-items: center; gap: 8px; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
.section-head h2 { display: flex; align-items: center; gap: 8px; }
.block { margin-bottom: 24px; }
.ic { width: 15px; height: 15px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

/* Actions: the buttons, the layout path and the one-line summary of the Plan. */
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 0; color: var(--muted-foreground); font-size: 12px; margin-bottom: 16px; }
.summary-line { color: var(--foreground); font-weight: 600; }
.summary-line.lvl-warn { color: var(--warning-text); } .summary-line.lvl-fail { color: var(--danger-text); } .summary-line.lvl-ok { color: var(--success-text); }

/* Panels and Display cards */
.panel, .card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow); }
.panel { padding: 16px; }
.cards { display: flex; flex-direction: column; gap: 16px; }
.card { padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.card-off { border-style: dashed; box-shadow: none; }
.card-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.card-head h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-head .count { margin-left: auto; color: var(--muted-foreground); font-size: 12px; }
.card-head .count.lvl-warn { color: var(--warning-text); font-weight: 600; }
/* Desk: each Display drawn like Mission Control, a row of Desktop thumbnails with a window per Placement.
   Window places are set inline from tileRects(); the wallpaper hue comes from --hue. */
.desk-top { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 32px; }
.arr { margin: 0; display: flex; flex-direction: column; gap: 8px; }
.arr-box { position: relative; }
.arr-screen { position: absolute; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; padding: 0 4px; overflow: hidden; border: 1.5px solid var(--border-strong); border-radius: var(--radius-sm); background: linear-gradient(145deg, color-mix(in srgb, var(--primary) 22%, var(--card)), color-mix(in srgb, var(--primary) 8%, var(--card))); color: var(--foreground); font: inherit; cursor: pointer; transition: border-color var(--duration-fast) var(--ease-out); }
.arr-screen:hover { border-color: var(--primary); }
.arr-screen:focus-visible { outline: none; border-color: var(--ring); box-shadow: 0 0 0 3px var(--ring-halo); }
.arr-menubar { position: absolute; inset: 0 0 auto; height: 4px; background: var(--card); opacity: .9; }
.arr-name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; }
.arr-desk { font-size: 11px; color: var(--muted-foreground); white-space: nowrap; }
.display-row { display: grid; grid-template-columns: repeat(var(--n, 1), minmax(0, 1fr)); gap: 16px; }
.legend-wrap { display: flex; flex-direction: column; gap: 8px; max-width: 640px; }
.legend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; }
.legend-item { display: inline-flex; align-items: center; gap: 8px; }
.legend-item .win-badge { position: static; flex: none; }
.legend-item.lvl-ok .win-badge { background: var(--success); } .legend-item.lvl-accent .win-badge { background: var(--primary); }
.legend-item.lvl-warn .win-badge { background: var(--warning); } .legend-item.lvl-fail .win-badge { background: var(--danger); }
.legend-dock { display: inline-flex; gap: 4px; padding: 4px; border-radius: var(--radius-sm); background: var(--muted); border: 1px solid var(--border); }
.legend-dock i { width: 8px; height: 8px; border-radius: 50%; background: var(--subtle-foreground); }
.dock { position: absolute; left: 50%; bottom: 3%; transform: translateX(-50%); display: flex; align-items: center; gap: 4px; max-width: 92%; padding: 4px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--card) 35%, transparent); border: 1px solid color-mix(in srgb, var(--card) 45%, transparent); backdrop-filter: blur(8px); }
.dock-icon { flex: none; width: 16px; height: 16px; object-fit: contain; }
.dock-icon.glyph { display: grid; place-items: center; border-radius: var(--radius-sm); background: var(--primary); color: var(--primary-foreground); font-size: 11px; font-weight: 600; }
.dock-more { font-size: 11px; font-weight: 600; color: var(--foreground); }
.display { padding: 16px; gap: 16px; }
.device { width: 22px; height: 22px; flex: none; fill: none; stroke: var(--muted-foreground); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.spaces { display: grid; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); gap: 16px; }
.space { min-width: 0; display: flex; flex-direction: column; gap: 8px; margin: -8px; padding: 8px; border-radius: var(--radius-xl); }
.thumb { --hue: 222; position: relative; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden; isolation: isolate; box-shadow: 0 0 0 1px var(--border); transition: transform var(--duration-fast) var(--ease-out), box-shadow var(--duration-fast) var(--ease-out); }
.thumb::before { content: ""; position: absolute; inset: 0; z-index: -1; filter: var(--wall-filter);
  background:
    radial-gradient(110% 80% at 12% 0%, hsl(calc(var(--hue) + 35) 95% 80% / .9), transparent 60%),
    radial-gradient(90% 90% at 100% 100%, hsl(calc(var(--hue) - 30) 85% 50% / .85), transparent 65%),
    linear-gradient(145deg, hsl(var(--hue) 72% 64%), hsl(calc(var(--hue) + 40) 66% 42%)); }
.is-builtin .thumb { aspect-ratio: 16 / 10; }
/* The current Desktop: a soft accent fill around thumbnail and caption, accent text, no ring (design-system README). */
.space:hover .thumb { transform: translateY(-2px); box-shadow: 0 0 0 1px var(--border-strong); }
.space.is-current { background: var(--accent); }
.space.is-current .space-cap b { color: var(--accent-foreground); }
.menubar { position: absolute; inset: 0 0 auto; height: 7%; min-height: 7px; background: color-mix(in srgb, var(--card) 30%, transparent); backdrop-filter: blur(6px); }
.wins { list-style: none; margin: 0; padding: 0; position: absolute; inset: 0; }
.win { position: absolute; display: flex; flex-direction: column; overflow: hidden; container-type: size; border-radius: var(--radius-lg); border: 1px solid var(--overlay-border); background: color-mix(in srgb, var(--card) 90%, transparent); backdrop-filter: blur(10px) saturate(1.4); box-shadow: var(--shadow-popover); cursor: default; }
.win-bar { flex: none; display: flex; align-items: center; gap: 4px; height: 11px; padding: 0 4px; }
.win-bar i { width: 4px; height: 4px; border-radius: 50%; background: var(--danger); }
.win-bar i:nth-child(2) { background: var(--warning); } .win-bar i:nth-child(3) { background: var(--success); }
.win-body { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 0 8px 8px; text-align: center; }
.win-icon { flex: none; width: clamp(18px, 38cqmin, 54px); height: clamp(18px, 38cqmin, 54px); object-fit: contain; filter: drop-shadow(0 1px 1.5px color-mix(in srgb, var(--overlay) 45%, transparent)); user-select: none; }
.win-icon.glyph { display: grid; place-items: center; border-radius: 24%; background: var(--primary); color: var(--primary-foreground); font-weight: 600; font-size: clamp(11px, 18cqmin, 20px); }
.win-name, .win-detail { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.25; }
.win-name { font-size: 12px; font-weight: 600; color: var(--foreground); }
.win-detail { font-size: 11px; color: var(--muted-foreground); }
.win-state { max-width: 100%; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: 11px; font-weight: 500; line-height: 1.3; padding: 0 8px; border-radius: var(--radius-md); }
/* The thumbnail or the Display already says it, so the windows do not repeat it. */
.thumb-missing .win-state, .card-off .win-state { display: none; }
.win-badge { position: absolute; top: 3px; right: 4px; display: grid; place-items: center; width: 14px; height: 14px; border-radius: 50%; color: var(--primary-foreground); background: var(--subtle-foreground); box-shadow: 0 1px 2px color-mix(in srgb, var(--overlay) 50%, transparent); }
.win-badge svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.win.lvl-ok .win-badge { background: var(--success); }
.win.lvl-accent { border: 1.5px dashed var(--primary); background: color-mix(in srgb, var(--card) 60%, transparent); box-shadow: none; }
.win.lvl-accent .win-icon { opacity: .55; } .win.lvl-accent .win-name { color: var(--muted-foreground); }
.win.lvl-accent .win-badge { background: var(--primary); }
.win.lvl-accent .win-state { background: var(--accent); color: var(--accent-foreground); }
.win.lvl-warn { border: 1.5px dashed var(--warning); background: color-mix(in srgb, var(--card) 70%, transparent); box-shadow: none; }
.win.lvl-warn .win-icon { opacity: .6; }
.win.lvl-warn .win-badge { background: var(--warning); }
.win.lvl-warn .win-state { background: var(--warning-soft); color: var(--warning-text); }
.win.lvl-fail { border: 1.5px solid var(--danger); }
.win.lvl-fail .win-badge { background: var(--danger); }
.win.lvl-fail .win-state { background: var(--danger-soft); color: var(--danger-text); }
.win.lvl-muted { opacity: .75; border-color: var(--border); box-shadow: none; }
@container (max-height: 100px) { .win-detail { display: none; } }
@container (max-height: 84px) or (max-width: 90px) { .win-state { display: none; } }
@container (max-height: 56px) or (max-width: 64px) { .win-name { display: none; } }
.thumb-empty { position: absolute; inset: 0; display: grid; place-items: center; padding: 0 12px; text-align: center; color: var(--primary-foreground); font-size: 12px; font-weight: 600; text-shadow: 0 1px 3px color-mix(in srgb, var(--overlay) 75%, transparent); }
.thumb-missing { box-shadow: none; outline: 1.5px dashed var(--warning); outline-offset: -1.5px; }
.thumb-missing::before { background: var(--muted); filter: none; }
.thumb-missing .wins, .thumb-missing .menubar { opacity: .45; }
.thumb-missing .thumb-empty { color: var(--subtle-foreground); text-shadow: none; }
.thumb-flag { position: absolute; left: 50%; top: 54%; transform: translate(-50%, -50%); border: 1px solid var(--overlay-border); box-shadow: var(--shadow-popover); max-width: calc(100% - 16px); padding: 0 8px; border-radius: var(--radius-pill); background: var(--warning-soft); color: var(--warning-text); font-size: 11px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.space-cap { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 20px; font-size: 12px; }
.space-cap b { white-space: nowrap; }
.space-cap .faint { margin-left: auto; white-space: nowrap; }
.space-errors { list-style: none; margin: -4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; color: var(--danger-text); font-size: 12px; overflow-wrap: anywhere; }
.card-off .thumb { filter: grayscale(1); opacity: .6; }

/* Checks (Doctor Findings) */
.findings { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.finding { display: flex; gap: 8px; padding: 8px 12px; border: 1px solid var(--border); border-radius: var(--radius-md); }
.finding .ui-status { height: 21px; }
.finding.lvl-fail { border-color: transparent; background: var(--danger-soft); }
.finding.lvl-warn { border-color: transparent; background: var(--warning-soft); }
.finding-body { min-width: 0; display: flex; flex-direction: column; gap: 4px; overflow-wrap: anywhere; }
.finding-fix { color: var(--muted-foreground); font-size: 12px; }
.finding-id { color: var(--subtle-foreground); font-size: 11px; font-family: var(--mono); }
.finding-ask { margin-top: 4px; }
.more-findings { margin-top: 8px; }

/* Dialog body and the Snapshot diff */
.dlg-body { display: flex; flex-direction: column; gap: 12px; overflow-wrap: anywhere; }
.diff { margin: 0; max-height: 260px; overflow: auto; background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 8px 0; font-family: var(--mono); font-size: 12px; line-height: 1.55; }
.diff span { display: block; padding: 0 12px; white-space: pre-wrap; }
.diff .add { background: var(--success-soft); color: var(--success-text); } .diff .del { background: var(--danger-soft); color: var(--danger-text); } .diff .chg { background: var(--warning-soft); color: var(--warning-text); }
.cmd { display: block; padding: 8px 12px; background: var(--muted); border-radius: var(--radius-sm); font-family: var(--mono); font-size: 12px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.plain-list { margin: 0; padding-left: 20px; }

/* Notes, empty and loading states (shared ui-note, ui-empty, ui-skeleton) */
#banners { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
#banners:empty { display: none; }
.ui-note { margin: 0; }
.note-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.state-note .ui-note-content { display: flex; flex-direction: column; gap: 8px; overflow-wrap: anywhere; }
.state-note ul { margin: 0; padding-left: 20px; }
.state-actions { display: flex; gap: 8px; }
.card-foot { display: flex; justify-content: flex-end; margin-top: 8px; }
.quiet-line { padding: 8px 12px; border: 1px dashed var(--border); border-radius: 8px; }
.sk-lines .ui-skeleton { margin: 8px 0; }
.sk-card { height: 150px; }
.w50 { width: 50%; } .w70 { width: 70%; }
.foot { margin-top: 28px; text-align: center; }

@media (max-width: 560px) {
  :root { --gutter: 16px; }
  .top-in { padding: 16px var(--gutter) 0; }
  .header-bar .top-in { min-height: 0; padding: 12px var(--gutter); }
  .wrap { padding: 12px var(--gutter) 32px; }
  .hide-sm { display: none; }
  .display-row { grid-template-columns: 1fr; }
  .tagline { display: none; }
  .brand .logo { width: 34px; height: 34px; }
  .brand h1 { font-size: 16px; }
  #updated { display: none; }
  .actions .ui-btn { flex: 1 1 auto; }
  .panel, .card { padding: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .thumb { transition: none; } .space:hover .thumb { transform: none; }
}
`

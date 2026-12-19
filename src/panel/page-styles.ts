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
  --shadow: none;`
const DARK_TOKENS = `
  ${UI_TOKENS_DARK}
  --shadow: none;`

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
html { -webkit-text-size-adjust: 100%; accent-color: var(--primary); }
::selection { background: var(--selected); color: var(--foreground); }
body { margin: 0; background: linear-gradient(color-mix(in srgb, var(--primary) 5%, transparent), transparent 250px) no-repeat, var(--background); color: var(--foreground); font: var(--font-size)/1.5 var(--font); font-variant-numeric: tabular-nums; }
[hidden] { display: none !important; }
:where(button, input, select, textarea) { font: inherit; }
.top-in, .wrap { max-width: var(--content-width); margin: 0 auto; }
.top-in { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; padding: 20px var(--gutter); }
.wrap { padding: 16px var(--gutter) 32px; }
.header-bar .top { background: var(--card); border-bottom: 1px solid var(--border); }
.header-bar .top-in { min-height: 68px; padding: 12px var(--gutter); }
h1, h2, h3 { margin: 0; letter-spacing: -0.01em; }
h2 { font-size: 14px; font-weight: 600; }
h3 { font-size: 14px; font-weight: 600; }
b, strong { font-weight: 600; }
p { margin: 0; }
code { font-family: var(--mono); font-size: 12px; }
.muted { color: var(--muted-foreground); }
.faint { color: var(--muted-foreground); }
.small { font-size: 12px; }
.sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.brand h1 { font-size: 20px; font-weight: 600; line-height: 1.3; letter-spacing: -0.02em; }
.tagline { color: var(--muted-foreground); font-size: 13px; padding-left: 12px; border-left: 1px solid var(--border-strong); }
.logo { display: inline-flex; flex: none; width: 36px; height: 36px; border-radius: 10px; background: var(--logo-bg); box-shadow: inset 0 0 0 1px var(--logo-line); }
.logo svg { display: block; width: 100%; height: 100%; fill: var(--logo-fg); }
.top-actions { display: flex; align-items: center; gap: 8px; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
.section-head h2 { display: flex; align-items: center; gap: 8px; }
.ic { width: 15px; height: 15px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

/* Keep the Plan and its actions together. Paths and routine checks sit below the previews. */
.layout-head { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between; margin-bottom: 24px; }
.layout-head > :first-child { min-width: 0; flex: 1 1 330px; }
#h-desk { font-size: 24px; line-height: 1.3; letter-spacing: -0.02em; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; }
.meta:not(:empty) { margin-top: 8px; min-height: 20px; }
.meta .lvl-warn { color: var(--warning-text); }
.meta .lvl-fail { color: var(--danger-text); }

/* Panels and Display cards */
#issues .panel, .desk-top { box-shadow: var(--shadow); }
.panel { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-xl); padding: 16px; }
.cards { display: flex; flex-direction: column; gap: 24px; }
.card { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.card-off { padding: 16px; border: 1px dashed var(--border-strong); border-radius: var(--radius-xl); }
.card-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.card-head h3 { font-size: 16px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-head h3:focus-visible { outline: 2px solid var(--ring); outline-offset: 3px; border-radius: var(--radius-sm); }
.card-head .count { margin-left: auto; color: var(--muted-foreground); font-size: 12px; }
.card-head .count.lvl-warn { color: var(--warning-text); font-weight: 600; }
/* Thumbnails show target locations. Each window is placed by tileRects(). */
.desk-top { display: flex; flex-wrap: wrap; align-items: start; gap: 16px 32px; padding: 16px 20px; border: 1px solid var(--border); border-radius: var(--radius-xl); background: var(--card); }
.desk-top:empty { display: none; }
.arr { max-width: 100%; margin: 0; display: flex; flex-direction: column; gap: 8px; }
.arr figcaption, .locations h3 { font-size: 13px; font-weight: 500; color: var(--muted-foreground); }
.arr-box { position: relative; max-width: 100%; }
.arr-screen { position: absolute; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 0 4px; overflow: hidden; border: 1px solid var(--border-strong); border-radius: var(--radius-md); background: var(--muted); color: var(--foreground); font: inherit; cursor: pointer; transition: background-color var(--duration-fast) var(--ease-out), border-color var(--duration-fast) var(--ease-out); }
.arr-screen.is-main { background: var(--accent); border-color: var(--ring); }
.arr-screen:hover { border-color: var(--primary); background: var(--selected); }
.arr-screen:active { background: var(--accent-active); }
.arr-screen:focus-visible { z-index: 1; outline: 2px solid var(--ring); outline-offset: 2px; }
.arr-menubar { position: absolute; inset: 0 0 auto; height: 4px; background: var(--card); opacity: .9; }
.arr-name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; }
.arr-desk { font-size: 11px; color: var(--muted-foreground); white-space: nowrap; }
.display-row { display: flex; flex-wrap: wrap; align-items: start; gap: 24px 32px; }
/* Weight adjacent cards by screen shape, without letting an ultrawide squeeze out its neighbors. */
.display {
  --desktops: 1;
  --screen-ratio: calc(16 / 9);
  --weight: calc(var(--desktops) * clamp(1.6, var(--screen-ratio), 16 / 9));
  flex: var(--weight) 1 calc(var(--weight) * 118px + (var(--desktops) - 1) * 16px);
}
.display.is-builtin { --screen-ratio: 1.6; }
.legend-wrap { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 20px; }
.desk-top .legend-wrap { flex: 1 1 420px; align-self: center; flex-direction: column; align-items: start; }
.legend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; }
.legend-item { display: inline-flex; align-items: center; gap: 8px; }
.legend-item .win-badge { position: static; flex: none; }
.legend-item.lvl-ok .win-badge { background: var(--success); } .legend-item.lvl-accent .win-badge { background: var(--primary); }
.legend-item.lvl-warn .win-badge { background: var(--warning); } .legend-item.lvl-fail .win-badge { background: var(--danger); }
.legend-dock { display: inline-flex; gap: 4px; padding: 4px; border-radius: var(--radius-sm); background: var(--muted); border: 1px solid var(--border); }
.legend-dock i { width: 8px; height: 8px; border-radius: 50%; background: var(--subtle-foreground); }
.locations { flex: 1 1 min(100%, 400px); min-width: 0; }
.locations ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr)); gap: 8px 16px; list-style: none; padding: 0; margin: 8px 0 0; }
.locations li { min-width: 0; }
.location-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; background: var(--background); color: var(--foreground); line-height: 1.5; padding: 10px 12px; border: 0; border-radius: var(--radius-lg); cursor: pointer; text-align: start; overflow-wrap: anywhere; width: 100%; min-height: 100%; transition: background-color var(--duration-fast) var(--ease-out); }
.location-app, .location-pair { display: flex; align-items: center; gap: 8px; min-width: 0; }
.location-icon { flex: none; width: 32px; height: 32px; object-fit: contain; }
.location-app b { font-size: 14px; }
.locations:lang(en) .location-app { flex-basis: 100%; }
.location-pair > :not(.direction) { min-width: min(35%, 84px); }
.location-pair > :first-child { color: var(--muted-foreground); }
.location-pair > :last-child { font-weight: 500; }
.direction { display: inline-flex; flex: none; color: var(--accent-foreground); }
.direction .ic { height: 18px; width: 18px; }
.manual { color: var(--warning-text); font-weight: 500; }
.location-row.is-linked, .location-row:hover { background: var(--warning-soft); }
.location-row:active { background: color-mix(in srgb, var(--warning) 26%, var(--card)); }
.location-row:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.dock { position: absolute; left: 50%; bottom: 2%; transform: translateX(-50%); display: flex; align-items: center; gap: 4px; width: max-content; max-width: 94%; padding: 2px 4px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--card) 85%, transparent); border: 1px solid var(--overlay-border); }
.dock-location { display: flex; align-items: center; gap: 4px; color: var(--warning-text); background: var(--warning-soft); border-radius: var(--radius-sm); font-size: 11px; font-weight: 500; line-height: 16px; border: 0; padding: 0 4px 0 0; min-width: 20px; overflow: hidden; cursor: pointer; }
.dock-location:active { background: color-mix(in srgb, var(--warning) 26%, var(--card)); }
.dock-location span:last-child { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
.dock:has(.dock-location ~ .dock-location ~ .dock-location) .dock-location { padding: 0 2px; justify-content: center; }
.dock:has(.dock-location ~ .dock-location ~ .dock-location) .dock-location span:last-child { display: none; }
.dock-icon { flex: none; width: 16px; height: 16px; object-fit: contain; }
.location-icon.glyph, .dock-icon.glyph { display: grid; place-items: center; border-radius: var(--radius-sm); background: var(--primary); color: var(--primary-foreground); font-size: 11px; font-weight: 600; }
.dock-more { font-size: 11px; font-weight: 600; color: var(--foreground); }
.location-icon.glyph { border-radius: var(--radius-lg); font-size: 14px; }
.device { width: 22px; height: 22px; flex: none; fill: none; stroke: var(--muted-foreground); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.spaces { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 188px), 1fr)); gap: 20px 16px; max-width: calc(var(--desktops) * 400px); }
.space { min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.thumb { position: relative; aspect-ratio: var(--screen-ratio); border-radius: var(--radius-xl); overflow: hidden; isolation: isolate; }
.thumb::before { content: ""; position: absolute; inset: 0; z-index: -1;
  background: radial-gradient(135% 115% at 95% 112%, color-mix(in srgb, var(--primary) 16%, var(--muted)) 42%, transparent 43%),
    linear-gradient(145deg, color-mix(in srgb, var(--primary) 29%, var(--card)), var(--accent)); }
.space.is-current .thumb { outline: 2px solid var(--ring); outline-offset: 3px; }
.space.is-current .space-cap b { color: var(--accent-foreground); }
.menubar { position: absolute; inset: 0 0 auto; height: 7%; min-height: 7px; background: color-mix(in srgb, var(--card) 30%, transparent); backdrop-filter: blur(6px); }
.wins { list-style: none; margin: 0; padding: 0; position: absolute; inset: 0; }
/* On ultrawide screens the percentage reserved by tileRects can be shorter than the 22px Dock. */
.thumb:has(.dock) .wins { bottom: max(0px, 32px - 24%); }
.win { position: absolute; display: flex; flex-direction: column; overflow: hidden; container-type: size; border-radius: var(--radius-lg); border: 1px solid transparent; background: var(--card); box-shadow: 0 2px 6px color-mix(in srgb, var(--overlay) 28%, transparent); cursor: default; }
.win-body { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 4px 5px; text-align: center; }
.win-icon { flex: none; width: clamp(18px, 48cqmin, 64px); height: clamp(18px, 48cqmin, 64px); object-fit: contain; filter: drop-shadow(0 1px 1.5px color-mix(in srgb, var(--overlay) 45%, transparent)); user-select: none; }
.win-icon.glyph { display: grid; place-items: center; overflow: hidden; border-radius: 24%; background: var(--accent); color: var(--accent-foreground); font-weight: 600; font-size: clamp(11px, 18cqmin, 20px); line-height: 1; }
.win-name, .win-detail { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.25; }
.win-name { font-size: 12px; font-weight: 600; color: var(--foreground); }
.win-detail { font-size: 11px; color: var(--muted-foreground); }
.win-state { max-width: 100%; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: 11px; font-weight: 500; line-height: 1.3; padding: 0 6px; border-radius: var(--radius-md); text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; }
/* The thumbnail or the Display already says it, so the windows do not repeat it. */
.thumb-missing .win-state, .card-off .win-state { display: none; }
.win-badge { position: absolute; top: 3px; right: 4px; display: grid; place-items: center; width: 14px; height: 14px; border-radius: 50%; color: var(--primary-foreground); background: var(--subtle-foreground); box-shadow: 0 1px 2px color-mix(in srgb, var(--overlay) 50%, transparent); }
.win-badge svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.win.lvl-ok .win-badge { background: var(--success); }
.win.lvl-accent { border: 1.5px dashed var(--primary); background: color-mix(in srgb, var(--card) 60%, transparent); box-shadow: none; }
.win.lvl-accent .win-badge { background: var(--primary); }
.win.lvl-accent .win-state { background: var(--accent); color: var(--accent-foreground); }
.win.lvl-warn { border: 1.5px dashed var(--warning); background: color-mix(in srgb, var(--warning) 9%, var(--card)); box-shadow: none; }
.win.is-linked, .dock-location.is-linked { outline: 2px solid var(--warning); outline-offset: 1px; }
.win:focus-visible, .dock-location:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
.win.lvl-warn .win-badge { background: var(--warning); }
.win.lvl-warn .win-state { background: var(--warning-soft); color: var(--warning-text); }
.win.lvl-fail { border: 1.5px solid var(--danger); }
.win.lvl-fail .win-badge { background: var(--danger); }
.win.lvl-fail .win-state { background: var(--danger-soft); color: var(--danger-text); }
.win.lvl-muted { opacity: .75; border-color: var(--border); box-shadow: none; }
@container (max-height: 135px) { .win-detail { display: none; } }
@container (max-width: 124px) {
  .win-body { padding: 3px 3px; gap: 2px; }
  .win-name { font-size: 11px; font-weight: 500; }
}
@container (min-height: 84px) and (max-height: 115px) {
  .win-body { gap: 2px; }
  .win-body:has(.win-state) .win-icon { width: min(48cqmin, 100cqh - 60px); height: min(48cqmin, 100cqh - 60px); }
}
@container (max-height: 84px) or (max-width: 90px) { .win-state { display: none; } }
@container (max-height: 60px) and (min-width: 56px) {
  .win-body { padding: 2px 3px; gap: 1px; }
  .win-icon { width: clamp(14px, 38cqh, 20px); height: clamp(14px, 38cqh, 20px); }
  .win-icon.glyph { font-size: clamp(9px, 22cqh, 12px); }
  .win-name { font-size: 11px; font-weight: 500; line-height: 1.15; }
  .win-badge { width: 12px; height: 12px; top: 2px; right: 2px; }
  .win-badge svg { width: 8px; height: 8px; }
}
@container (max-height: 36px) and (min-width: 56px) {
  .win-body { flex-direction: row; gap: 4px; padding: 1px 15px 1px 4px; text-align: left; }
  .win-icon { width: clamp(12px, 60cqh, 16px); height: clamp(12px, 60cqh, 16px); }
  .win-icon.glyph { font-size: 10px; }
  .win-name { min-width: 0; font-size: 11px; font-weight: 500; line-height: 1.2; }
  .win-badge { width: 11px; height: 11px; top: 2px; right: 2px; }
  .win-badge svg { width: 7px; height: 7px; }
}
@container (max-height: 24px) or (max-width: 55px) {
  .win-name { display: none; }
  .win-body { flex-direction: column; padding: 0; }
  .win-icon { width: min(24px, 75cqmin); height: min(24px, 75cqmin); }
  .win-badge { width: 11px; height: 11px; top: 1px; right: 1px; }
  .win-badge svg { width: 7px; height: 7px; }
}
.thumb-empty { position: absolute; inset: 0; display: grid; place-items: center; padding: 0 12px; text-align: center; color: var(--muted-foreground); font-size: 12px; font-weight: 500; }
.thumb-missing { box-shadow: none; outline: 1.5px dashed var(--warning); outline-offset: -1.5px; }
.thumb-missing::before { background: var(--muted); }
.thumb-missing .wins, .thumb-missing .menubar { opacity: .45; }
.thumb-missing .thumb-empty { color: var(--subtle-foreground); text-shadow: none; }
.space-info { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.space-cap { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; min-height: 20px; font-size: 13px; }
.space-cap b { white-space: nowrap; }
.space-cap .faint { margin-left: auto; white-space: nowrap; font-size: 12px; }
.space-notes { list-style: none; margin: -4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; color: var(--warning-text); font-size: 12px; overflow-wrap: anywhere; }
.space-apps { display: none; }
@media (min-width: 821px) {
  .space-notes .origin, .space-notes:not(:has(li:not(.origin))) { display: none; }
}
.space-notes .lvl-fail { color: var(--danger-text); }
.card-off .thumb { filter: grayscale(1); opacity: .6; }

/* Checks (Doctor Findings) */
#issues:has(#checks:not([hidden])) { margin-bottom: 20px; }
#diagnostics:has(#checks:not([hidden])) { margin-top: 24px; border-top: 1px solid var(--border); }
#diagnostics #checks { padding: 12px 0; background: transparent; border: 0; }
#checks:has(#checks-status > span) { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; }
#checks:has(#checks-status > span) .section-head { margin: 0; }
#checks:has(#checks-status > span) #findings { display: contents; }
#checks-status { display: inline-flex; gap: 6px; }
[data-focus="show-passed"] { color: var(--muted-foreground); }
[data-focus="show-passed"][aria-expanded="true"] svg { transform: rotate(180deg); }
.findings { flex: 1 1 100%; min-width: 0; list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); gap: 8px; }
.finding { display: flex; gap: 8px; padding: 8px 12px; border: 1px solid var(--border); border-radius: var(--radius-md); }
.finding:not(.lvl-ok) { grid-column: 1 / -1; }
.finding.lvl-ok { padding: 4px 8px; }
.finding.lvl-ok .finding-body { gap: 0; }
.finding .ui-status { height: 21px; }
.finding.lvl-fail { border-color: transparent; background: var(--danger-soft); }
.finding.lvl-warn { border-color: transparent; background: var(--warning-soft); }
.finding-body { min-width: 0; display: flex; flex-direction: column; gap: 4px; overflow-wrap: anywhere; }
.finding-fix { color: var(--muted-foreground); font-size: 12px; }
.finding-id { color: var(--subtle-foreground); font-size: 11px; font-family: var(--mono); }
.finding-ask { margin-top: 4px; }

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
.sk-actions { width: 268px; max-width: 100%; height: 32px; }
.sk-summary { width: min(100%, 296px); height: 20px; }
.sk-overview { height: 132px; }
.sk-desktops { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 188px), 1fr)); gap: 16px; }
.sk-card { aspect-ratio: 16 / 10; height: auto; }
.sk-checks { width: 100%; height: 20px; }
.wrap:has(.sk-card) .foot { visibility: hidden; }
.foot { display: flex; flex-wrap: wrap; gap: 8px 16px; justify-content: space-between; margin-top: 12px; overflow-wrap: anywhere; }
#layout-path:empty { display: none; }

@media (min-width: 960px) {
  .display:only-child { display: grid; grid-template-columns: 188px minmax(0, 1fr); align-items: start; gap: 16px 28px; }
  .display:only-child .card-head { align-content: start; grid-column: 1; grid-row: 1; }
  .display:only-child .card-head .count { width: 100%; margin-left: 30px; }
  .display:only-child > :not(.card-head) { grid-column: 2; }
  .arr + .locations ul { min-height: 74px; }
}

@media (max-width: 820px) {
  .layout-head { gap: 12px; margin-bottom: 20px; }
  .desk-top { gap: 16px 24px; padding: 16px; }
  .locations ul { gap: 6px; }
  .location-row { padding: 6px 8px; gap: 4px 8px; }
}

@media (prefers-reduced-motion: reduce) {
  .arr-screen, .location-row { transition: none; }
}

@media (max-width: 560px) {
  :root { --gutter: 16px; }
  .top-in { padding: 16px var(--gutter) 8px; gap: 8px; }
  .header-bar .top-in { min-height: 0; padding: 12px var(--gutter); }
  .wrap { padding: 12px var(--gutter) 32px; }
  .hide-sm { display: none; }
  .cards, .display-row { gap: 20px; }
  #h-desk { font-size: 20px; }
  .meta { gap: 6px 12px; }
  .brand { gap: 8px; }
  .tagline { display: none; }
  .brand .logo { width: 34px; height: 34px; }
  .brand h1 { font-size: 16px; }
  #updated { display: none; }
  .actions { width: 100%; }
  .actions .ui-btn { flex: 1 1 auto; height: 36px; }
  .sk-actions { width: 100%; height: 36px; }
  .sk-overview { height: 204px; }
  .sk-desktops { grid-template-columns: 45% 1fr; }
  .sk-card:nth-child(even) { height: 36px; align-self: center; }
  .panel, .desk-top { padding: 12px; }
  .arr { gap: 8px; width: 100%; flex-direction: row; align-items: center; justify-content: space-between; }
  .arr figcaption { flex: none; max-width: 32%; }
  .location-row { font-size: 12px; }
  .location-app b { font-size: 13px; }
  .location-icon { width: 26px; height: 26px; }
  .location-pair { gap: 5px; }
  .spaces { display: flex; flex-direction: column; max-width: none; gap: 16px; }
  .space:not(.space-dense) { display: grid; grid-template-columns: 45% minmax(0, 1fr); align-items: center; gap: 16px; }
  .space-info { gap: 4px; }
  .space-cap { gap: 6px; }
  .space-cap .faint, .win-name, .win-state, .win-detail { display: none; }
  .win-body { flex-direction: column; padding: 2px; }
  .space-apps { display: block; overflow-wrap: anywhere; color: var(--muted-foreground); font-size: 13px; }
  .space-notes { margin: 0; }
  .space-notes .origin b { display: block; color: var(--foreground); font-weight: 500; font-size: 13px; }
  .foot { gap: 4px; }
}
`

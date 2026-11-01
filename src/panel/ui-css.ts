// Generated from the shared UI component library (commit 975a5950e856). Do not edit by hand: run its
// add script again with --inline to update. Components: base, spinner, button, badge, lang-switch, dialog, toast, empty, skeleton, note, status-dot.

/** Role declarations of the teal theme in light mode, such as `--primary: #0E8C88;`, ready for a rule body. */
export const UI_TOKENS_LIGHT = `--duration-fast: 120ms; --duration-base: 160ms; --duration-slow: 200ms; --ease-out: cubic-bezier(0.2, 0, 0, 1); --ease-in: cubic-bezier(0.4, 0, 1, 1); --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 10px; --radius-pill: 9999px; --background: #F9F9FB; --foreground: #1C2024; --sidebar: #F9F9FB; --card: #FCFCFD; --card-foreground: #1C2024; --popover: #FCFCFD; --popover-foreground: #1C2024; --muted: #F0F0F3; --muted-foreground: #60646C; --subtle-foreground: #8B8D98; --border: #E0E1E6; --border-strong: #CDCED6; --input: #D9D9E0; --hover: #F9F9FB; --primary: #0E8C88; --primary-foreground: #FFFFFF; --accent: color-mix(in srgb, #2BA5A0 12%, #FCFCFD); --accent-foreground: #04706D; --selected: color-mix(in srgb, #2BA5A0 12%, #FCFCFD); --nav-active: color-mix(in srgb, #2BA5A0 15%, transparent); --nav-active-foreground: #04706D; --link: #04706D; --ring: #37A29D; --page-tint: linear-gradient(color-mix(in srgb, #2BA5A0 10%, #F9F9FB) 0, #F9F9FB 180px); --track: #E8E8EC; --success: #27A644; --warning: #F0BF00; --danger: #EB5757; --info: #4EA7FC; --success-soft: color-mix(in srgb, #27A644 16%, transparent); --warning-soft: color-mix(in srgb, #F0BF00 20%, transparent); --danger-soft: color-mix(in srgb, #EB5757 16%, transparent); --warning-text: #A44D00; --danger-text: #641723; --disabled: #F0F0F3; --disabled-foreground: #B9BBC6; --chart-1: #2BA5A0; --chart-2: #4EA7FC; --chart-3: #27A644; --chart-4: #F0BF00; --chart-5: #FC7840; --tint: #F0FBFA; --tint-border: #A7E4E0; --shadow-accent: 0 12px 26px -14px #A7E4E0; --plate: #F7F2E8; --plate-border: #D7CCBA; --success-text: #193B2D; --primary-hover: #007D79; --primary-active: #006E6B; --secondary: #1C2024; --secondary-foreground: #FCFCFD; --secondary-hover: color-mix(in srgb, #1C2024 86%, #FCFCFD); --secondary-active: color-mix(in srgb, #1C2024 76%, #FCFCFD); --active: #F0F0F3; --accent-hover: color-mix(in srgb, #2BA5A0 18%, #FCFCFD); --accent-active: color-mix(in srgb, #2BA5A0 23%, #FCFCFD); --ring-halo: color-mix(in srgb, #37A29D 30%, transparent); --danger-solid: #D93B3B; --danger-solid-foreground: #FFFFFF; --danger-solid-hover: #C42F30; --danger-solid-active: #AE2526; --danger-soft-hover: color-mix(in srgb, #EB5757 24%, transparent); --danger-halo: color-mix(in srgb, #EB5757 22%, transparent); --info-soft: color-mix(in srgb, #4EA7FC 16%, transparent); --info-text: #113264; --overlay: color-mix(in srgb, #000000 40%, transparent); --shadow-popover: 0 12px 32px -12px rgba(0, 0, 0, 0.22), 0 2px 6px -2px rgba(0, 0, 0, 0.08); --nav-hover: color-mix(in srgb, #1C2024 6%, transparent); --nav-pressed: color-mix(in srgb, #1C2024 10%, transparent);`

/** The same roles in dark mode. */
export const UI_TOKENS_DARK = `--duration-fast: 120ms; --duration-base: 160ms; --duration-slow: 200ms; --ease-out: cubic-bezier(0.2, 0, 0, 1); --ease-in: cubic-bezier(0.4, 0, 1, 1); --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 10px; --radius-pill: 9999px; --background: #111113; --foreground: #EDEEF0; --sidebar: #111113; --card: #212225; --card-foreground: #EDEEF0; --popover: #212225; --popover-foreground: #EDEEF0; --muted: #272A2D; --muted-foreground: #B0B4BA; --subtle-foreground: #696E77; --border: #2E3135; --border-strong: #43484E; --input: #363A3F; --hover: #272A2D; --primary: #0E8C88; --primary-foreground: #FFFFFF; --accent: color-mix(in srgb, #34ABA6 20%, #212225); --accent-foreground: #89C7C3; --selected: color-mix(in srgb, #34ABA6 20%, #212225); --nav-active: color-mix(in srgb, #34ABA6 24%, transparent); --nav-active-foreground: #89C7C3; --link: #89C7C3; --ring: #289591; --page-tint: linear-gradient(color-mix(in srgb, #34ABA6 10%, #111113) 0, #111113 180px); --track: #2E3135; --success: #27A644; --warning: #F0BF00; --danger: #EB5757; --info: #4EA7FC; --success-soft: color-mix(in srgb, #27A644 16%, transparent); --warning-soft: color-mix(in srgb, #F0BF00 20%, transparent); --danger-soft: color-mix(in srgb, #EB5757 16%, transparent); --warning-text: #FFCA16; --danger-text: #FF9592; --disabled: #212225; --disabled-foreground: #5A6169; --chart-1: #34ABA6; --chart-2: #4EA7FC; --chart-3: #27A644; --chart-4: #F0BF00; --chart-5: #FC7840; --tint: #05211F; --tint-border: #015F5C; --shadow-accent: none; --plate: #1A1712; --plate-border: #3B362D; --success-text: #3DD68C; --primary-hover: #007D79; --primary-active: #006E6B; --secondary: #EDEEF0; --secondary-foreground: #111113; --secondary-hover: color-mix(in srgb, #EDEEF0 86%, #212225); --secondary-active: color-mix(in srgb, #EDEEF0 76%, #212225); --active: #2E3135; --accent-hover: color-mix(in srgb, #34ABA6 23%, #212225); --accent-active: color-mix(in srgb, #34ABA6 26%, #212225); --ring-halo: color-mix(in srgb, #289591 18%, transparent); --danger-solid: #D93B3B; --danger-solid-foreground: #FFFFFF; --danger-solid-hover: #C42F30; --danger-solid-active: #AE2526; --danger-soft-hover: color-mix(in srgb, #EB5757 26%, transparent); --danger-halo: color-mix(in srgb, #EB5757 30%, transparent); --info-soft: color-mix(in srgb, #4EA7FC 16%, transparent); --info-text: #70B8FF; --overlay: color-mix(in srgb, #000000 60%, transparent); --shadow-popover: 0 16px 40px -12px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.06); --nav-hover: color-mix(in srgb, #EDEEF0 6%, transparent); --nav-pressed: color-mix(in srgb, #EDEEF0 10%, transparent);`

/** The components' rules (`ui-*` classes); they read only the roles above. */
export const UI_CSS = `.ui-root {
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
  font-size: 13px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  color: var(--foreground);
  background: var(--background);
  -webkit-font-smoothing: antialiased;
}
.ui-root *, .ui-root *::before, .ui-root *::after { box-sizing: border-box; }
.ui-root :where(input, button, textarea, select) { font: inherit; }
.ui-num { font-variant-numeric: tabular-nums; }
.ui-sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.ui-spinner {
  display: inline-block;
  width: 1em;
  height: 1em;
  flex: none;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  opacity: 0.8;
  animation: ui-spin 0.7s linear infinite;
}
.ui-spinner-sm { width: 12px; height: 12px; border-width: 1.5px; }
.ui-spinner-lg { width: 20px; height: 20px; }
@keyframes ui-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ui-spinner { animation-duration: 1.8s; } }
.ui-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 28px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--foreground);
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  user-select: none;
  outline: none;
  transition: background-color var(--duration-fast), border-color var(--duration-fast), color var(--duration-fast), box-shadow var(--duration-fast);
}
.ui-btn > svg { width: 16px; height: 16px; flex: none; }
.ui-btn-xs { height: 20px; padding: 0 4px; gap: 4px; border-radius: 4px; font-size: 11px; }
.ui-btn-xs > svg { width: 12px; height: 12px; }
.ui-btn-sm { height: 24px; padding: 0 8px; gap: 4px; font-size: 12px; }
.ui-btn-sm > svg { width: 14px; height: 14px; }
.ui-btn-lg { height: 32px; padding: 0 16px; font-size: 14px; }
.ui-btn-icon { width: 28px; padding: 0; }
.ui-btn-icon.ui-btn-xs { width: 20px; }
.ui-btn-icon.ui-btn-sm { width: 24px; }
.ui-btn-icon.ui-btn-lg { width: 32px; }
.ui-btn-default { background: var(--primary); color: var(--primary-foreground); border-radius: var(--radius-pill); box-shadow: var(--shadow-accent); }
.ui-btn-default:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--primary-hover); }
.ui-btn-default:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--primary-active); }
.ui-btn-secondary { background: var(--secondary); color: var(--secondary-foreground); }
.ui-btn-secondary:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--secondary-hover); }
.ui-btn-secondary:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--secondary-active); }
.ui-btn-outline { background: var(--card); border-color: var(--input); }
.ui-btn-outline:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--hover); border-color: var(--border-strong); }
.ui-btn-outline:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--active); border-color: var(--border-strong); }
.ui-btn-ghost:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--hover); }
.ui-btn-ghost:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--active); }
.ui-btn-soft { background: var(--accent); color: var(--accent-foreground); }
.ui-btn-soft:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--accent-hover); }
.ui-btn-soft:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--accent-active); }
.ui-btn-link { height: auto; padding: 0; border: 0; border-radius: 4px; color: var(--link); }
.ui-btn-link:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { text-decoration: underline; text-underline-offset: 3px; }
.ui-btn-link:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { opacity: 0.75; }
.ui-btn-danger.ui-btn-default { background: var(--danger-solid); color: var(--danger-solid-foreground); box-shadow: none; }
.ui-btn-danger.ui-btn-default:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--danger-solid-hover); }
.ui-btn-danger.ui-btn-default:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--danger-solid-active); }
.ui-btn-danger:is(.ui-btn-outline, .ui-btn-ghost, .ui-btn-link) { color: var(--danger-text); }
.ui-btn-danger.ui-btn-outline { border-color: color-mix(in srgb, var(--danger) 45%, var(--input)); }
.ui-btn-danger:is(.ui-btn-outline, .ui-btn-ghost):is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--danger-soft); }
.ui-btn-danger:is(.ui-btn-outline, .ui-btn-ghost):is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--danger-soft-hover); }
.ui-btn-danger.ui-btn-soft { background: var(--danger-soft); color: var(--danger-text); }
.ui-btn-danger.ui-btn-soft:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--danger-soft-hover); }
.ui-btn-danger.ui-btn-soft:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: color-mix(in srgb, var(--danger) 32%, transparent); }
.ui-btn:is(:focus-visible, [data-force="focus"]) { border-color: var(--ring); box-shadow: 0 0 0 3px var(--ring-halo); }
.ui-btn-danger:is(:focus-visible, [data-force="focus"]) { border-color: var(--danger); box-shadow: 0 0 0 3px var(--danger-halo); }
.ui-btn-link:is(:focus-visible, [data-force="focus"]) { box-shadow: 0 0 0 2px var(--ring); }
.ui-btn:is(:disabled, [aria-disabled="true"], [data-force="disabled"]):not([aria-busy="true"]) {
  background: var(--disabled);
  color: var(--disabled-foreground);
  border-color: var(--border);
  box-shadow: none;
  cursor: not-allowed;
}
.ui-btn:is(.ui-btn-ghost, .ui-btn-link):is(:disabled, [aria-disabled="true"], [data-force="disabled"]):not([aria-busy="true"]) {
  background: transparent;
  border-color: transparent;
}
.ui-btn[aria-busy="true"] { cursor: progress; }
.ui-btn[aria-busy="true"] > :not(.ui-btn-spinner) { visibility: hidden; }
.ui-btn-spinner { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
.ui-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: var(--muted);
  color: var(--muted-foreground);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  text-decoration: none;
  vertical-align: middle;
}
.ui-badge-sm { height: 16px; padding: 0 4px; font-size: 11px; }
.ui-badge-pill { border-radius: var(--radius-pill); }
.ui-badge > svg { width: 12px; height: 12px; flex: none; }
.ui-badge-accent { background: var(--accent); color: var(--accent-foreground); }
.ui-badge-solid { background: var(--primary); color: var(--primary-foreground); }
.ui-badge-outline { background: transparent; border-color: var(--border-strong); color: var(--muted-foreground); }
.ui-badge-success { background: var(--success-soft); color: var(--success-text); }
.ui-badge-warning { background: var(--warning-soft); color: var(--warning-text); }
.ui-badge-danger { background: var(--danger-soft); color: var(--danger-text); }
.ui-badge-info { background: var(--info-soft); color: var(--info-text); }
.ui-badge-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }
.ui-badge-success .ui-badge-dot { background: var(--success); }
.ui-badge-warning .ui-badge-dot { background: var(--warning); }
.ui-badge-danger .ui-badge-dot { background: var(--danger); }
.ui-badge-info .ui-badge-dot { background: var(--info); }
.ui-badge-accent .ui-badge-dot { background: var(--ring); }
:is(a, button).ui-badge { cursor: pointer; outline: none; font-family: inherit; transition: box-shadow var(--duration-fast); }
:is(a, button).ui-badge:is(:hover, [data-force="hover"]) { box-shadow: inset 0 0 0 999px color-mix(in srgb, currentColor 8%, transparent); }
:is(a, button).ui-badge:is(:active, [data-force="active"]) { box-shadow: inset 0 0 0 999px color-mix(in srgb, currentColor 14%, transparent); }
:is(a, button).ui-badge:is(:focus-visible, [data-force="focus"]) { border-color: var(--ring); box-shadow: 0 0 0 3px var(--ring-halo); }
:is(a, button).ui-badge[aria-pressed="true"] { background: var(--accent); color: var(--accent-foreground); }
.ui-lang {
  display: inline-flex;
  align-items: center;
  gap: 0;
  height: 28px;
  padding: 0;
  border: 1px solid var(--input);
  border-radius: 6px;
  background: var(--card);
}
.ui-lang-item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 26px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background-color: transparent;
  background-clip: padding-box;
  color: var(--muted-foreground);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  outline: none;
  transition: background-color var(--duration-fast), color var(--duration-fast), box-shadow var(--duration-fast);
}
.ui-lang-sm { height: 24px; }
.ui-lang-sm .ui-lang-item { height: 22px; min-width: 24px; padding: 0 4px; font-size: 11px; }
.ui-lang-item:is(:hover, [data-force="hover"]):not([aria-current="true"], [aria-disabled="true"]) { background-color: var(--nav-hover); color: var(--foreground); }
.ui-lang-item:is(:active, [data-force="active"]):not([aria-current="true"], [aria-disabled="true"]) { background-color: var(--nav-pressed); color: var(--foreground); }
.ui-lang-item[aria-current="true"] { background-color: var(--accent); color: var(--accent-foreground); }
.ui-lang-item:is(:focus-visible, [data-force="focus"]) { border-color: var(--ring); box-shadow: 0 0 0 3px var(--ring-halo); }
.ui-lang-item:is([aria-disabled="true"], [data-force="disabled"]) { background-color: transparent; color: var(--disabled-foreground); cursor: not-allowed; }
.ui-dialog {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  flex-direction: column;
  width: min(520px, calc(100vw - 32px));
  height: fit-content;
  max-height: calc(100vh - 64px);
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--popover);
  color: var(--popover-foreground);
  box-shadow: var(--shadow-popover);
  outline: none;
}
dialog.ui-dialog:not([open]) { display: none; }
.ui-dialog-sm { width: min(400px, calc(100vw - 32px)); }
.ui-dialog-lg { width: min(720px, calc(100vw - 32px)); }
.ui-dialog::backdrop { background: var(--overlay); }
.ui-dialog-overlay { position: fixed; inset: 0; z-index: 50; background: var(--overlay); }
.ui-dialog-header { display: flex; flex-direction: column; gap: 4px; padding: 16px 48px 0 20px; }
.ui-dialog-title { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.4; }
.ui-dialog-description { margin: 0; font-size: 13px; color: var(--muted-foreground); }
.ui-dialog-body { padding: 12px 20px; overflow: auto; }
.ui-dialog-footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px 16px; }
.ui-dialog-close { position: absolute; top: 12px; right: 12px; }
dialog.ui-dialog[open], .ui-dialog[data-state="open"] { animation: ui-dialog-in var(--duration-base) var(--ease-out); }
dialog.ui-dialog[open]::backdrop, .ui-dialog-overlay[data-state="open"] { animation: ui-fade-in var(--duration-base) var(--ease-out); }
@keyframes ui-dialog-in { from { opacity: 0; transform: scale(0.97); } }
@keyframes ui-fade-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  dialog.ui-dialog[open], .ui-dialog[data-state="open"], dialog.ui-dialog[open]::backdrop, .ui-dialog-overlay[data-state="open"] { animation: none; }
}
.ui-toast-viewport {
  position: fixed;
  inset: auto 16px 16px auto;
  z-index: 100;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(360px, calc(100vw - 32px));
  max-height: 100dvh;
  margin: 0;
  padding: 0;
  overflow: visible;
  border: 0;
  background: transparent;
  color: inherit;
  list-style: none;
  outline: none;
}
.ui-toast-viewport[popover]:not(:popover-open) { display: none; }
.ui-toast {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--popover);
  color: var(--popover-foreground);
  box-shadow: var(--shadow-popover);
  font-size: 13px;
  line-height: 1.5;
}
.ui-toast-icon { display: inline-flex; flex: none; width: 16px; height: 20px; align-items: center; }
.ui-toast-icon > svg { width: 16px; height: 16px; }
.ui-toast-success .ui-toast-icon { color: var(--success); }
.ui-toast-warning .ui-toast-icon { color: var(--warning); }
.ui-toast-danger .ui-toast-icon { color: var(--danger); }
.ui-toast-info .ui-toast-icon { color: var(--info); }
.ui-toast-content { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 4px; }
.ui-toast-title { margin: 0; font-weight: 600; }
.ui-toast-description { margin: 0; font-size: 12px; color: var(--muted-foreground); }
.ui-toast-action { flex: none; align-self: center; }
.ui-toast-close { flex: none; margin: -4px -4px 0 0; }
.ui-toast:is([data-toast], [data-state="open"]) { animation: ui-toast-in var(--duration-slow) var(--ease-out); }
.ui-toast[data-state="closed"] { animation: ui-toast-out var(--duration-fast) var(--ease-in) forwards; }
.ui-toast[data-swipe="move"] { transform: translateX(var(--radix-toast-swipe-move-x)); }
.ui-toast[data-swipe="cancel"] { transform: translateX(0); transition: transform var(--duration-slow) var(--ease-out); }
.ui-toast[data-swipe="end"] { animation: ui-toast-swipe var(--duration-fast) var(--ease-in) forwards; }
@keyframes ui-toast-in { from { opacity: 0; transform: translateX(16px); } }
@keyframes ui-toast-out { to { opacity: 0; } }
@keyframes ui-toast-swipe { from { transform: translateX(var(--radix-toast-swipe-end-x)); } to { transform: translateX(100%); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ui-toast, .ui-toast:is([data-toast], [data-state], [data-swipe]) { animation: none; transition: none; } }
.ui-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  min-width: 0;
  padding: 32px 16px;
  text-align: center;
}
.ui-empty-bordered { border: 1px dashed var(--border-strong); border-radius: 8px; }
.ui-empty-sm { gap: 12px; padding: 16px 12px; }
.ui-empty-header { display: flex; flex-direction: column; align-items: center; gap: 4px; max-width: 360px; }
.ui-empty-media {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  margin-bottom: 8px;
  border-radius: 8px;
  background: var(--muted);
  color: var(--muted-foreground);
}
.ui-empty-media > svg { width: 20px; height: 20px; }
.ui-empty-sm .ui-empty-media { width: 32px; height: 32px; margin-bottom: 4px; border-radius: 6px; }
.ui-empty-sm .ui-empty-media > svg { width: 16px; height: 16px; }
.ui-empty-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.4; color: var(--foreground); }
.ui-empty-description { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted-foreground); }
.ui-empty-sm .ui-empty-title { font-size: 13px; }
.ui-empty-sm .ui-empty-description { font-size: 12px; }
.ui-empty-content { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; }
.ui-skeleton {
  position: relative;
  display: block;
  overflow: hidden;
  width: 100%;
  height: 12px;
  border-radius: 4px;
  background: var(--muted);
}
.ui-skeleton::after {
  content: "";
  position: absolute;
  inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--card) 60%, transparent), transparent);
  animation: ui-skeleton-shimmer 1.6s ease-in-out infinite;
}
@keyframes ui-skeleton-shimmer { to { transform: translateX(100%); } }
@media (prefers-reduced-motion: reduce) {
  .ui-skeleton::after { animation: none; opacity: 0; }
}
.ui-skeleton-line { height: 12px; }
.ui-skeleton-circle { width: 32px; height: 32px; flex: none; border-radius: 50%; }
.ui-skeleton-circle.ui-skeleton-sm { width: 24px; height: 24px; }
.ui-skeleton-circle.ui-skeleton-lg { width: 40px; height: 40px; }
.ui-skeleton-rect { height: 80px; border-radius: 6px; }
.ui-skeleton-rect.ui-skeleton-sm { height: 48px; }
.ui-skeleton-rect.ui-skeleton-lg { height: 120px; border-radius: 8px; }
.ui-skeleton-line.ui-skeleton-sm { height: 8px; }
.ui-skeleton-line.ui-skeleton-lg { height: 16px; }
.ui-skeleton-text { display: flex; flex-direction: column; gap: 8px; width: 100%; }
.ui-skeleton-text > .ui-skeleton:last-child:not(:first-child) { width: 60%; }
.ui-note {
  display: grid;
  grid-template-columns: 16px 1fr;
  column-gap: 8px;
  row-gap: 4px;
  margin: 12px 0;
  padding: 8px 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--foreground);
}
.ui-note-icon { width: 16px; height: 16px; margin-top: 4px; grid-row: 1 / span 2; }
.ui-note-title { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.6; }
.ui-note-content { grid-column: 2; min-width: 0; }
.ui-note-content > :first-child { margin-top: 0; }
.ui-note-content > :last-child { margin-bottom: 0; }
.ui-note-content :where(code) { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.ui-note-content a { color: inherit; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; border-radius: 4px; outline: none; }
.ui-note-content a:is(:hover, [data-force="hover"]) { text-decoration-thickness: 2px; }
.ui-note-content a:is(:focus-visible, [data-force="focus"]) { box-shadow: 0 0 0 2px var(--ring); }
.ui-note-note { background: var(--info-soft); border-color: color-mix(in srgb, var(--info) 35%, transparent); }
.ui-note-note :is(.ui-note-icon, .ui-note-title) { color: var(--info-text); }
.ui-note-tip { background: var(--success-soft); border-color: color-mix(in srgb, var(--success) 35%, transparent); }
.ui-note-tip :is(.ui-note-icon, .ui-note-title) { color: var(--success-text); }
.ui-note-warning { background: var(--warning-soft); border-color: color-mix(in srgb, var(--warning) 40%, transparent); }
.ui-note-warning :is(.ui-note-icon, .ui-note-title) { color: var(--warning-text); }
.ui-note-danger { background: var(--danger-soft); border-color: color-mix(in srgb, var(--danger) 35%, transparent); }
.ui-note-danger :is(.ui-note-icon, .ui-note-title) { color: var(--danger-text); }
.ui-status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--foreground);
  white-space: nowrap;
}
.ui-status-sm { gap: 4px; font-size: 12px; }
.ui-status-dot {
  position: relative;
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: var(--subtle-foreground);
}
.ui-status-sm .ui-status-dot { width: 6px; height: 6px; }
.ui-status-success .ui-status-dot { background: var(--success); }
.ui-status-warning .ui-status-dot { background: var(--warning); }
.ui-status-danger .ui-status-dot { background: var(--danger); }
.ui-status-info .ui-status-dot { background: var(--info); }
.ui-status-pulse .ui-status-dot::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: inherit;
  animation: ui-status-pulse 1.6s ease-out infinite;
}
@keyframes ui-status-pulse {
  from { transform: scale(1); opacity: 0.6; }
  to { transform: scale(2.6); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .ui-status-pulse .ui-status-dot::after { animation: none; opacity: 0; }
}`

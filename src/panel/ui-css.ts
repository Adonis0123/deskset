// Generated from the shared UI component library (commit 219b593b3640). Do not edit by hand: run its
// add script again with --inline to update. Components: base, spinner, button, badge, lang-switch, dialog, toast, empty, skeleton, note, status-dot.

/** Theme-agnostic non-color base tokens (typography, spacing, radius, motion), ready for a `:root` rule body. */
export const UI_SHARED_TOKENS = `--font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Helvetica Neue", sans-serif; --font-mono: "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; --text-xs: 11px; --text-sm: 12px; --text-base: 13px; --text-md: 14px; --text-lg: 16px; --text-xl: 20px; --text-2xl: 24px; --text-display: 28px; --text-hero: 32px; --font-weight-regular: 400; --font-weight-medium: 500; --font-weight-semibold: 600; --leading-tight: 1.2; --leading-snug: 1.35; --leading-normal: 1.5; --leading-relaxed: 1.65; --tracking-display: -0.025em; --tracking-heading: -0.02em; --tracking-normal: 0; --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px; --space-12: 48px; --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 12px; --radius-2xl: 16px; --radius-panel: 20px; --radius-dock: 24px; --radius-pill: 9999px; --duration-fast: 120ms; --duration-exit: 150ms; --duration-base: 160ms; --duration-enter: 200ms; --duration-slow: 240ms; --ease-out: cubic-bezier(0.22, 1, 0.36, 1); --ease-in: cubic-bezier(0.4, 0, 1, 1);`

/** Role declarations of the teal theme in light mode, such as `--primary: #007D79;`, ready for a rule body. */
export const UI_TOKENS_LIGHT = `--font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Helvetica Neue", sans-serif; --font-mono: "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; --text-xs: 11px; --text-sm: 12px; --text-base: 13px; --text-md: 14px; --text-lg: 16px; --text-xl: 20px; --text-2xl: 24px; --text-display: 28px; --text-hero: 32px; --font-weight-regular: 400; --font-weight-medium: 500; --font-weight-semibold: 600; --leading-tight: 1.2; --leading-snug: 1.35; --leading-normal: 1.5; --leading-relaxed: 1.65; --tracking-display: -0.025em; --tracking-heading: -0.02em; --tracking-normal: 0; --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px; --space-12: 48px; --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 12px; --radius-2xl: 16px; --radius-panel: 20px; --radius-dock: 24px; --radius-pill: 9999px; --duration-fast: 120ms; --duration-exit: 150ms; --duration-base: 160ms; --duration-enter: 200ms; --duration-slow: 240ms; --ease-out: cubic-bezier(0.22, 1, 0.36, 1); --ease-in: cubic-bezier(0.4, 0, 1, 1); --background: #F9F9FB; --foreground: #1C2024; --sidebar: #F9F9FB; --card: #FCFCFD; --card-foreground: #1C2024; --popover: #FCFCFD; --popover-foreground: #1C2024; --muted: #F0F0F3; --muted-foreground: #60646C; --subtle-foreground: #8B8D98; --border: #E0E1E6; --border-strong: #CDCED6; --overlay-border: transparent; --input: #D9D9E0; --hover: #F9F9FB; --active: #F0F0F3; --primary: #007D79; --primary-foreground: #FFFFFF; --primary-hover: #006B68; --primary-active: #005A57; --secondary: #F0F0F3; --secondary-foreground: #1C2024; --secondary-hover: #E8E8EC; --secondary-active: #E0E1E6; --accent: color-mix(in srgb, #2BA5A0 12%, #FCFCFD); --accent-foreground: #04706D; --accent-hover: color-mix(in srgb, #2BA5A0 18%, #FCFCFD); --accent-active: color-mix(in srgb, #2BA5A0 23%, #FCFCFD); --selected: color-mix(in srgb, #2BA5A0 12%, #FCFCFD); --nav-active: color-mix(in srgb, #2BA5A0 15%, transparent); --nav-active-foreground: #04706D; --nav-hover: color-mix(in srgb, #1C2024 6%, transparent); --nav-pressed: color-mix(in srgb, #1C2024 10%, transparent); --link: #04706D; --ring: #37A29D; --ring-halo: color-mix(in srgb, #37A29D 28%, transparent); --page-tint: linear-gradient(180deg, color-mix(in srgb, #2BA5A0 7%, #F9F9FB) 0%, #F9F9FB 200px); --track: #E8E8EC; --success: #27A644; --warning: #D48806; --danger: #EB5757; --info: #4EA7FC; --success-soft: color-mix(in srgb, #27A644 16%, transparent); --warning-soft: color-mix(in srgb, #D48806 18%, transparent); --danger-soft: color-mix(in srgb, #EB5757 16%, transparent); --danger-soft-hover: color-mix(in srgb, #EB5757 24%, transparent); --danger-halo: color-mix(in srgb, #EB5757 22%, transparent); --info-soft: color-mix(in srgb, #4EA7FC 16%, transparent); --success-text: #193B2D; --warning-text: #944600; --danger-text: #641723; --info-text: #113264; --danger-solid: #CE2C31; --danger-solid-foreground: #FFFFFF; --danger-solid-hover: #B82328; --danger-solid-active: #A01C20; --disabled: #F0F0F3; --disabled-foreground: #8B8D98; --chart-1: #2BA5A0; --chart-2: #0090FF; --chart-3: #30A46C; --chart-4: #0D74CE; --chart-5: #80838D; --tint: #F0FBFA; --tint-border: #A7E4E0; --shadow-accent: none; --plate: #F7F2E8; --plate-border: #D7CCBA; --overlay: color-mix(in srgb, #1C2024 38%, transparent); --shadow-popover: 0 12px 32px -10px color-mix(in srgb, #1C2024 14%, transparent), 0 2px 8px -2px color-mix(in srgb, #1C2024 7%, transparent), 0 0 0 1px color-mix(in srgb, #1C2024 5%, transparent); --glass-bg: color-mix(in srgb, #FCFCFD 82%, transparent); --glass-border: color-mix(in srgb, #1C2024 8%, transparent); --glass-blur: blur(18px) saturate(160%); --glass-shadow: 0 8px 28px -10px color-mix(in srgb, #1C2024 12%, transparent), 0 1px 3px color-mix(in srgb, #1C2024 5%, transparent);`

/** The same roles in dark mode. */
export const UI_TOKENS_DARK = `--font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Helvetica Neue", sans-serif; --font-mono: "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; --text-xs: 11px; --text-sm: 12px; --text-base: 13px; --text-md: 14px; --text-lg: 16px; --text-xl: 20px; --text-2xl: 24px; --text-display: 28px; --text-hero: 32px; --font-weight-regular: 400; --font-weight-medium: 500; --font-weight-semibold: 600; --leading-tight: 1.2; --leading-snug: 1.35; --leading-normal: 1.5; --leading-relaxed: 1.65; --tracking-display: -0.025em; --tracking-heading: -0.02em; --tracking-normal: 0; --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px; --space-12: 48px; --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 12px; --radius-2xl: 16px; --radius-panel: 20px; --radius-dock: 24px; --radius-pill: 9999px; --duration-fast: 120ms; --duration-exit: 150ms; --duration-base: 160ms; --duration-enter: 200ms; --duration-slow: 240ms; --ease-out: cubic-bezier(0.22, 1, 0.36, 1); --ease-in: cubic-bezier(0.4, 0, 1, 1); --background: #111113; --foreground: #EDEEF0; --sidebar: #111113; --card: #212225; --card-foreground: #EDEEF0; --popover: #212225; --popover-foreground: #EDEEF0; --muted: #272A2D; --muted-foreground: #B0B4BA; --subtle-foreground: #696E77; --border: #2E3135; --border-strong: #43484E; --overlay-border: #363A3F; --input: #363A3F; --hover: #272A2D; --active: #2E3135; --primary: #007D79; --primary-foreground: #FFFFFF; --primary-hover: #006B68; --primary-active: #005A57; --secondary: #272A2D; --secondary-foreground: #EDEEF0; --secondary-hover: #2E3135; --secondary-active: #363A3F; --accent: color-mix(in srgb, #34ABA6 20%, #212225); --accent-foreground: #89C7C3; --accent-hover: color-mix(in srgb, #34ABA6 23%, #212225); --accent-active: color-mix(in srgb, #34ABA6 26%, #212225); --selected: color-mix(in srgb, #34ABA6 20%, #212225); --nav-active: color-mix(in srgb, #34ABA6 24%, transparent); --nav-active-foreground: #89C7C3; --nav-hover: color-mix(in srgb, #EDEEF0 6%, transparent); --nav-pressed: color-mix(in srgb, #EDEEF0 10%, transparent); --link: #89C7C3; --ring: #289591; --ring-halo: color-mix(in srgb, #289591 18%, transparent); --page-tint: linear-gradient(180deg, color-mix(in srgb, #34ABA6 12%, #111113) 0%, #111113 220px); --track: #2E3135; --success: #27A644; --warning: #D48806; --danger: #EB5757; --info: #4EA7FC; --success-soft: color-mix(in srgb, #27A644 16%, transparent); --warning-soft: color-mix(in srgb, #D48806 20%, transparent); --danger-soft: color-mix(in srgb, #EB5757 16%, transparent); --danger-soft-hover: color-mix(in srgb, #EB5757 26%, transparent); --danger-halo: color-mix(in srgb, #EB5757 30%, transparent); --info-soft: color-mix(in srgb, #4EA7FC 16%, transparent); --success-text: #3DD68C; --warning-text: #FFCA16; --danger-text: #FF9592; --info-text: #70B8FF; --danger-solid: #CE2C31; --danger-solid-foreground: #FFFFFF; --danger-solid-hover: #B82328; --danger-solid-active: #A01C20; --disabled: #212225; --disabled-foreground: #696E77; --chart-1: #34ABA6; --chart-2: #3B9EFF; --chart-3: #33B074; --chart-4: #70B8FF; --chart-5: #777B84; --tint: #05211F; --tint-border: #015F5C; --shadow-accent: none; --plate: #1A1712; --plate-border: #3B362D; --overlay: color-mix(in srgb, #111113 70%, transparent); --shadow-popover: none; --glass-bg: color-mix(in srgb, #18191B 78%, transparent); --glass-border: color-mix(in srgb, #EDEEF0 10%, transparent); --glass-blur: blur(18px) saturate(160%); --glass-shadow: none;`

/** Theme-agnostic `:root` base tokens followed by the components' rules (`ui-*` classes); colors still come from the roles above. */
export const UI_CSS = `:root { --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Helvetica Neue", sans-serif; --font-mono: "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; --text-xs: 11px; --text-sm: 12px; --text-base: 13px; --text-md: 14px; --text-lg: 16px; --text-xl: 20px; --text-2xl: 24px; --text-display: 28px; --text-hero: 32px; --font-weight-regular: 400; --font-weight-medium: 500; --font-weight-semibold: 600; --leading-tight: 1.2; --leading-snug: 1.35; --leading-normal: 1.5; --leading-relaxed: 1.65; --tracking-display: -0.025em; --tracking-heading: -0.02em; --tracking-normal: 0; --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px; --space-12: 48px; --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 12px; --radius-2xl: 16px; --radius-panel: 20px; --radius-dock: 24px; --radius-pill: 9999px; --duration-fast: 120ms; --duration-exit: 150ms; --duration-base: 160ms; --duration-enter: 200ms; --duration-slow: 240ms; --ease-out: cubic-bezier(0.22, 1, 0.36, 1); --ease-in: cubic-bezier(0.4, 0, 1, 1); }
.ui-root {
  font-family: var(--font-sans);
  font-size: var(--text-base);
  line-height: var(--leading-normal);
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
@media (prefers-reduced-motion: reduce) {
  .ui-root :is(button, a, input, select, textarea, [class*="ui-"]) {
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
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
  gap: var(--space-2);
  height: 28px;
  padding: 0 var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius-lg);
  background: transparent;
  color: var(--foreground);
  font-size: var(--text-base);
  font-weight: var(--font-weight-medium);
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  user-select: none;
  outline: none;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out),
    transform var(--duration-fast) var(--ease-out);
}
.ui-btn > svg { width: 16px; height: 16px; flex: none; }
.ui-btn-xs { height: 20px; padding: 0 var(--space-1); gap: var(--space-1); border-radius: var(--radius-sm); font-size: var(--text-xs); }
.ui-btn-xs > svg { width: 12px; height: 12px; }
.ui-btn-sm { height: 24px; padding: 0 var(--space-2); gap: var(--space-1); border-radius: var(--radius-md); font-size: var(--text-sm); }
.ui-btn-sm > svg { width: 14px; height: 14px; }
.ui-btn-lg { height: 32px; padding: 0 var(--space-4); font-size: var(--text-md); }
.ui-btn-icon { width: 28px; padding: 0; }
.ui-btn-icon.ui-btn-xs { width: 20px; }
.ui-btn-icon.ui-btn-sm { width: 24px; }
.ui-btn-icon.ui-btn-lg { width: 32px; }
.ui-btn:not(.ui-btn-link):is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) {
  transform: scale(0.97);
}
.ui-btn-default { background: var(--primary); color: var(--primary-foreground); }
.ui-btn-default:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--primary-hover); }
.ui-btn-default:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--primary-active); }
.ui-btn-secondary { background: var(--secondary); color: var(--secondary-foreground); border-color: var(--border); }
.ui-btn-secondary:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--secondary-hover); border-color: var(--border-strong); }
.ui-btn-secondary:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--secondary-active); border-color: var(--border-strong); }
.ui-btn-outline { background: var(--card); border-color: var(--input); }
.ui-btn-outline:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--hover); border-color: var(--border-strong); }
.ui-btn-outline:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--active); border-color: var(--border-strong); }
.ui-btn-ghost:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--hover); }
.ui-btn-ghost:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--active); }
.ui-btn-soft { background: var(--accent); color: var(--accent-foreground); }
.ui-btn-soft:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--accent-hover); }
.ui-btn-soft:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { background: var(--accent-active); }
.ui-btn-link { height: auto; padding: 0; border: 0; border-radius: var(--radius-sm); color: var(--link); }
.ui-btn-link:is(:hover, [data-force="hover"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { text-decoration: underline; text-underline-offset: 3px; }
.ui-btn-link:is(:active, [data-force="active"]):not(:disabled, [aria-disabled="true"], [aria-busy="true"]) { opacity: 0.75; }
.ui-btn-danger.ui-btn-default { background: var(--danger-solid); color: var(--danger-solid-foreground); }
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
@media (prefers-reduced-motion: reduce) {
  .ui-btn { transition: none; }
  .ui-btn:not(.ui-btn-link):is(:active, [data-force="active"]) { transform: none; }
}
.ui-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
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
:is(a, button).ui-badge { cursor: pointer; outline: none; font-family: inherit; transition: box-shadow var(--duration-fast) var(--ease-out); }
:is(a, button).ui-badge:is(:hover, [data-force="hover"]) { box-shadow: inset 0 0 0 999px color-mix(in srgb, currentColor 8%, transparent); }
:is(a, button).ui-badge:is(:active, [data-force="active"]) { box-shadow: inset 0 0 0 999px color-mix(in srgb, currentColor 14%, transparent); }
:is(a, button).ui-badge:is(:focus-visible, [data-force="focus"]) { border-color: var(--ring); box-shadow: 0 0 0 3px var(--ring-halo); }
:is(a, button).ui-badge[aria-pressed="true"] { background: var(--accent); color: var(--accent-foreground); }
@media (prefers-reduced-motion: reduce) { :is(a, button).ui-badge { transition: none; } }
.ui-lang {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0;
  height: 28px;
  padding: 0;
  border: 1px solid var(--input);
  border-radius: var(--radius-md);
  background: var(--card);
}
.ui-lang-item {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 26px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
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
  transition: background-color var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out), box-shadow var(--duration-fast) var(--ease-out);
}
.ui-lang-sm { height: 24px; }
.ui-lang-sm .ui-lang-item { height: 22px; min-width: 24px; padding: 0 4px; font-size: 11px; }
.ui-lang-item:is(:hover, [data-force="hover"]):not([aria-current="true"], [aria-disabled="true"]) { background-color: var(--nav-hover); color: var(--foreground); }
.ui-lang-item:is(:active, [data-force="active"]):not([aria-current="true"], [aria-disabled="true"]) { background-color: var(--nav-pressed); color: var(--foreground); }
.ui-lang-item[aria-current="true"] { background-color: var(--accent); color: var(--accent-foreground); }
.ui-lang-glide {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background-color: var(--accent);
  background-clip: padding-box;
  pointer-events: none;
  transform-origin: 0 0;
}
.ui-lang-item[data-gliding][aria-current="true"] { background-color: transparent; }
.ui-lang-item:is(:focus-visible, [data-force="focus"]) { border-color: var(--ring); box-shadow: 0 0 0 3px var(--ring-halo); }
.ui-lang-item:is([aria-disabled="true"], [data-force="disabled"]) { background-color: transparent; color: var(--disabled-foreground); cursor: not-allowed; }
@media (prefers-reduced-motion: reduce) {
  .ui-lang-item { transition: none; }
  .ui-lang-glide { display: none; }
}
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
  border: 1px solid var(--overlay-border);
  border-radius: var(--radius-xl);
  background: var(--popover);
  color: var(--popover-foreground);
  box-shadow: var(--shadow-popover);
  outline: none;
}
.ui-dialog-sm { width: min(400px, calc(100vw - 32px)); }
.ui-dialog-lg { width: min(720px, calc(100vw - 32px)); }
dialog.ui-dialog {
  opacity: 0;
  transform: scale(0.96) translateY(4px);
  transition:
    opacity var(--duration-exit) var(--ease-in),
    transform var(--duration-exit) var(--ease-in),
    overlay var(--duration-exit) var(--ease-in) allow-discrete,
    display var(--duration-exit) var(--ease-in) allow-discrete;
}
dialog.ui-dialog:not([open]) { display: none; }
dialog.ui-dialog[open] {
  opacity: 1;
  transform: scale(1) translateY(0);
  transition:
    opacity var(--duration-enter) var(--ease-out),
    transform var(--duration-enter) var(--ease-out),
    overlay var(--duration-enter) var(--ease-out) allow-discrete,
    display var(--duration-enter) var(--ease-out) allow-discrete;
}
@starting-style {
  dialog.ui-dialog[open] {
    opacity: 0;
    transform: scale(0.96) translateY(4px);
  }
}
.ui-dialog::backdrop {
  background: var(--overlay);
  opacity: 0;
  transition:
    opacity var(--duration-exit) var(--ease-in),
    overlay var(--duration-exit) var(--ease-in) allow-discrete,
    display var(--duration-exit) var(--ease-in) allow-discrete;
}
dialog.ui-dialog[open]::backdrop {
  opacity: 1;
  transition:
    opacity var(--duration-enter) var(--ease-out),
    overlay var(--duration-enter) var(--ease-out) allow-discrete,
    display var(--duration-enter) var(--ease-out) allow-discrete;
}
@starting-style {
  dialog.ui-dialog[open]::backdrop { opacity: 0; }
}
.ui-dialog-overlay { position: fixed; inset: 0; z-index: 50; background: var(--overlay); }
.ui-dialog-header { display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-4) var(--space-12) 0 var(--space-5); }
.ui-dialog-title { margin: 0; font-size: var(--text-lg); font-weight: var(--font-weight-semibold); line-height: var(--leading-snug); }
.ui-dialog-description { margin: 0; font-size: var(--text-base); color: var(--muted-foreground); }
.ui-dialog-body { padding: var(--space-3) var(--space-5); overflow: auto; }
.ui-dialog-footer { display: flex; justify-content: flex-end; gap: var(--space-2); padding: var(--space-3) var(--space-5) var(--space-4); }
.ui-dialog-close { position: absolute; top: var(--space-3); right: var(--space-3); }
.ui-dialog[data-state="open"] { animation: ui-dialog-in var(--duration-enter) var(--ease-out) both; }
.ui-dialog[data-state="closed"] { animation: ui-dialog-out var(--duration-exit) var(--ease-in) forwards; }
.ui-dialog-overlay[data-state="open"] { animation: ui-fade-in var(--duration-enter) var(--ease-out) both; }
.ui-dialog-overlay[data-state="closed"] { animation: ui-fade-out var(--duration-exit) var(--ease-in) forwards; }
@keyframes ui-dialog-in { from { opacity: 0; transform: scale(0.96) translateY(4px); } to { opacity: 1; transform: scale(1) translateY(0); } }
@keyframes ui-dialog-out { from { opacity: 1; transform: scale(1) translateY(0); } to { opacity: 0; transform: scale(0.96) translateY(4px); } }
@keyframes ui-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes ui-fade-out { from { opacity: 1; } to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  dialog.ui-dialog, dialog.ui-dialog[open], .ui-dialog::backdrop, dialog.ui-dialog[open]::backdrop { transition: none; transform: none; }
  .ui-dialog[data-state], .ui-dialog-overlay[data-state] { animation: none; }
}
.ui-toast-viewport {
  position: fixed;
  inset: auto var(--space-4) var(--space-4) auto;
  z-index: 100;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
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
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-3);
  overflow: hidden;
  border: 1px solid var(--overlay-border);
  border-radius: var(--radius-xl);
  background: var(--popover);
  color: var(--popover-foreground);
  box-shadow: var(--shadow-popover);
  font-size: var(--text-base);
  line-height: var(--leading-normal);
}
.ui-toast-icon { display: inline-flex; flex: none; width: 16px; height: 20px; align-items: center; }
.ui-toast-icon > svg { width: 16px; height: 16px; }
.ui-toast-success .ui-toast-icon { color: var(--success); }
.ui-toast-warning .ui-toast-icon { color: var(--warning); }
.ui-toast-danger .ui-toast-icon { color: var(--danger); }
.ui-toast-info .ui-toast-icon { color: var(--info); }
.ui-toast-content { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: var(--space-1); }
.ui-toast-title { margin: 0; font-weight: var(--font-weight-semibold); }
.ui-toast-description { margin: 0; font-size: var(--text-sm); color: var(--muted-foreground); }
.ui-toast-action { flex: none; align-self: center; }
.ui-toast-close { flex: none; margin: -4px -4px 0 0; }
.ui-toast-timer {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: var(--primary);
  transform-origin: left center;
  pointer-events: none;
}
.ui-toast-success .ui-toast-timer { background: var(--success); }
.ui-toast-warning .ui-toast-timer { background: var(--warning); }
.ui-toast-danger .ui-toast-timer { background: var(--danger); }
.ui-toast-info .ui-toast-timer { background: var(--info); }
.ui-toast:is([data-toast], [data-state="open"]) { animation: ui-toast-in var(--duration-enter) var(--ease-out) both; }
.ui-toast:is([data-closing], [data-state="closed"]) { animation: ui-toast-out var(--duration-exit) var(--ease-in) forwards; }
.ui-toast[data-swipe="move"] { transform: translateX(var(--radix-toast-swipe-move-x)); }
.ui-toast[data-swipe="cancel"] { transform: translateX(0); transition: transform var(--duration-enter) var(--ease-out); }
.ui-toast[data-swipe="end"] { animation: ui-toast-swipe var(--duration-exit) var(--ease-in) forwards; }
@keyframes ui-toast-in { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: translateX(0); } }
@keyframes ui-toast-out { from { opacity: 1; transform: translateX(0); } to { opacity: 0; transform: translateX(12px); } }
@keyframes ui-toast-swipe { from { transform: translateX(var(--radix-toast-swipe-end-x)); } to { transform: translateX(100%); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .ui-toast, .ui-toast:is([data-toast], [data-closing], [data-state], [data-swipe]) { animation: none; transition: none; }
  .ui-toast-timer { display: none; }
}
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
.ui-empty-bordered { border: 1px dashed var(--border-strong); border-radius: var(--radius-lg); }
.ui-empty-sm { gap: 12px; padding: 16px 12px; }
.ui-empty-header { display: flex; flex-direction: column; align-items: center; gap: 4px; max-width: 360px; }
.ui-empty-media {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  margin-bottom: 8px;
  border-radius: var(--radius-lg);
  background: var(--muted);
  color: var(--muted-foreground);
}
.ui-empty-media > svg { width: 20px; height: 20px; }
.ui-empty-sm .ui-empty-media { width: 32px; height: 32px; margin-bottom: 4px; border-radius: var(--radius-md); }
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
  border-radius: var(--radius-sm);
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
.ui-skeleton-rect { height: 80px; border-radius: var(--radius-md); }
.ui-skeleton-rect.ui-skeleton-sm { height: 48px; }
.ui-skeleton-rect.ui-skeleton-lg { height: 120px; border-radius: var(--radius-lg); }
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
  border-radius: var(--radius-lg);
  font-size: 13px;
  line-height: 1.6;
  color: var(--foreground);
}
.ui-note-icon { width: 16px; height: 16px; margin-top: 4px; grid-row: 1 / span 2; }
.ui-note-title { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.6; }
.ui-note-content { grid-column: 2; min-width: 0; }
.ui-note-content > :first-child { margin-top: 0; }
.ui-note-content > :last-child { margin-bottom: 0; }
.ui-note-content :where(code) { font-family: var(--font-mono); font-size: 12px; }
.ui-note-content a { color: inherit; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; border-radius: var(--radius-sm); outline: none; }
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

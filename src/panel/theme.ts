// Copied from sideby src/panel/theme.ts (sideby ADR-0006: the Kit starts as a copy, with sideby's token names).
// Keep PanelTheme and the PanelThemeTokens key names identical to sideby so a Portal can pass one theme to both.
// Host theming for the Panel page: a typed set of tokens that become CSS custom properties inside the page's
// nonce'd <style>, so an embedding host can match its own look without loosening the CSP.

/** Values for the Panel's design tokens. Every value is one CSS value, such as `#3f8fc4`, `14px` or a font stack. */
export interface PanelThemeTokens {
  // Type
  /** Font stack for all text but code. */
  font?: string
  monoFont?: string
  /** Body text, 14px by default. */
  fontSize?: string
  /** Meta text, hints and small labels, 12.5px. */
  smallSize?: string
  /** Button text, 13.5px. */
  controlSize?: string
  /** Section headings, 15px. */
  headingSize?: string
  /** Display names on cards and dialog titles, 16px. */
  largeSize?: string
  /** Page title, 22px. */
  titleSize?: string
  titleWeight?: string
  /** Section headings and Display names. */
  headingWeight?: string
  /** Labels, emphasis and numbers. */
  strongWeight?: string
  buttonWeight?: string
  /** Main action button; defaults to `buttonWeight`. */
  primaryWeight?: string
  // Colors
  /** Page background. */
  bg?: string
  /** Cards, panels, fields and buttons. */
  surface?: string
  /** Quiet areas inside a card: notes, Desktop columns, chips. */
  surfaceMuted?: string
  border?: string
  /** Borders of fields and buttons. */
  borderStrong?: string
  text?: string
  muted?: string
  faint?: string
  /** Background of a hovered or pressed secondary button. */
  hover?: string
  active?: string
  /** Links and the "will open" chip. */
  accent?: string
  accentSoft?: string
  /** Focus outline and focused field border. */
  focus?: string
  /** Main action button. */
  primary?: string
  primaryHover?: string
  primaryActive?: string
  onPrimary?: string
  primaryBorder?: string
  primaryHoverBorder?: string
  /** Secondary button text, and its border and text on hover. */
  buttonText?: string
  buttonHoverBorder?: string
  buttonHoverText?: string
  /** Checkbox color. */
  checkColor?: string
  ok?: string
  okSoft?: string
  warn?: string
  warnSoft?: string
  fail?: string
  failSoft?: string
  /** Solid status colors (sideby's usage bars): status dots, badges and window markers here. */
  okBar?: string
  warnBar?: string
  failBar?: string
  /** Empty part of a bar or meter. */
  track?: string
  /** The deskset mark in the page header. */
  logoBg?: string
  logoColor?: string
  logoBorder?: string
  shadow?: string
  /** `outline` of focused controls (`none` to rely on `focusRing`). */
  focusOutline?: string
  /** `box-shadow` of focused controls, such as a soft halo. */
  focusRing?: string
  // Shape and layout
  /** Cards and panels; banners and notes derive smaller radii from it. */
  radius?: string
  /** Buttons and fields. */
  controlRadius?: string
  chipRadius?: string
  /** Main action button's radius. */
  primaryRadius?: string
  /** Button height; `controlHeightSmall` for buttons inside cards and banners. */
  controlHeight?: string
  controlHeightSmall?: string
  /** Text field and select height. */
  fieldHeight?: string
  /** Maximum width of the page content (`none` for full width). */
  contentWidth?: string
  /** Left and right page padding. */
  gutter?: string
}

export interface PanelTheme {
  /** `auto` (default) follows the system; `light` or `dark` fixes one scheme. */
  colorScheme?: 'auto' | 'light' | 'dark'
  /** `plain` (default): the title sits on the page background. `bar`: a full-width header strip on the surface color. */
  header?: 'plain' | 'bar'
  /**
   * Light-mode values. Color tokens set here apply in light mode only; the others (type, shape, layout) also apply
   * in dark mode unless `dark` sets them.
   */
  light?: PanelThemeTokens
  /** Dark-mode values, layered over the built-in dark palette. */
  dark?: PanelThemeTokens
}

/**
 * Token name to the CSS custom properties the page reads: deskset's own type, shape and layout tokens, and for colors
 * the shared component library's roles (one token can set several roles that mean the same thing). Tokens the shared
 * controls have no place for (button borders and text, focus outline and ring, control sizes) are still accepted, so
 * one theme fits both sideby and deskset, but they change nothing.
 */
const THEME_TOKENS: Record<keyof PanelThemeTokens, string[]> = {
  font: ['--font'],
  monoFont: ['--mono'],
  fontSize: ['--font-size'],
  smallSize: ['--small'],
  controlSize: [],
  headingSize: ['--heading-size'],
  largeSize: ['--large'],
  titleSize: ['--title-size'],
  titleWeight: ['--title-weight'],
  headingWeight: ['--heading-weight'],
  strongWeight: ['--strong-weight'],
  buttonWeight: [],
  primaryWeight: [],
  bg: ['--background'],
  surface: ['--card', '--popover'],
  surfaceMuted: ['--muted'],
  border: ['--border'],
  borderStrong: ['--border-strong', '--input'],
  text: ['--foreground', '--card-foreground', '--popover-foreground'],
  muted: ['--muted-foreground'],
  faint: ['--subtle-foreground'],
  hover: ['--hover'],
  active: ['--active'],
  accent: ['--link', '--accent-foreground'],
  accentSoft: ['--accent', '--selected'],
  focus: ['--ring'],
  primary: ['--primary'],
  primaryHover: ['--primary-hover'],
  primaryActive: ['--primary-active'],
  onPrimary: ['--primary-foreground'],
  primaryBorder: [],
  primaryHoverBorder: [],
  buttonText: [],
  buttonHoverBorder: [],
  buttonHoverText: [],
  checkColor: [],
  ok: ['--success-text'],
  okSoft: ['--success-soft'],
  warn: ['--warning-text'],
  warnSoft: ['--warning-soft'],
  fail: ['--danger-text'],
  failSoft: ['--danger-soft'],
  okBar: ['--success'],
  warnBar: ['--warning'],
  failBar: ['--danger'],
  track: ['--track'],
  logoBg: ['--logo-bg'],
  logoColor: ['--logo-fg'],
  logoBorder: ['--logo-line'],
  shadow: ['--shadow'],
  focusOutline: [],
  focusRing: [],
  radius: ['--radius'],
  controlRadius: [],
  chipRadius: ['--chip-radius'],
  primaryRadius: [],
  controlHeight: [],
  controlHeightSmall: [],
  fieldHeight: [],
  contentWidth: ['--content-width'],
  gutter: ['--gutter'],
}

/**
 * Roles the shared library derives from others. When a host sets the role they come from, they are derived from the
 * host's value too, so a focus halo or a pressed selection never keeps the default theme's color.
 */
const DERIVED: Partial<Record<keyof PanelThemeTokens, string[]>> = {
  // The main button's glow is a fixed teal in the shared library; follow the host's main color instead.
  primary: ['--shadow-accent: 0 12px 26px -14px color-mix(in srgb, var(--primary) 45%, transparent)'],
  focus: ['--ring-halo: color-mix(in srgb, var(--ring) 30%, transparent)'],
  accentSoft: [
    '--accent-hover: color-mix(in srgb, var(--accent-foreground) 8%, var(--accent))',
    '--accent-active: color-mix(in srgb, var(--accent-foreground) 14%, var(--accent))',
  ],
}

/** A theme checked and turned into CSS declarations, ready for the page. */
export interface ResolvedTheme {
  colorScheme: 'auto' | 'light' | 'dark'
  header: 'plain' | 'bar'
  /** `--name: value` declarations. */
  light: string[]
  dark: string[]
}

const MAX_THEME_VALUE = 200
// Letters, digits, spaces and the punctuation CSS values need (`#`, `%`, `(`, `)`, `,`, `.`, `+`, `-`, `/`, quotes, `_`).
// Nothing that ends a declaration, a block or the <style> element (`;`, `{`, `}`, `<`), no escapes (`\`) and no
// comments (`*`), so a value stays inside its own declaration. No `:` and no `url(` keep the obvious URLs out, but
// not every one: `image-set("//host/a.png")` passes this check. What stops such a value from loading anything is the
// page's CSP (`default-src 'none'` with only `img-src 'self' data:`), not this check.
const VALUE_RE = /^[A-Za-z0-9 #%(),.+\-/'"_]+$/

/** Why a theme value is unsafe or malformed, or null when it can go into the style block as is. */
function themeValueProblem(value: unknown): string | null {
  if (typeof value !== 'string') return 'must be a string'
  if (!value.trim()) return 'must not be empty'
  if (value.length > MAX_THEME_VALUE) return `is over ${MAX_THEME_VALUE} characters`
  if (!VALUE_RE.test(value))
    return 'may hold only letters, digits, spaces and # % ( ) , . + - / \' " _ (no ; { } < \\ * or :)'
  if (/url\s*\(/i.test(value)) return 'must not load a URL'
  // A quote opens a string that only the same kind of quote closes, so `"O'Brien Sans"` is one string; brackets
  // count only outside strings.
  let quote = ''
  let depth = 0
  for (const c of value) {
    if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth++
    else if (c === ')' && --depth < 0) return 'has unbalanced parentheses'
  }
  if (quote) return 'has an unclosed quote'
  if (depth !== 0) return 'has unbalanced parentheses'
  return null
}

function declarations(tokens: unknown, where: string): string[] {
  if (tokens === undefined) return []
  if (typeof tokens !== 'object' || tokens === null || Array.isArray(tokens))
    throw new TypeError(`panel theme: ${where} must be an object of tokens`)
  const out: string[] = []
  for (const [name, value] of Object.entries(tokens)) {
    if (value === undefined) continue
    const prop = Object.hasOwn(THEME_TOKENS, name) ? THEME_TOKENS[name as keyof PanelThemeTokens] : undefined
    if (!prop)
      throw new TypeError(
        `panel theme: unknown token ${where}.${name}; known tokens: ${Object.keys(THEME_TOKENS).join(', ')}`,
      )
    const problem = themeValueProblem(value)
    if (problem) throw new TypeError(`panel theme: ${where}.${name} ${problem}`)
    for (const p of prop) out.push(`${p}: ${(value as string).trim()}`)
    for (const d of DERIVED[name as keyof PanelThemeTokens] ?? []) if (!out.includes(d)) out.push(d)
  }
  return out
}

/** Checks a host theme and turns it into CSS declarations. Throws a TypeError that names the bad token. */
export function resolveTheme(theme: PanelTheme | undefined): ResolvedTheme {
  if (theme === undefined) return { colorScheme: 'auto', header: 'plain', light: [], dark: [] }
  if (typeof theme !== 'object' || theme === null || Array.isArray(theme))
    throw new TypeError('panel theme must be an object')
  for (const key of Object.keys(theme))
    if (!['colorScheme', 'header', 'light', 'dark'].includes(key))
      throw new TypeError(`panel theme: unknown option ${key}; use colorScheme, header, light or dark`)
  const colorScheme = theme.colorScheme ?? 'auto'
  if (!['auto', 'light', 'dark'].includes(colorScheme))
    throw new TypeError('panel theme: colorScheme must be "auto", "light" or "dark"')
  const header = theme.header ?? 'plain'
  if (!['plain', 'bar'].includes(header)) throw new TypeError('panel theme: header must be "plain" or "bar"')
  return {
    colorScheme,
    header,
    light: declarations(theme.light, 'light'),
    dark: declarations(theme.dark, 'dark'),
  }
}

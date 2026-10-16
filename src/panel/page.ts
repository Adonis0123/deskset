// The Panel page: one self-contained HTML document with inline CSS and JS, no external resources. Assembled the way
// sideby src/panel/page.ts does it (sideby ADR-0006: the Kit starts as a copy): page-styles.ts (tokens and CSS),
// page-script.ts (behaviour, with page-logic.ts helpers) and i18n.ts (English and Chinese text), under the CSP nonce.
import { createHash } from 'node:crypto'
import { type HostLang, MESSAGES } from './i18n.ts'
import { PAGE_SCRIPT } from './page-script.ts'
import { pageStyles } from './page-styles.ts'
import { type ResolvedTheme, resolveTheme } from './theme.ts'

export interface PageOptions {
  basePath: string
  token: string
  /** CSP nonce for the inline style and script. */
  nonce?: string
  version?: string
  readOnly?: boolean
  /** Host theme from resolveTheme(); the default look when absent. */
  theme?: ResolvedTheme
  /** The host's language; `en` or `zh` fixes the page's language and hides its switch. `auto` when absent. */
  lang?: HostLang
}

/** JSON that is safe inside a `<script>` element: no `</script>`, `<!--` or line separators survive. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function attr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

const SKELETON_CARD = '<span class="sk sk-card"></span>'

let build: string | undefined

/**
 * The page's build id: a hash of the page this code renders (markup, styles, script and text). The page keeps the
 * id it was served with and reloads itself once /api/state reports another, which happens when a Portal swapped in
 * changed deskset code.
 */
export function pageBuild(): string {
  build ??= createHash('sha256')
    .update(renderPage({ basePath: '', token: '' }, ''))
    .digest('base64url')
    .slice(0, 12)
  return build
}

export function renderPage(opts: PageOptions, buildId?: string): string {
  const nonce = opts.nonce ? ` nonce="${attr(opts.nonce)}"` : ''
  const theme = opts.theme ?? resolveTheme(undefined)
  const scheme = theme.colorScheme === 'auto' ? 'light dark' : theme.colorScheme
  const boot = jsonForScript({
    basePath: opts.basePath,
    token: opts.token,
    version: opts.version ?? '',
    build: buildId ?? pageBuild(),
    readOnly: Boolean(opts.readOnly),
    colorScheme: theme.colorScheme,
    lang: opts.lang ?? 'auto',
  })
  return `<!doctype html>
<html lang="${opts.lang === 'zh' ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="${scheme}">
<meta name="referrer" content="no-referrer">
<title>deskset</title>
<link rel="icon" href="data:,">
<style${nonce}>${pageStyles(theme)}</style>
</head>
<body${theme.header === 'bar' ? ' class="header-bar"' : ''}>
<header class="top">
  <div class="top-in">
    <div class="brand">
      <span class="logo" aria-hidden="true"><svg viewBox="3 3 58 58"><g stroke="#1e2a44" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><path d="M17 48 Q15 58 22 57 Q27 57 27 50 M37 50 Q37 57 42 57 Q49 58 47 48" fill="#c98a35"/><path d="M14 37 C4 32 4 41 14 43 M50 37 C60 32 60 41 50 43" fill="#f2b35e"/><path d="M12 37 C12 27 17 23 25 23 H39 C47 23 52 27 52 37 C52 48 45 53 32 53 C19 53 12 48 12 37 Z" fill="#f2b35e"/><path d="M30 27 L34 29.31 L30 31.62" fill="none" stroke="#3f8fc4" stroke-width="2.5"/><g stroke="none"><ellipse cx="22" cy="38.5" rx="4.5" ry="6" fill="#1e2a44"/><ellipse cx="42" cy="38.5" rx="4.5" ry="6" fill="#1e2a44"/><ellipse cx="20.5" cy="36.5" rx="1.65" ry="2.1" fill="#f6f0e5"/><ellipse cx="40.5" cy="36.5" rx="1.65" ry="2.1" fill="#f6f0e5"/></g><path d="M29 46 Q32 49 35 46" fill="none" stroke-width="2.5"/><path d="M32 55 V59 M25 59 H39" fill="none"/><rect x="16" y="49" width="32" height="7" rx="2.5"/><path d="M22 52 H42" fill="none" stroke="#f6f0e5" stroke-width="2.5"/></g></svg></span>
      <div>
        <h1>deskset</h1>
        <p class="tagline" data-i18n="top.tagline">Your Desktops and the apps on each.</p>
      </div>
    </div>
    <div class="top-actions">
      <span id="updated" class="muted small">Loading…</span>
      <span id="lang" class="lang-switch" role="group"><button id="lang-en" type="button" lang="en">EN</button><button id="lang-zh" type="button" lang="zh-CN">中文</button></span>
      <button id="theme" class="icon-btn" type="button" hidden></button>
      <button id="refresh" class="btn" type="button" aria-label="Refresh"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg><span class="hide-sm" data-i18n="top.refresh">Refresh</span></button>
    </div>
  </div>
</header>
<main class="wrap">
  <div id="banners"></div>
  <div id="actions" class="actions" hidden></div>
  <div id="meta" class="meta"></div>
  <section id="checks" class="panel block" aria-labelledby="h-checks">
    <div class="section-head"><h2 id="h-checks"><span data-i18n="doc.title">Checks</span><span id="checks-status"></span></h2></div>
    <div id="findings"><span class="sk sk-line w70"></span><span class="sk sk-line w50"></span></div>
  </section>
  <section class="block" aria-labelledby="h-desk">
    <div class="section-head"><h2 id="h-desk" data-i18n="desk.title">Desk</h2></div>
    <div id="desk" aria-busy="true"><div class="cards">${SKELETON_CARD.repeat(2)}</div></div>
  </section>
  <footer class="foot muted small">deskset <span id="ver"></span> · <span data-i18n="foot.text">runs on this Mac; nothing leaves it.</span></footer>
</main>
<div id="toasts" class="toasts" aria-live="polite" popover="manual"></div>
<script type="application/json" id="deskset-boot">${boot}</script>
<script type="application/json" id="deskset-i18n">${jsonForScript(MESSAGES)}</script>
<script${nonce}>${PAGE_SCRIPT}</script>
</body>
</html>
`
}

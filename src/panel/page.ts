// The Panel page: one self-contained HTML document with inline CSS and JS, no external resources. Assembled the way
// sideby src/panel/page.ts does it (sideby ADR-0006: the Kit starts as a copy): page-styles.ts (tokens and CSS),
// page-script.ts (behaviour, with page-logic.ts helpers) and i18n.ts (English and Chinese text), under the CSP nonce.
import { createHash } from 'node:crypto'
import { FAVICON_SVG, MARK_SVG } from './brand-mark.ts'
import { type HostLang, MESSAGES } from './i18n.ts'
import { PAGE_SCRIPT } from './page-script.ts'
import { pageStyles } from './page-styles.ts'
import { type ResolvedTheme, resolveTheme } from './theme.ts'

/** The Portal's AI Task bridge, the `ask` option of createPanelHandler (ADR-0004). */
export interface PanelAsk {
  bridge: 'postMessage'
}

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
  /** The Portal's AI Task bridge (ADR-0004); the page shows "Let AI fix it" buttons only with it, inside a frame. */
  ask?: PanelAsk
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

/** The favicon link carries a hash of the small cut, so a browser fetches it again when the mark changes. */
const ICON_VERSION = createHash('sha256').update(FAVICON_SVG).digest('hex').slice(0, 10)

function attr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

const SKELETON_CARD = '<span class="ui-skeleton ui-skeleton-rect sk-card" aria-hidden="true"></span>'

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
    ask: opts.ask ? { bridge: opts.ask.bridge } : null,
  })
  return `<!doctype html>
<html lang="${opts.lang === 'zh' ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="${scheme}">
<meta name="referrer" content="no-referrer">
<title>deskset</title>
<link rel="icon" type="image/svg+xml" href="${attr(opts.basePath)}/favicon.svg?v=${ICON_VERSION}">
<style${nonce}>${pageStyles(theme)}</style>
</head>
<body${theme.header === 'bar' ? ' class="header-bar"' : ''}>
<header class="top">
  <div class="top-in">
    <div class="brand">
      <span class="logo" aria-hidden="true">${MARK_SVG}</span>
      <h1>deskset</h1>
      <p class="tagline" data-i18n="top.tagline">Mac desktops</p>
    </div>
    <div class="top-actions">
      <span id="updated" class="muted small">Loading…</span>
      <span id="lang" class="ui-lang" role="group" aria-label="Language"><button id="lang-en" class="ui-lang-item" type="button" lang="en">EN</button><button id="lang-zh" class="ui-lang-item" type="button" lang="zh-CN">中文</button></span>
      <button id="theme" class="ui-btn ui-btn-outline ui-btn-icon" type="button" hidden></button>
      <button id="refresh" class="ui-btn ui-btn-outline" type="button" aria-label="Refresh"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg><span class="hide-sm" data-i18n="top.refresh">Refresh</span></button>
    </div>
  </div>
</header>
<main class="wrap">
  <div id="banners"></div>
  <div class="layout-head">
    <div>
      <h2 id="h-desk" data-i18n="desk.title">Desktop layout</h2>
      <div id="meta" class="meta"></div>
    </div>
    <div id="actions" class="actions" hidden></div>
  </div>
  <div id="issues"></div>
  <section id="desk" aria-labelledby="h-desk" aria-busy="true">
    <div class="cards" aria-hidden="true">
      <span class="ui-skeleton ui-skeleton-rect sk-overview"></span>
      <div class="sk-desktops">${SKELETON_CARD.repeat(5)}</div>
      <span class="ui-skeleton ui-skeleton-line sk-checks"></span>
    </div>
  </section>
  <div id="diagnostics">
    <section id="checks" class="panel" aria-labelledby="h-checks" hidden>
      <div class="section-head"><h2 id="h-checks"><span data-i18n="doc.title">Checks</span><span id="checks-status"></span></h2></div>
      <div id="findings"></div>
    </section>
  </div>
  <footer class="foot muted small">
    <span id="layout-path"></span>
    <span>deskset <span id="ver"></span> · <span data-i18n="foot.text">Layouts and plugin settings are saved on this Mac.</span></span>
  </footer>
</main>
<div id="toasts" class="ui-toast-viewport" aria-live="polite" popover="manual"></div>
<script type="application/json" id="deskset-boot">${boot}</script>
<script type="application/json" id="deskset-i18n">${jsonForScript(MESSAGES)}</script>
<script${nonce}>${PAGE_SCRIPT}</script>
</body>
</html>
`
}

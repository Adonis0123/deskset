// The Panel page's inline script. Pattern copied from sideby src/panel/page-script.ts (sideby ADR-0006: the Kit
// starts as a copy): plain browser JavaScript in a string (no template literals inside, so String.raw keeps it
// verbatim); the pure helpers from page-logic.ts are prepended so the tested code is the code that runs.
import {
  appHue,
  arrangementMap,
  askFacts,
  autoRefresh,
  canAskAi,
  desktopCount,
  diffKind,
  displayRows,
  mainView,
  pickLang,
  placementDetail,
  placementName,
  postAsk,
  shouldReload,
  snapshotMode,
  sortFindings,
  statusChip,
  summaryParts,
  tally,
  tileRects,
} from './page-logic.ts'

export const LOGIC_FUNCTIONS = [
  appHue,
  arrangementMap,
  askFacts,
  autoRefresh,
  canAskAi,
  desktopCount,
  diffKind,
  displayRows,
  mainView,
  pickLang,
  placementDetail,
  placementName,
  postAsk,
  shouldReload,
  snapshotMode,
  sortFindings,
  statusChip,
  summaryParts,
  tally,
  tileRects,
]

const LOGIC = LOGIC_FUNCTIONS.map((fn) => fn.toString()).join('\n')

const MAIN = String.raw`
  const $ = (id) => document.getElementById(id)
  const BOOT = JSON.parse($('deskset-boot').textContent)
  const MESSAGES = JSON.parse($('deskset-i18n').textContent)
  const SVG_NS = 'http://www.w3.org/2000/svg'
  const S = {
    state: null, sig: '', loadError: null, loading: false, loadedAt: 0,
    // busy: 'apply' while Apply runs. applied: the last Apply result, shown in the cards for KEEP_APPLIED_MS (then
    // the live comparison returns) or until Refresh or a Snapshot clears it.
    busy: null, applied: null, showPassed: false,
  }

  // ---------- preferences ----------
  // Kept in localStorage, which can be missing or throw (private windows, blocked storage): every access is guarded.
  const PREFS_KEY = 'deskset.panel.v1'
  const CHOICES = { theme: ['system', 'light', 'dark'], lang: ['en', 'zh'] }
  const prefs = loadPrefs()
  function loadPrefs() {
    let raw = {}
    try { raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {} } catch {}
    const p = { theme: 'system', lang: '' }
    for (const k of Object.keys(CHOICES)) if (CHOICES[k].includes(raw[k])) p[k] = raw[k]
    return p
  }
  function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch {} }
  // A host that fixed the language (BOOT.lang 'en' or 'zh') wins and hides the switch; the viewer's saved choice is
  // kept for when the host goes back to 'auto'.
  const hostLang = BOOT.lang === 'en' || BOOT.lang === 'zh'
  let lang = pickLang(BOOT.lang, prefs.lang, navigator.language || '')

  // ---------- text ----------
  function t(key, vars) {
    const table = MESSAGES[lang] || {}
    let s = Object.hasOwn(table, key) ? table[key] : Object.hasOwn(MESSAGES.en, key) ? MESSAGES.en[key] : key
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : m))
    return s
  }
  function tn(key, n, vars) { return t(key + (n === 1 ? '.one' : '.other'), Object.assign({ n }, vars)) }
  function tm(msg) { return t(msg.key, msg.vars) }
  const locale = () => (lang === 'zh' ? 'zh-CN' : 'en-US')
  function clock(ms) { return new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }

  function h(tag, props, ...kids) {
    const el = document.createElement(tag)
    if (props) for (const k of Object.keys(props)) {
      const v = props[k]
      if (v === null || v === undefined || v === false) continue
      if (k === 'class') el.className = v
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v)
      else el.setAttribute(k, v === true ? '' : String(v))
    }
    add(el, kids)
    return el
  }
  function add(el, kid) {
    if (kid === null || kid === undefined || kid === false) return
    if (Array.isArray(kid)) { for (const k of kid) add(el, k); return }
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)))
  }
  // replaceChildren() would render null as the text "null"; route children through add(), which skips it.
  function setKids(el, kids) {
    el.replaceChildren()
    add(el, kids)
  }
  function dots(parts) {
    const out = []
    for (const p of parts) {
      if (p === null || p === undefined || p === false || p === '') continue
      if (out.length) out.push(h('span', { class: 'sep', 'aria-hidden': 'true' }, '·'))
      out.push(p)
    }
    return out
  }

  const ICONS = {
    play: 'M7 5l12 7-12 7z',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-2.4z',
    sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
    moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
    monitor: 'M3 5h18v11H3zM8 20h8M12 16v4',
    x: 'M6 6l12 12M18 6L6 18',
  }
  function icon(name) {
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('class', 'ic')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('focusable', 'false')
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', ICONS[name])
    svg.append(path)
    return svg
  }
  function spinner() { return h('span', { class: 'ui-spinner ui-spinner-sm', 'aria-hidden': 'true' }) }
  // A busy button keeps its label for its width and shows the spinner over it (the shared button rules hide the rest).
  function busySpinner() { return h('span', { class: 'ui-btn-spinner' }, spinner()) }
  // Small 16px status icons of the shared notes and toasts.
  const STATUS_ICONS = {
    note: '<circle cx="8" cy="8" r="6.25"/><path d="M8 7.25v3.5M8 5.25v.01"/>',
    tip: '<circle cx="8" cy="8" r="6.25"/><path d="M5.5 8.2l1.8 1.8 3.3-3.6"/>',
    warning: '<path d="M8 2.25l6 10.5H2z"/><path d="M8 6.75v2.5M8 11v.01"/>',
    danger: '<path d="M5.5 1.75h5l3.75 3.75v5l-3.75 3.75h-5L1.75 10.5v-5z"/><path d="M8 4.75v3.75M8 10.75v.01"/>',
  }
  function statusIcon(kind, cls) {
    const svg = document.createElementNS(SVG_NS, 'svg')
    const attrs = { class: cls, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' }
    for (const k of Object.keys(attrs)) if (attrs[k]) svg.setAttribute(k, attrs[k])
    svg.innerHTML = STATUS_ICONS[kind]
    return svg
  }
  // A shared note (ui-note): note (blue), tip (green), warning, danger, or busy (a spinner in place of the icon).
  // props.title goes above the content; the other props become attributes, props.class added to the note's own.
  function note(kind, kids, props) {
    const p = Object.assign({}, props)
    const title = p.title
    delete p.title
    p.class = 'ui-note ui-note-' + (kind === 'busy' ? 'note' : kind) + (p.class ? ' ' + p.class : '')
    return h('div', p,
      kind === 'busy' ? h('span', { class: 'ui-spinner ui-note-icon', 'aria-hidden': 'true' }) : statusIcon(kind, 'ui-note-icon'),
      title ? h('p', { class: 'ui-note-title' }, title) : null,
      h('div', { class: 'ui-note-content' }, kids))
  }
  // A note's text with its action buttons on the right.
  function noteRow(text, ...actions) { return h('div', { class: 'note-row' }, h('div', null, text), actions) }
  const reducedMotion = () => Boolean(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)')?.matches)

  // ---------- focus ----------
  // Renders rebuild their buttons, which drops keyboard focus to the page. Rebuilt controls carry a stable data-focus
  // key; after a render, focus goes back to the control with the key that had it. A control that is disabled for
  // now (Apply while it runs) gets focus back on a later render.
  let pendingFocus = ''
  function focusKeyOf(el) { return el && el !== document.body && el.getAttribute ? el.getAttribute('data-focus') || '' : '' }
  function focusLost() { const a = document.activeElement; return !a || a === document.body }
  function restoreFocus(key) {
    if (!key) return
    const el = document.querySelector('[data-focus="' + CSS.escape(key) + '"]')
    if (el && !el.disabled && el.getClientRects().length) { el.focus({ preventScroll: true }); pendingFocus = '' } else pendingFocus = key
  }
  function keepFocus(render) {
    const key = focusKeyOf(document.activeElement) || pendingFocus
    render()
    if (key && focusLost()) restoreFocus(key)
  }
  // The viewer moved focus somewhere else: forget the control waiting for it.
  document.addEventListener('focusin', (e) => { if (focusKeyOf(e.target) !== pendingFocus) pendingFocus = '' })

  // ---------- server calls ----------
  // The token is per server process: after deskset ui restarts, the first write gets 403 "bad-token". The page then
  // fetches the new token from api/session and sends that same request once more; the server refused it before
  // running it, so the retry cannot apply anything twice. A request that got no answer is never replayed.
  let token = BOOT.token
  function failure(message, code, data) {
    const e = new Error(message)
    e.code = code || ''
    e.data = data === undefined ? null : data
    return e
  }
  async function send(path, init) {
    let res
    try { res = await fetch(BOOT.basePath + path, Object.assign({ cache: 'no-store' }, init)) } catch {
      throw failure(t('err.noAnswer'), 'no-answer')
    }
    let data = null
    try { data = await res.json() } catch {}
    return { res, data }
  }
  async function refreshToken() {
    const { res, data } = await send('/api/session')
    if (!res.ok || !data || typeof data.token !== 'string') throw failure(t('err.session'))
    token = data.token
  }
  async function api(path, body) {
    for (let attempt = 0; ; attempt++) {
      const init = body === undefined ? {} : {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-deskset-token': token },
        body: JSON.stringify(body),
      }
      const { res, data } = await send(path, init)
      if (res.ok) return data
      if (res.status === 403 && data && data.code === 'bad-token') {
        if (attempt === 0) { await refreshToken(); continue }
        throw failure(t('err.expired'))
      }
      const msg = (data && data.error) || 'request failed (' + res.status + ')'
      // 4xx messages, and 5xx ones with a code (503 busy), are written for people (what is wrong, what to do); other
      // 5xx ones are internal, so they get a lead-in.
      if (res.status >= 500 && !(data && data.code)) throw failure(t('err.server', { msg }))
      throw failure(msg.charAt(0).toUpperCase() + msg.slice(1), data && data.code, data && data.data)
    }
  }

  // ---------- toasts ----------
  const toasts = []
  // The toast stack is a manual popover so it sits in the top layer, above an open dialog's backdrop.
  function raiseToasts() {
    const el = $('toasts')
    if (typeof el.showPopover !== 'function') return
    try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover() } catch {}
  }
  function hideEmptyToasts() {
    const box = $('toasts')
    if (!box || box.children?.length || typeof box.hidePopover !== 'function') return
    try { if (box.matches?.(':popover-open')) box.hidePopover() } catch {}
  }
  function toast(text, opts) {
    opts = opts || {}
    const kind = opts.kind || 'ok'
    const ms = Math.max(2500, Math.min(9000, 1800 + text.length * 40 + (kind === 'fail' ? 2000 : 0)))
    const old = toasts.find((x) => x.text === text || (opts.key && x.key === opts.key))
    if (old) dismiss(old)
    const item = { text, key: opts.key || null, remainingMs: ms, startedAt: 0, timer: 0, timerAnim: null, closing: false }
    const variant = { ok: 'success', fail: 'danger', warn: 'warning' }[kind]
    item.el = h('div', { class: 'ui-toast' + (variant ? ' ui-toast-' + variant : ''), role: kind === 'fail' ? 'alert' : null, 'data-toast': '' },
      variant ? h('span', { class: 'ui-toast-icon' }, statusIcon(variant === 'success' ? 'tip' : variant, '')) : null,
      h('div', { class: 'ui-toast-content' }, h('p', { class: 'ui-toast-title' }, text)),
      h('button', { class: 'ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon ui-toast-close', type: 'button', 'aria-label': t('btn.dismiss'), onclick: () => dismiss(item) }, icon('x')))
    item.el.addEventListener('mouseenter', () => {
      if (item.closing) return
      clearTimeout(item.timer)
      if (item.startedAt) {
        item.remainingMs = Math.max(0, item.remainingMs - (Date.now() - item.startedAt))
        item.startedAt = 0
      }
      try { item.timerAnim?.pause?.() } catch {}
    })
    item.el.addEventListener('mouseleave', () => {
      if (item.closing) return
      clearTimeout(item.timer)
      item.startedAt = Date.now()
      item.timer = setTimeout(() => dismiss(item), item.remainingMs || 2500)
      try { item.timerAnim?.play?.() } catch {}
    })
    toasts.push(item)
    $('toasts').append(item.el)
    raiseToasts()
    if (!reducedMotion() && typeof item.el.animate === 'function') {
      const bar = h('span', { class: 'ui-toast-timer', 'aria-hidden': 'true' })
      item.el.append(bar)
      if (typeof bar.animate === 'function') {
        try {
          item.timerAnim = bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, easing: 'linear', fill: 'forwards' })
        } catch {}
      }
    }
    while (toasts.length > 3) dismiss(toasts[0])
    item.startedAt = Date.now()
    item.timer = setTimeout(() => dismiss(item), item.remainingMs)
  }
  function dismiss(item) {
    if (!item || item.closing) return
    item.closing = true
    clearTimeout(item.timer)
    const i = toasts.indexOf(item)
    if (i >= 0) toasts.splice(i, 1)
    try { item.timerAnim?.pause?.() } catch {}
    let done = false
    let fallback = 0
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(fallback)
      item.el.removeEventListener?.('animationend', onEnd)
      item.el.remove()
      hideEmptyToasts()
    }
    const onEnd = (ev) => { if (ev.target === item.el) finish() }
    if (reducedMotion() || !item.el.isConnected || typeof item.el.animate !== 'function') {
      finish()
      return
    }
    if (item.el.dataset) {
      delete item.el.dataset.toast
      item.el.dataset.closing = ''
    } else {
      item.el.removeAttribute?.('data-toast')
      item.el.setAttribute?.('data-closing', '')
    }
    item.el.addEventListener('animationend', onEnd)
    fallback = setTimeout(finish, 170)
  }

  // ---------- header ----------
  const LANG_GLIDE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
  let langGlide = null
  function stopLangGlide() {
    const cur = langGlide
    if (!cur) return
    langGlide = null
    cur.target.removeAttribute('data-gliding')
    try { cur.anim.cancel() } catch {}
    cur.ghost.remove()
  }
  function rectInContainer(rect, box, boxRect) {
    if (!rect || !boxRect) return null
    const ox = boxRect.left + (box.clientLeft || 0) - (box.scrollLeft || 0)
    const oy = boxRect.top + (box.clientTop || 0) - (box.scrollTop || 0)
    return { x: rect.left - ox, y: rect.top - oy, w: rect.width, h: rect.height }
  }
  function glideLang(lb, from, next) {
    stopLangGlide()
    if (lb.hidden || reducedMotion() || !from || !(from.w > 0)) return
    const to = rectInContainer(next.getBoundingClientRect?.(), lb, lb.getBoundingClientRect?.())
    if (!to || !(to.w > 0)) return
    if (Math.abs(from.x - to.x) < 0.5 && Math.abs(from.y - to.y) < 0.5 && Math.abs(from.w - to.w) < 0.5 && Math.abs(from.h - to.h) < 0.5) return
    const ghost = h('span', { class: 'ui-lang-glide', 'aria-hidden': 'true' })
    if (typeof ghost.animate !== 'function') return
    const sx = from.w / to.w
    const sy = to.h > 0 && from.h > 0 ? from.h / to.h : 1
    ghost.style.width = to.w + 'px'
    if (to.h > 0) ghost.style.height = to.h + 'px'
    next.setAttribute('data-gliding', '')
    lb.append(ghost)
    let anim
    try {
      anim = ghost.animate(
        [
          { transform: 'translate(' + from.x + 'px,' + from.y + 'px) scale(' + sx + ',' + sy + ')' },
          { transform: 'translate(' + to.x + 'px,' + to.y + 'px) scale(1,1)' },
        ],
        { duration: 200, easing: LANG_GLIDE_EASE, fill: 'forwards' },
      )
    } catch {
      next.removeAttribute('data-gliding')
      ghost.remove()
      return
    }
    const entry = { ghost, anim, target: next }
    langGlide = entry
    const done = () => {
      if (langGlide !== entry) return
      langGlide = null
      next.removeAttribute('data-gliding')
      ghost.remove()
    }
    if (anim) {
      anim.onfinish = done
      anim.oncancel = done
      if (anim.finished && typeof anim.finished.then === 'function') anim.finished.then(done, done)
    } else {
      done()
    }
  }
  function renderTop() {
    const busy = S.loading
    const text = S.loading && !S.state ? t('top.loading') : busy ? t('top.refreshing') : S.loadedAt ? t('top.updated', { at: clock(S.loadedAt) }) : ''
    $('updated').textContent = text
    const refresh = $('refresh')
    refresh.disabled = busy || Boolean(S.busy)
    const spin = refresh.querySelector('.ui-btn-spinner')
    if (busy && !spin) refresh.append(busySpinner())
    else if (!busy && spin) spin.remove()
    if (busy) refresh.setAttribute('aria-busy', 'true'); else refresh.removeAttribute('aria-busy')
  }
  function renderStatic() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.getAttribute('data-i18n'))
    $('refresh').setAttribute('aria-label', t('top.refresh'))
    // The switch shows both languages and marks the one in use; clicking the other one switches.
    const lb = $('lang')
    if (lb.dataset) lb.dataset.uiGlide = 'lang'
    else lb.setAttribute?.('data-ui-glide', 'lang')
    lb.hidden = hostLang
    lb.setAttribute('aria-label', t('top.language'))
    lb.title = t('top.language')
    const prev = lb.querySelector
      ? lb.querySelector('.ui-lang-item[aria-current="true"]')
      : ['en', 'zh'].map((c) => $('lang-' + c)).find((el) => el?.getAttribute?.('aria-current') === 'true') || null
    const next = $('lang-' + lang)
    const switched = Boolean(prev && next && prev !== next)
    let from = null
    if (switched) {
      const live = langGlide?.ghost?.getBoundingClientRect?.()
      const fr = live && live.width > 0 ? live : prev.getBoundingClientRect?.()
      from = rectInContainer(fr, lb, lb.getBoundingClientRect?.())
    }
    for (const code of ['en', 'zh']) {
      if (code === lang) $('lang-' + code).setAttribute('aria-current', 'true')
      else $('lang-' + code).removeAttribute('aria-current')
    }
    if (switched) glideLang(lb, from, next)
    const tb = $('theme')
    tb.hidden = BOOT.colorScheme !== 'auto'
    setKids(tb, icon(prefs.theme === 'light' ? 'sun' : prefs.theme === 'dark' ? 'moon' : 'monitor'))
    tb.title = t('theme.' + prefs.theme)
    tb.setAttribute('aria-label', t('theme.' + prefs.theme))
  }
  function applyTheme() {
    if (BOOT.colorScheme !== 'auto') return
    if (prefs.theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', prefs.theme)
  }

  // ---------- banners, actions, summary ----------
  function shownDisplays() {
    if (S.applied) return S.applied.result.displays
    return S.state && S.state.plan ? S.state.plan.displays : null
  }
  function needsAttention(result) {
    const counts = tally(result.displays)
    return !result.returnedToStart || counts.failed || counts.timeout || counts.misplaced || counts['desktop-missing'] ||
      counts['needs-new-window'] || result.displays.some((d) => d.desktopsError || d.desktops.some((desk) => desk.placements.some((p) => p.error)))
  }
  function renderBanners() {
    const out = []
    if (S.loadError && S.state) out.push(note('danger', noteRow([h('b', null, t('banner.loadFailed') + ' '), S.loadError.message],
      h('button', { class: 'ui-btn ui-btn-outline ui-btn-sm', type: 'button', 'data-focus': 'retry-banner', onclick: () => load() }, t('btn.retry'))), { role: 'alert' }))
    if (BOOT.readOnly) out.push(h('div', { class: 'quiet-line muted small' }, t('banner.readOnly')))
    if (S.busy === 'apply') out.push(note('busy', t('busy.apply'), { role: 'status' }))
    else if (S.applied) {
      const bad = needsAttention(S.applied.result)
      const text = [h('div', null, t('desk.applied', { at: clock(S.applied.at) })),
        S.applied.result.returnedToStart ? null : h('div', null, h('b', null, t('desk.notReturned')))]
      out.push(bad ? note('warning', text, { role: 'status' }) : h('div', { class: 'quiet-line muted small', role: 'status' }, text))
    }
    setKids($('banners'), out)
  }
  function renderActions() {
    const box = $('actions')
    box.hidden = BOOT.readOnly || !S.state
    if (box.hidden) return
    const busy = Boolean(S.busy)
    const view = mainView(S.state, S.loadError, S.loading)
    const applying = S.busy === 'apply'
    setKids(box, [
      h('button', { id: 'act-apply', class: 'ui-btn ui-btn-default ui-btn-lg', type: 'button', 'data-focus': 'apply', title: t('act.applyHint'), disabled: busy || view !== 'plan', 'aria-busy': applying ? 'true' : null, 'aria-label': applying ? t('act.applying') : null, onclick: runApply },
        icon('play'), t('act.apply'), applying ? busySpinner() : null),
      h('button', { id: 'act-snapshot', class: 'ui-btn ui-btn-outline ui-btn-lg', type: 'button', 'data-focus': 'snapshot', title: t('act.snapshotHint'), disabled: busy, onclick: openSnapshot }, icon('camera'), t('act.snapshot')),
      S.state.fixable ? h('button', { id: 'act-fix', class: 'ui-btn ui-btn-outline ui-btn-lg', type: 'button', 'data-focus': 'fix', title: t('act.fixHint'), disabled: busy, onclick: openFix }, icon('wrench'), t('act.fix')) : null,
    ])
  }
  function renderMeta() {
    if (!S.state) { setKids($('meta'), null); return }
    const displays = shownDisplays()
    const missing = (displays || []).reduce((n, d) => n + (d.connected ? Math.max(0, d.desktops.length - d.desktopsFound) : 0), 0)
    const parts = displays ? summaryParts(tally(displays), missing) : []
    const bad = parts.some((p) => p.key === 'sum.failed' || p.key === 'sum.timeout')
    const warn = parts.some((p) => p.key !== 'sum.ok' && p.key !== 'sum.opened' && p.key !== 'sum.moved' && p.key !== 'sum.allOk')
    setKids($('meta'), dots([
      h('span', null, t('act.layout') + ' ', h('code', null, S.state.layoutPath)),
      parts.length ? h('span', { class: 'summary-line ' + (bad ? 'lvl-fail' : warn ? 'lvl-warn' : 'lvl-ok') }, parts.map(tm).join(lang === 'zh' ? '，' : ', ')) : null,
    ]))
  }

  // ---------- checks ----------
  // Inside a Portal that passed ask: { bridge: 'postMessage' }, Findings that Fix settings cannot fix get a button
  // that hands them to the Portal's AI Task (ADR-0004). A page on its own is its own parent.
  const FRAMED = window.parent !== window
  function askButton(f) {
    if (!canAskAi(BOOT.ask, FRAMED, f)) return null
    const labels = { code: t('ask.code'), level: t('ask.level'), message: t('ask.message'), fix: t('ask.fix') }
    return h('div', { class: 'finding-ask' },
      h('button', { class: 'ui-btn ui-btn-outline ui-btn-sm ask-btn', type: 'button', 'data-focus': 'ask-' + f.id, onclick: () => postAsk(BOOT.ask, askFacts(f, labels), window) }, t('doc.askAi')))
  }
  function findingRow(f) {
    const lvl = f.level === 'fail' ? 'fail' : f.level === 'warn' ? 'warn' : 'ok'
    return h('li', { class: 'finding lvl-' + lvl },
      h('span', { class: 'ui-status ui-status-' + ({ fail: 'danger', warn: 'warning', ok: 'success' }[lvl] || 'info'), 'aria-hidden': 'true' }, h('span', { class: 'ui-status-dot' })),
      h('div', { class: 'finding-body' },
        h('div', null, h('span', { class: 'sr-only' }, t('lvl.' + lvl) + ': '), f.message),
        f.fix && f.level !== 'ok' ? h('div', { class: 'finding-fix' }, h('b', null, t('doc.fixLabel') + ' '), f.fix) : null,
        h('div', { class: 'finding-id' }, f.id),
        askButton(f)))
  }
  function renderChecks() {
    const status = $('checks-status')
    if (!S.state) {
      if (S.loadError) { setKids($('findings'), null); setKids(status, null) }
      return
    }
    if (S.state.doctorError) {
      setKids(status, null)
      setKids($('findings'), note('danger', t('doc.failed', { msg: S.state.doctorError }), { role: 'alert' }))
      return
    }
    const findings = sortFindings(S.state.doctor.findings)
    const issues = findings.filter((f) => f.level !== 'ok')
    const passed = findings.filter((f) => f.level === 'ok')
    const fails = issues.filter((f) => f.level === 'fail').length
    const warns = issues.length - fails
    setKids(status, issues.length
      ? [fails ? h('span', { class: 'ui-badge ui-badge-danger' }, tn('doc.fail', fails)) : null, warns ? h('span', { class: 'ui-badge ui-badge-warning' }, tn('doc.warn', warns)) : null]
      : h('span', { class: 'ui-badge ui-badge-success' }, t('doc.allOk')))
    const shown = S.showPassed ? issues.concat(passed) : issues
    setKids($('findings'), [
      shown.length ? h('ul', { class: 'findings' }, shown.map(findingRow)) : null,
      passed.length ? h('div', { class: issues.length || S.showPassed ? 'more-findings' : null },
        h('button', { class: 'ui-btn ui-btn-link', type: 'button', 'data-focus': 'show-passed', 'aria-expanded': S.showPassed ? 'true' : 'false', onclick: () => { S.showPassed = !S.showPassed; keepFocus(renderChecks) } },
          S.showPassed ? t('doc.hidePassed') : tn('doc.showPassed', passed.length))) : null,
    ])
  }

  // ---------- desk ----------
  // Drawn like Mission Control: each Display is a row of Desktop thumbnails, each Placement a window on its
  // Desktop with the app's icon. Window places come from tileRects() and are a sketch, not real frames.
  // One blue-teal wallpaper for every Desktop, shifted slightly per Desktop so neighbours still differ.
  const WALLPAPER_HUES = [192, 204, 184, 212, 196, 188, 208]
  const noIcon = new Set()
  function appTile(app, name, cls) {
    const glyph = () => {
      const g = h('span', { class: cls + ' glyph', 'aria-hidden': 'true' }, (name || app).trim().charAt(0).toUpperCase() || '?')
      g.style.setProperty('--hue', String(appHue(app)))
      return g
    }
    if (noIcon.has(app)) return glyph()
    // ?v=2: icons answered before ETags were cached by browsers for a day; a new URL skips those copies.
    const img = h('img', { class: cls, alt: '', src: BOOT.basePath + '/api/icon/' + encodeURIComponent(app) + '.png?v=2', draggable: 'false' })
    img.addEventListener('error', () => { noIcon.add(app); img.replaceWith(glyph()) }, { once: true })
    return img
  }
  function deviceIcon(builtIn) {
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('class', 'device')
    svg.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', builtIn ? 'M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V16H5zM2.5 16h19l-1 2.5h-17z' : 'M3.5 5.5A1.5 1.5 0 0 1 5 4h14a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 19 17H5a1.5 1.5 0 0 1-1.5-1.5zM12 17v3M8 20h8')
    svg.append(path)
    return svg
  }
  const CHECK = 'M5 12.5l4.5 4.5L19 7.5'
  function badge(level) {
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', level === 'ok' ? CHECK : level === 'accent' ? 'M12 6v12M6 12h12' : level === 'fail' ? 'M7 7l10 10M17 7L7 17' : 'M12 6v7M12 17.5v.5')
    svg.append(path)
    return h('span', { class: 'win-badge' }, svg)
  }
  function windowTile(r, rect, display) {
    const chip = statusChip(r, display)
    const detail = placementDetail(r.placement)
    const name = placementName(r.placement)
    // The server's error already says what to do; the generic tip is only for statuses without one.
    const tip = [name + ' · ' + tm(chip), r.error || (chip.tip ? t(chip.tip) : '')].filter(Boolean).join('\n')
    const showState = chip.level !== 'ok' && !r.foundOn
    const el = h('li', { class: 'win lvl-' + chip.level, title: tip, 'data-app': r.placement.app },
      h('span', { class: 'win-bar', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      h('span', { class: 'win-body' },
        appTile(r.placement.app, name, 'win-icon'),
        h('span', { class: 'win-name' }, name),
        detail ? h('span', { class: 'win-detail' }, detail) : null,
        showState ? h('span', { class: 'win-state', 'aria-hidden': 'true' }, tm(chip)) : null),
      badge(chip.level),
      h('span', { class: 'sr-only' }, ' · ' + tm(chip)))
    el.style.left = rect.x + '%'
    el.style.top = rect.y + '%'
    el.style.width = rect.w + '%'
    el.style.height = rect.h + '%'
    return el
  }
  // Apps open on the Desktop that its Placements do not name, like a small Dock at the bottom.
  function dock(others) {
    const MAX = 6
    const names = others.map((o) => o.name).join(', ')
    return h('div', { class: 'dock', title: t('desk.othersTip', { apps: names }) },
      h('span', { class: 'sr-only' }, t('desk.othersTip', { apps: names })),
      others.slice(0, MAX).map((o) => appTile(o.app, o.name, 'dock-icon')),
      others.length > MAX ? h('span', { class: 'dock-more', 'aria-hidden': 'true' }, '+' + (others.length - MAX)) : null)
  }
  // Locations must remain legible even when a window tile is too small for text.
  function spaceNotes(placements, display) {
    const locations = new Map()
    const notes = []
    for (const p of placements) {
      const name = placementName(p.placement)
      const chip = statusChip(p, display)
      if (p.foundOn && (p.status === 'misplaced' || p.status === 'desktop-missing')) {
        const where = tm(chip)
        if (!locations.has(where)) locations.set(where, [])
        locations.get(where).push(name)
      }
      if (p.error) notes.push(h('li', { class: 'lvl-' + chip.level }, h('b', null, name), ' · ', p.error))
    }
    for (const [where, apps] of locations)
      notes.push(h('li', null, h('b', null, apps.join(lang === 'zh' ? '、' : ', ')), ' · ', where))
    return notes.length ? h('ul', { class: 'space-notes' }, notes) : null
  }
  function desktopThumb(d, desk) {
    const missing = d.connected && desk.spaceId === undefined
    const current = d.connected && d.currentDesktop === desk.index
    const others = desk.others || []
    const rects = tileRects(desk.placements.length, others.length ? 16 : 0)
    const screen = h('div', { class: 'thumb' + (missing ? ' thumb-missing' : '') },
      h('span', { class: 'menubar', 'aria-hidden': 'true' }),
      desk.placements.length
        ? h('ul', { class: 'wins' }, desk.placements.map((r, i) => windowTile(r, rects[i], d.uuid)))
        : h('span', { class: 'thumb-empty' }, t('desk.empty')),
      others.length ? dock(others) : null)
    screen.style.setProperty('--hue', String(WALLPAPER_HUES[(desk.index - 1) % WALLPAPER_HUES.length]))
    if (d.frame) screen.style.aspectRatio = d.frame.width + ' / ' + d.frame.height
    const n = desk.placements.length
    return h('section', { class: 'space' + (current ? ' is-current' : ''), 'aria-label': t('desk.desktop', { n: desk.index }) },
      screen,
      h('div', { class: 'space-cap' },
        h('b', null, t('desk.desktop', { n: desk.index })),
        missing ? h('span', { class: 'ui-badge ui-badge-warning ui-badge-sm', title: t('stTip.desktopMissing') }, t('desk.desktopAbsent')) : null,
        current ? h('span', { class: 'ui-badge ui-badge-accent ui-badge-sm' }, t('desk.current')) : null,
        n ? h('span', { class: 'faint' }, tn('desk.apps', n)) : null),
      spaceNotes(desk.placements, d.uuid))
  }
  function displayCard(d) {
    const count = desktopCount(d)
    const builtIn = d.builtIn === undefined ? /built-?in/i.test(d.name) : d.builtIn
    return h('article', { class: 'card display' + (d.connected ? '' : ' card-off') + (builtIn ? ' is-builtin' : ''), 'data-uuid': d.uuid },
      h('div', { class: 'card-head' },
        deviceIcon(builtIn),
        h('h3', { title: d.uuid }, d.name),
        h('span', { class: 'ui-badge' + (d.connected ? ' ui-badge-success' : '') }, h('span', { class: 'ui-badge-dot' }), d.connected ? t('desk.connected') : t('desk.notConnected')),
        h('span', { class: 'count' + (count.key === 'desk.countMissing' ? ' lvl-warn' : '') }, tm(count))),
      d.desktopsError ? note('warning', d.desktopsError, { role: 'status' }) : null,
      h('div', { class: 'spaces' }, d.desktops.map((desk) => desktopThumb(d, desk))),
      d.connected || BOOT.readOnly ? null : h('div', { class: 'card-foot' },
        h('button', { class: 'ui-btn ui-btn-ghost ui-btn-sm', type: 'button', 'data-focus': 'forget-' + d.uuid, disabled: Boolean(S.busy), title: t('desk.forgetHint'),
          onclick: () => openSnapshot({ kind: 'forget', uuid: d.uuid, name: d.name }) }, t('desk.forget'))))
  }
  // New Displays: connected but not in the Layout. Apply leaves them alone until the person adds them (ADR-0005).
  function newDisplayNotes() {
    const fresh = (S.state && S.state.plan && S.state.plan.newDisplays) || []
    return fresh.map((d) => note('note', noteRow(t('desk.newDisplay', { name: d.name, n: d.desktopsFound }),
      BOOT.readOnly ? null : h('button', { class: 'ui-btn ui-btn-default ui-btn-sm', type: 'button', 'data-focus': 'add-' + d.uuid, disabled: Boolean(S.busy),
        onclick: () => openSnapshot({ kind: 'add', uuid: d.uuid, name: d.name }) }, t('desk.addDisplay'))), { class: 'new-display', role: 'status', 'data-uuid': d.uuid }))
  }
  // The Displays as System Settings > Displays arranges them; a click scrolls to that Display's row.
  function arrangement(displays) {
    const placed = displays.filter((d) => d.connected && d.frame)
    if (placed.length < 2) return null
    const map = arrangementMap(placed.map((d) => d.frame))
    const maxH = 150
    const maxW = 320
    const width = Math.min(maxW, maxH * map.ratio)
    const box = h('div', { class: 'arr-box' }, placed.map((d, i) => {
      const r = map.rects[i]
      const main = d.frame.x === 0 && d.frame.y === 0
      const el = h('button', { class: 'arr-screen' + (main ? ' is-main' : ''), type: 'button', 'data-focus': 'arr-' + d.uuid, title: d.name + (d.currentDesktop ? ' · ' + t('desk.desktop', { n: d.currentDesktop }) : ''),
        onclick: () => { const card = document.querySelector('[data-uuid="' + CSS.escape(d.uuid) + '"]'); if (card) card.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }) } },
        main ? h('span', { class: 'arr-menubar', 'aria-hidden': 'true' }) : null,
        h('span', { class: 'arr-name' }, d.name),
        d.currentDesktop ? h('span', { class: 'arr-desk' }, t('desk.desktop', { n: d.currentDesktop })) : null)
      el.style.left = r.x + '%'
      el.style.top = r.y + '%'
      el.style.width = r.w + '%'
      el.style.height = r.h + '%'
      return el
    }))
    box.style.width = Math.round(width) + 'px'
    box.style.height = Math.round(width / map.ratio) + 'px'
    return h('figure', { class: 'arr', title: t('desk.arrangementTip') },
      h('figcaption', { class: 'small muted' }, t('desk.arrangement')), box)
  }
  function legend() {
    const item = (level, key) => h('span', { class: 'legend-item lvl-' + level }, badge(level), t(key))
    return h('div', { class: 'legend-wrap' },
      h('p', { class: 'desk-intro small muted' }, t('desk.intro')),
      h('div', { class: 'legend small muted' },
        item('ok', 'legend.ok'), item('accent', 'legend.open'), item('warn', 'legend.misplaced'), item('fail', 'legend.failed'),
        h('span', { class: 'legend-item' }, h('span', { class: 'legend-dock', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), t('legend.others'))))
  }
  // A failure takes a danger note; an empty desk takes the shared empty state.
  function failBlock(title, kids) { return note('danger', kids, { title, role: 'alert', class: 'state-note' }) }
  function emptyBlock(title, description, action) {
    return h('div', { class: 'ui-empty ui-empty-bordered' },
      h('div', { class: 'ui-empty-header' }, h('h3', { class: 'ui-empty-title' }, title), h('p', { class: 'ui-empty-description' }, description)),
      h('div', { class: 'ui-empty-content' }, action))
  }
  function retryButton() {
    return h('div', { class: 'state-actions' }, h('button', { class: 'ui-btn ui-btn-outline', type: 'button', 'data-focus': 'retry', onclick: () => load() }, t('btn.retry')))
  }
  function snapshotButton(primary) {
    return BOOT.readOnly
      ? h('p', { class: 'muted' }, t('view.emptyCli'))
      : h('button', { class: 'ui-btn ' + (primary ? 'ui-btn-default' : 'ui-btn-outline'), type: 'button', 'data-focus': 'view-snapshot', disabled: Boolean(S.busy), onclick: openSnapshot }, icon('camera'), t('act.snapshot'))
  }
  function renderDesk() {
    const box = $('desk')
    const view = mainView(S.state, S.loadError, S.loading)
    box.setAttribute('aria-busy', view === 'loading' ? 'true' : 'false')
    if (view === 'loading') return
    let out
    if (view === 'error') out = failBlock(t('view.loadFailed'), [h('p', null, S.loadError.message), retryButton()])
    else if (view === 'empty') out = emptyBlock(t('view.emptyTitle'), t('view.emptyBody'), snapshotButton(true))
    else if (view === 'invalid') out = failBlock(t('view.invalidTitle'), [
      h('ul', null, (S.state.layoutErrors || []).map((e) => h('li', null, e))),
      h('p', null, t('view.invalidBody', { path: S.state.layoutPath })), h('div', { class: 'state-actions' }, snapshotButton(false))])
    else if (view === 'unreadable') out = failBlock(t('view.unreadableTitle'), [h('p', null, S.state.layoutError || ''), retryButton()])
    else if (view === 'desk-error') out = failBlock(t('view.deskTitle'), [h('p', null, S.state.planError || ''), h('p', null, t('view.deskBody')), retryButton()])
    else {
      const displays = shownDisplays()
      out = displays.length
        ? h('div', { class: 'cards' },
          newDisplayNotes(),
          h('div', { class: 'desk-top' }, arrangement(displays), legend()),
          displayRows(displays).map((row) => {
            const el = h('div', { class: 'display-row' }, row.map((i) => displayCard(displays[i])))
            el.style.setProperty('--n', String(row.length))
            return el
          }))
        : note('note', t('desk.noDisplays'))
    }
    setKids(box, out)
  }

  // ---------- dialogs ----------
  // seq tags each dialog request; closing or reopening the dialog moves it on, so an answer to an older request is
  // dropped instead of overwriting the dialog now on screen.
  const dlg = { el: null, kind: null, busy: false, seq: 0, returnKey: '' }
  function ensureDialog() {
    if (dlg.el) return dlg.el
    dlg.el = h('dialog', { class: 'ui-dialog', 'aria-labelledby': 'dlg-title' })
    dlg.el.addEventListener('cancel', (e) => { if (dlg.busy) e.preventDefault() })
    dlg.el.addEventListener('click', (e) => { if (e.target === dlg.el && !dlg.busy) dlg.el.close() })
    dlg.el.addEventListener('close', () => {
      dlg.kind = null
      dlg.seq++
      // The browser puts focus back on the button that opened the dialog, unless a render replaced that button.
      const key = dlg.returnKey
      setTimeout(() => { if (focusLost()) restoreFocus(key) }, 0)
    })
    document.body.append(dlg.el)
    return dlg.el
  }
  function dialogFrame(title, body, foot) {
    setKids(dlg.el, [
      h('div', { class: 'ui-dialog-header' }, h('h2', { id: 'dlg-title', class: 'ui-dialog-title' }, title)),
      h('div', { class: 'ui-dialog-body dlg-body' }, body),
      foot ? h('div', { class: 'ui-dialog-footer' }, foot) : null,
      h('button', { class: 'ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon ui-dialog-close', type: 'button', 'aria-label': t('btn.close'), disabled: dlg.busy, onclick: () => dlg.el.close() }, icon('x')),
    ])
  }
  // Returns the tag of the request the dialog now waits for.
  function showDialog(kind) {
    const el = ensureDialog()
    if (!el.open) dlg.returnKey = focusKeyOf(document.activeElement)
    dlg.kind = kind
    if (!el.open) { el.showModal(); raiseToasts() }
    return ++dlg.seq
  }
  function cancelButton(label) {
    return h('button', { class: 'ui-btn ui-btn-ghost', type: 'button', disabled: dlg.busy, onclick: () => dlg.el.close() }, label || t('btn.cancel'))
  }
  function loadingBody(key) { return h('p', { class: 'muted' }, spinner(), ' ', t(key)) }
  // A busy server (other changes still running) is a wait, not a failure.
  function errorBody(err, retry) {
    const busy = err.code === 'busy' || err.code === 'apply-running'
    return note(busy ? 'warning' : 'danger', noteRow(err.message,
      retry ? h('button', { class: 'ui-btn ui-btn-outline ui-btn-sm', type: 'button', onclick: retry }, t('btn.retry')) : null), { role: busy ? 'status' : 'alert' })
  }

  // Snapshot: preview first (never writes), then write what the viewer saw: its changes and the signature of the
  // layout it would write. If the desk moved on in between, the server answers 409 "changed" with the new preview,
  // which replaces the old one here.
  // target: null for the whole desk, else { kind: 'add' | 'forget', uuid, name } for one Display.
  const snap = { data: null, error: null, loading: false, writing: false, changed: false, target: null }
  function snapRequest(extra) {
    const t = snap.target
    return [t && t.kind === 'forget' ? '/api/forget' : '/api/snapshot', Object.assign(t ? { display: t.uuid } : {}, extra)]
  }
  function snapTitle() { return snap.target ? t(snap.target.kind === 'forget' ? 'snap.forgetTitle' : 'snap.addTitle', { name: snap.target.name }) : t('snap.title') }
  async function openSnapshot(target) {
    if (S.busy) return
    Object.assign(snap, { data: null, error: null, loading: true, writing: false, changed: false, target: target && target.kind ? target : null })
    const seq = showDialog('snapshot')
    renderSnapshot()
    let data = null
    let error = null
    try { data = await api(...snapRequest({ confirm: false })) } catch (e) { error = e }
    if (seq !== dlg.seq) return
    Object.assign(snap, { data, error, loading: false })
    renderSnapshot()
  }
  function renderSnapshot() {
    if (snap.loading) { dialogFrame(snapTitle(), loadingBody('snap.reading'), cancelButton()); return }
    if (!snap.data) { dialogFrame(snapTitle(), errorBody(snap.error, () => openSnapshot(snap.target)), cancelButton(t('btn.close'))); return }
    const d = snap.data
    const mode = snapshotMode(d)
    const body = []
    if (snap.changed) body.push(note('warning', t('snap.changed'), { role: 'status' }))
    if (snap.error) body.push(errorBody(snap.error))
    if (mode === 'new') {
      body.push(h('p', null, t('snap.new', { path: d.path })))
      body.push(h('ul', { class: 'plain-list' }, d.displays.map((x) => h('li', null, t('snap.displayLine', { name: x.name, desktops: x.desktops, apps: x.placements })))))
    } else if (mode === 'same') body.push(h('p', null, t('snap.same', { path: d.path })))
    else {
      body.push(h('p', null, t('snap.changes', { path: d.path })))
      body.push(h('pre', { class: 'diff' }, d.changes.map((l) => h('span', { class: diffKind(l) || null }, l))))
      if (d.previous === 'ok') body.push(h('p', { class: 'muted small' }, t('snap.keepIgnore')))
    }
    if (mode !== 'same') body.push(h('p', { class: 'muted small' }, snap.target
      ? t(snap.target.kind === 'forget' ? 'snap.cliForget' : 'snap.cliAdd', { uuid: snap.target.uuid })
      : t(mode === 'new' ? 'snap.cliNew' : 'snap.cli')))
    const foot = mode === 'same'
      ? [cancelButton(t('btn.close'))]
      : [cancelButton(), h('button', { id: 'snap-confirm', class: 'ui-btn ui-btn-default', type: 'button', disabled: snap.writing, 'aria-busy': snap.writing ? 'true' : null, 'aria-label': snap.writing ? t('snap.writing') : null, onclick: confirmSnapshot },
          mode === 'new' ? t('snap.write') : t('snap.writeChanges'), snap.writing ? busySpinner() : null)]
    dialogFrame(snapTitle(), body, foot)
  }
  async function confirmSnapshot() {
    const seq = dlg.seq
    snap.writing = true
    snap.error = null
    dlg.busy = true
    renderSnapshot()
    try {
      await api(...snapRequest({ confirm: true, changes: snap.data.changes, signature: snap.data.signature }))
      dlg.busy = false
      snap.writing = false
      dlg.el.close()
      toast(t('toast.snapWritten'))
      load({ clearApplied: true })
      return
    } catch (e) {
      dlg.busy = false
      snap.writing = false
      if (seq !== dlg.seq) return
      if (e.code === 'changed' && e.data) { snap.data = e.data; snap.changed = true } else snap.error = e
    }
    renderSnapshot()
  }

  // Fix settings: the same two steps as deskset doctor --fix, then --fix --yes. The confirm sends the commands the
  // preview showed (expected); if the settings changed since, the server answers 409 "changed" with the new preview.
  const fx = { data: null, error: null, loading: false, applying: false, changed: false }
  function fixChanges(data) { return data.fixes.map((f) => f.change).filter((c, i, all) => all.indexOf(c) === i) }
  async function openFix() {
    if (S.busy) return
    Object.assign(fx, { data: null, error: null, loading: true, applying: false, changed: false })
    const seq = showDialog('fix')
    renderFix()
    let data = null
    let error = null
    try { data = await api('/api/doctor/fix', { confirm: false }) } catch (e) { error = e }
    if (seq !== dlg.seq) return
    Object.assign(fx, { data, error, loading: false })
    renderFix()
  }
  function renderFix() {
    if (fx.loading) { dialogFrame(t('fix.title'), loadingBody('fix.checking'), cancelButton()); return }
    if (!fx.data) { dialogFrame(t('fix.title'), errorBody(fx.error, openFix), cancelButton(t('btn.close'))); return }
    const changedNote = fx.changed ? note('warning', t('fix.changed'), { role: 'status' }) : null
    const fixes = fx.data.fixes
    if (!fixes.length) { dialogFrame(t('fix.title'), [changedNote, h('p', null, t('fix.nothing'))], cancelButton(t('btn.close'))); return }
    const ids = fixes.map((f) => f.id)
    const what = fx.data.findings.filter((f) => ids.includes(f.id))
    dialogFrame(t('fix.title'), [
      changedNote,
      fx.error ? errorBody(fx.error) : null,
      h('p', null, t('fix.body')),
      what.length ? h('ul', { class: 'plain-list' }, what.map((f) => h('li', null, f.message))) : null,
      h('p', null, t('fix.will')),
      fixChanges(fx.data).map((c) => h('code', { class: 'cmd' }, c)),
      h('p', { class: 'muted small' }, t('fix.cli')),
    ], [cancelButton(), h('button', { id: 'fix-confirm', class: 'ui-btn ui-btn-default', type: 'button', disabled: fx.applying, 'aria-busy': fx.applying ? 'true' : null, 'aria-label': fx.applying ? t('fix.applying') : null, onclick: confirmFix },
      t('fix.apply'), fx.applying ? busySpinner() : null)])
  }
  async function confirmFix() {
    const seq = dlg.seq
    fx.applying = true
    fx.error = null
    dlg.busy = true
    renderFix()
    try {
      const done = await api('/api/doctor/fix', { confirm: true, expected: fixChanges(fx.data) })
      dlg.busy = false
      fx.applying = false
      dlg.el.close()
      // Only a fix that ran restarted the Dock.
      if (done.fixes.some((f) => f.applied)) toast(t('toast.fixed'))
      else toast(t('toast.fixNothing'), { kind: 'plain' })
      load()
      return
    } catch (e) {
      dlg.busy = false
      fx.applying = false
      if (seq !== dlg.seq) return
      if (e.code === 'changed' && e.data) { fx.data = e.data; fx.changed = true } else fx.error = e
    }
    renderFix()
  }

  // ---------- Apply ----------
  // Apply can take about 30 s; every action button stays disabled until it ends, and the cards then show its result.
  async function runApply() {
    if (S.busy) return
    S.busy = 'apply'
    renderAll()
    try {
      const run = await api('/api/apply', {})
      S.applied = { result: run.result, at: Date.now() }
    } catch (e) {
      // Another Apply or other changes still running: the server's message says to wait; nothing failed.
      if (e.code === 'apply-running' || e.code === 'busy') toast(e.message, { kind: 'warn' })
      else toast(t('toast.applyFailed', { msg: e.message }), { kind: 'fail' })
    }
    S.busy = null
    renderAll()
    load()
  }

  // ---------- loading ----------
  function renderAll() { keepFocus(() => { renderTop(); renderBanners(); renderActions(); renderMeta(); renderChecks(); renderDesk() }) }
  // A load asked for while one runs is queued, never dropped, so a change made meanwhile always ends up on screen.
  let queued = null
  function mergeLoads(a, b) {
    if (!a) return b
    return { announce: Boolean(a.announce || b.announce), clearApplied: Boolean(a.clearApplied || b.clearApplied), quiet: Boolean(a.quiet && b.quiet) }
  }
  async function load(opts) {
    opts = opts || {}
    if (S.loading) {
      queued = mergeLoads(queued, opts)
      return
    }
    S.loading = true
    if (!opts.quiet) renderTop()
    // A failure banner from an earlier load stays on screen until a full render replaces it.
    const hadError = Boolean(S.loadError)
    let state = null
    let error = null
    try { state = await api('/api/state') } catch (e) { error = e }
    // An automatic refresh that finds the same desk only updates the time, so the page does not flicker and keeps
    // keyboard focus and open tooltips.
    const sig = state ? JSON.stringify(Object.assign({}, state, { generatedAt: '' })) : ''
    const same = Boolean(opts.quiet && state && sig === S.sig && !hadError && !(opts.clearApplied && S.applied))
    // The server has newer deskset code than this page (a Portal swapped it in): load the new page.
    if (state && shouldReload({ pageBuild: BOOT.build, serverBuild: state.build, busy: S.busy, dialogOpen: Boolean(dlg.kind), appliedAt: S.applied ? S.applied.at : null, now: Date.now(), keepAppliedMs: KEEP_APPLIED_MS })) {
      S.loading = false
      location.reload()
      return
    }
    if (state) {
      S.state = state
      S.sig = sig
      S.loadError = null
      S.loadedAt = Date.now()
      if (opts.clearApplied) S.applied = null
    } else if (!opts.quiet || !S.state) S.loadError = error
    S.loading = false
    const next = queued
    queued = null
    // The queued load renders and announces for both, so this one's toast is not lost.
    if (next) return load(mergeLoads(next, { announce: opts.announce, clearApplied: false, quiet: opts.quiet }))
    if (same || (opts.quiet && !state && S.state)) renderTop()
    else renderAll()
    if (opts.announce) {
      if (state) toast(t('toast.refreshed'), { kind: 'plain', key: 'refresh' })
      else toast(t('toast.refreshFailed', { msg: error.message }), { kind: 'fail', key: 'refresh' })
    }
  }

  // ---------- start ----------
  $('ver').textContent = BOOT.version ? 'v' + BOOT.version : ''
  $('refresh').addEventListener('click', () => load({ announce: true, clearApplied: true }))
  // Live while visible: right away when the page comes back, then every few seconds (autoRefresh decides).
  const AUTO_REFRESH_MS = 5000
  const KEEP_APPLIED_MS = 15000
  function tick() {
    const next = autoRefresh({ hidden: document.hidden, loading: S.loading, busy: S.busy, appliedAt: S.applied ? S.applied.at : null, now: Date.now(), keepAppliedMs: KEEP_APPLIED_MS })
    if (next !== 'skip') load({ quiet: true, clearApplied: next === 'refresh-clear' })
  }
  setInterval(tick, AUTO_REFRESH_MS)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick() })
  window.addEventListener('focus', tick)
  for (const code of ['en', 'zh']) $('lang-' + code).addEventListener('click', () => setLang(code))
  function setLang(code) {
    if (hostLang || code === lang) return
    lang = code
    prefs.lang = lang
    savePrefs()
    renderStatic()
    renderAll()
    if (dlg.kind === 'snapshot') renderSnapshot()
    else if (dlg.kind === 'fix') renderFix()
  }
  $('theme').addEventListener('click', () => {
    const order = CHOICES.theme
    prefs.theme = order[(order.indexOf(prefs.theme) + 1) % order.length]
    savePrefs()
    applyTheme()
    renderStatic()
    toast(t('theme.' + prefs.theme), { key: 'theme', kind: 'plain' })
  })
  applyTheme()
  renderStatic()
  load()
`

/** The page script: the tested helpers, then the page logic, in one strict-mode function. */
export const PAGE_SCRIPT = `(() => {\n  'use strict'\n${LOGIC}\n${MAIN}})()\n`

// Pure helpers for the Panel page. Pattern copied from sideby src/panel/page-logic.ts (sideby ADR-0006: the Kit
// starts as a copy). page-script.ts embeds them with Function.prototype.toString(), so the browser runs exactly the
// code these tests cover. Each function must be self-contained: no imports, no references to module scope or to
// each other except through parameters, and only type annotations as TypeScript (they are stripped by Node and by
// the build, leaving plain JavaScript).

/** The parts of a PlacementResult the helpers read. */
export interface LogicPlacement {
  placement: { app: string; name?: string; url?: string; path?: string }
  status: string
  foundOn?: { display: string; displayName: string; desktop: number }
  movable?: boolean
  error?: string
}

export interface LogicFinding {
  level: string
  id: string
  message: string
  fix?: string
  fixable?: boolean
}

/** A message key with its placeholder values, turned into text by the page's t(). */
export interface Msg {
  key: string
  vars: Record<string, string | number>
}

/** What a Placement is called on the page: its `name`, else the last part of its bundle id. */
export function placementName(p: { app: string; name?: string }): string {
  if (p.name) return p.name
  const parts = p.app.split('.')
  return parts[parts.length - 1] || p.app
}

/** A second line for a Placement: the URL's host and path, or the file it opens; empty for a plain app. */
export function placementDetail(p: { url?: string; path?: string }): string {
  if (p.url) {
    try {
      const u = new URL(p.url)
      const rest = u.pathname === '/' ? '' : u.pathname
      return (u.host || p.url) + rest
    } catch {
      return p.url
    }
  }
  if (p.path) {
    const parts = p.path.replace(/\/+$/, '').split('/')
    return parts[parts.length - 1] || p.path
  }
  return ''
}

/**
 * The chip for one Placement: message key, level (`ok`, `accent`, `warn`, `fail`, `muted`) and the key of the
 * tooltip that says what happens next. Unknown statuses show as they are, muted. With `display` (the uuid of the
 * Display the Placement belongs to), a Misplaced Window on that same Display names only its Desktop.
 */
export function statusChip(r: LogicPlacement, display?: string): Msg & { level: string; tip: string } {
  switch (r.status) {
    case 'ok':
      return { key: 'st.ok', vars: {}, level: 'ok', tip: 'stTip.ok' }
    case 'open':
      return { key: 'st.open', vars: {}, level: 'accent', tip: 'stTip.open' }
    case 'misplaced': {
      const tip = r.movable ? 'stTip.misplacedMovable' : 'stTip.misplaced'
      if (r.foundOn && display !== undefined && r.foundOn.display === display)
        return {
          key: 'st.misplacedHere',
          vars: { desktop: r.foundOn.desktop },
          level: 'warn',
          tip,
        }
      return r.foundOn
        ? {
            key: 'st.misplaced',
            vars: { desktop: r.foundOn.desktop, display: r.foundOn.displayName || r.foundOn.display },
            level: 'warn',
            tip,
          }
        : { key: 'st.misplacedSomewhere', vars: {}, level: 'warn', tip }
    }
    case 'display-missing':
      return { key: 'st.displayMissing', vars: {}, level: 'muted', tip: 'stTip.displayMissing' }
    case 'desktop-missing':
      return { key: 'st.desktopMissing', vars: {}, level: 'warn', tip: 'stTip.desktopMissing' }
    case 'needs-new-window':
      return { key: 'st.needsNewWindow', vars: {}, level: 'warn', tip: 'stTip.needsNewWindow' }
    case 'opened':
      return { key: 'st.opened', vars: {}, level: 'ok', tip: 'stTip.opened' }
    case 'moved':
      return { key: 'st.moved', vars: {}, level: 'ok', tip: 'stTip.moved' }
    case 'timeout':
      return { key: 'st.timeout', vars: {}, level: 'fail', tip: 'stTip.timeout' }
    case 'failed':
      return { key: 'st.failed', vars: {}, level: 'fail', tip: 'stTip.failed' }
    default:
      return { key: 'st.other', vars: { status: r.status }, level: 'muted', tip: '' }
  }
}

/** "N of M Desktops" for a Display card: what the Display has now against what the Layout needs. */
export function desktopCount(d: { connected: boolean; desktopsFound: number; desktops: unknown[] }): Msg {
  const need = d.desktops.length
  const found = d.desktopsFound
  if (!d.connected)
    return { key: need === 1 ? 'desk.countOffline.one' : 'desk.countOffline.other', vars: { n: need } }
  if (found < need) return { key: 'desk.countMissing', vars: { found, need } }
  if (found > need) return { key: 'desk.countExtra', vars: { found, need } }
  return { key: need === 1 ? 'desk.count.one' : 'desk.count.other', vars: { n: need } }
}

/** Placements per status over every Display and Desktop. */
export function tally(
  displays: { desktops: { placements: { status: string }[] }[] }[],
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const d of displays)
    for (const desk of d.desktops) for (const p of desk.placements) out[p.status] = (out[p.status] || 0) + 1
  return out
}

/**
 * The summary line as parts in a fixed order, problems first. `sum.allOk` alone when every Placement is `ok`; after
 * an Apply that opened windows the parts are listed, so the line says how many it opened. Empty when the Layout
 * places nothing.
 */
export function summaryParts(counts: Record<string, number>): Msg[] {
  const order: [string, string][] = [
    ['failed', 'sum.failed'],
    ['timeout', 'sum.timeout'],
    ['open', 'sum.open'],
    ['misplaced', 'sum.misplaced'],
    ['needs-new-window', 'sum.needsNewWindow'],
    ['desktop-missing', 'sum.desktopMissing'],
    ['display-missing', 'sum.displayMissing'],
    ['opened', 'sum.opened'],
    ['moved', 'sum.moved'],
    ['ok', 'sum.ok'],
  ]
  let total = 0
  for (const k of Object.keys(counts)) total += counts[k] || 0
  if (total === 0) return []
  if (counts.ok === total) return [{ key: 'sum.allOk', vars: { n: total } }]
  const out: Msg[] = []
  for (const [status, key] of order) if (counts[status]) out.push({ key, vars: { n: counts[status] } })
  return out
}

/** Findings most serious first (`fail`, `warn`, then the rest), keeping Doctor's order within a level. */
export function sortFindings<F extends { level: string }>(findings: F[]): F[] {
  const rank = (l: string) => (l === 'fail' ? 0 : l === 'warn' ? 1 : 2)
  return findings
    .map((f, i) => ({ f, i }))
    .sort((a, b) => rank(a.f.level) - rank(b.f.level) || a.i - b.i)
    .map((x) => x.f)
}

/**
 * Which main view the page shows: `loading` before the first answer, `error` when it never came, `empty` with no
 * layout file, `invalid` or `unreadable` for a bad one, `desk-error` when the desk could not be read, else `plan`.
 */
export function mainView(
  state: { layout: string; plan?: unknown } | null,
  loadError: unknown,
  loading: boolean,
): string {
  if (!state) return loading || !loadError ? 'loading' : 'error'
  if (state.layout === 'missing') return 'empty'
  if (state.layout === 'invalid') return 'invalid'
  if (state.layout !== 'ok') return 'unreadable'
  return state.plan ? 'plan' : 'desk-error'
}

/**
 * What the Snapshot dialog offers for a preview: `new` (no file yet, written as is), `same` (nothing to write) or
 * `replace` (changes to confirm, the CLI's exit 10).
 */
export function snapshotMode(p: { previous: string; changes: string[] }): string {
  if (p.previous === 'missing') return 'new'
  return p.changes.length ? 'replace' : 'same'
}

/** How the Snapshot dialog colors one line of the layout diff: `add` (+), `del` (-), `chg` (~) or `` for the rest. */
export function diffKind(line: string): string {
  const c = line.charAt(0)
  return c === '+' ? 'add' : c === '-' ? 'del' : c === '~' ? 'chg' : ''
}

/** A window's place in a Desktop thumbnail, in percent of the thumbnail's width and height. */
export interface TileRect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Where the Desk view draws `n` windows on a Desktop thumbnail, below its menu bar: one fills it, two side by side,
 * three as one on the left and two stacked on the right, more in a grid filled row by row. `reserveBottom` (percent)
 * keeps room for the Dock. A sketch only: deskset does not know or set real window frames.
 */
export function tileRects(n: number, reserveBottom = 0): TileRect[] {
  const left = 4
  const top = 13
  const width = 92
  const height = 82 - reserveBottom
  const gap = 2.5
  const r = (v: number) => Math.round(v * 100) / 100
  const rect = (x: number, y: number, w: number, h: number) => ({ x: r(x), y: r(y), w: r(w), h: r(h) })
  if (n <= 0) return []
  if (n === 1) return [rect(left + 4, top + 2, width - 8, height - 4)]
  const half = (width - gap) / 2
  if (n === 2) return [rect(left, top, half, height), rect(left + half + gap, top, half, height)]
  if (n === 3) {
    const row = (height - gap) / 2
    return [
      rect(left, top, half, height),
      rect(left + half + gap, top, half, row),
      rect(left + half + gap, top + row + gap, half, row),
    ]
  }
  const cols = Math.ceil(Math.sqrt(n))
  const rows = Math.ceil(n / cols)
  const w = (width - gap * (cols - 1)) / cols
  const h = (height - gap * (rows - 1)) / rows
  const out: TileRect[] = []
  for (let i = 0; i < n; i++) {
    const c = i % cols
    const row = Math.floor(i / cols)
    out.push(rect(left + c * (w + gap), top + row * (h + gap), w, h))
  }
  return out
}

/** A stable hue (0–359) for an app, used for the letter tile when its icon is not available. */
export function appHue(app: string): number {
  let hash = 0
  for (let i = 0; i < app.length; i++) hash = (hash * 31 + app.charCodeAt(i)) >>> 0
  return hash % 360
}

/** A Display's place in the arrangement, as Plan reports it: global points, y going down. */
export interface LogicFrame {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The order the Desk view shows Displays in, as rows of indexes into `displays`, following where they sit in
 * System Settings > Displays: Displays stacked one above the other get rows top to bottom, Displays side by side
 * (their heights overlap by half the shorter one or more) share a row, left to right. Displays without a frame
 * (not connected) come last, one row each, in layout order.
 */
export function displayRows(displays: { connected: boolean; frame?: LogicFrame }[]): number[][] {
  const placed: { i: number; f: LogicFrame }[] = []
  const rest: number[] = []
  displays.forEach((d, i) => {
    if (d.connected && d.frame) placed.push({ i, f: d.frame })
    else rest.push(i)
  })
  placed.sort((a, b) => a.f.y - b.f.y || a.f.x - b.f.x)
  const rows: { i: number; f: LogicFrame }[][] = []
  for (const p of placed) {
    const row = rows.find((r) =>
      r.some((q) => {
        const overlap = Math.min(p.f.y + p.f.height, q.f.y + q.f.height) - Math.max(p.f.y, q.f.y)
        return overlap >= Math.min(p.f.height, q.f.height) / 2
      }),
    )
    if (row) row.push(p)
    else rows.push([p])
  }
  const out = rows.map((r) => r.sort((a, b) => a.f.x - b.f.x).map((p) => p.i))
  for (const i of rest) out.push([i])
  return out
}

/**
 * The arrangement map: each frame as a rectangle in percent of the box around all of them, and that box's aspect
 * ratio (width / height). Empty with no frames.
 */
export function arrangementMap(frames: LogicFrame[]): {
  ratio: number
  rects: { x: number; y: number; w: number; h: number }[]
} {
  if (!frames.length) return { ratio: 1, rects: [] }
  const left = Math.min(...frames.map((f) => f.x))
  const top = Math.min(...frames.map((f) => f.y))
  const width = Math.max(...frames.map((f) => f.x + f.width)) - left || 1
  const height = Math.max(...frames.map((f) => f.y + f.height)) - top || 1
  const r = (v: number) => Math.round(v * 100) / 100
  return {
    ratio: r(width / height),
    rects: frames.map((f) => ({
      x: r(((f.x - left) / width) * 100),
      y: r(((f.y - top) / height) * 100),
      w: r((f.width / width) * 100),
      h: r((f.height / height) * 100),
    })),
  }
}

/**
 * What a timer tick or a return to the page does: `skip` while the page is hidden, a load runs or an action is
 * busy; `refresh-clear` once an Apply result has been shown for `keepAppliedMs`, so the live comparison comes back;
 * else `refresh`, which keeps a fresh Apply result on screen.
 */
export function autoRefresh(s: {
  hidden: boolean
  loading: boolean
  busy: unknown
  appliedAt: number | null
  now: number
  keepAppliedMs: number
}): string {
  if (s.hidden || s.loading || s.busy) return 'skip'
  if (s.appliedAt !== null && s.now - s.appliedAt >= s.keepAppliedMs) return 'refresh-clear'
  return 'refresh'
}

/**
 * True when the server renders another page build than the one on screen, so the page should reload itself; never
 * while an action runs, a dialog is open or an Apply result is still shown (`appliedAt` less than `keepAppliedMs`
 * ago), so nothing the viewer is doing or reading is lost.
 */
export function shouldReload(s: {
  pageBuild: string
  serverBuild?: string
  busy: unknown
  dialogOpen: boolean
  appliedAt: number | null
  now: number
  keepAppliedMs: number
}): boolean {
  const showingApply = s.appliedAt !== null && s.now - s.appliedAt < s.keepAppliedMs
  return Boolean(
    s.pageBuild &&
      s.serverBuild &&
      s.serverBuild !== s.pageBuild &&
      !s.busy &&
      !s.dialogOpen &&
      !showingApply,
  )
}

/**
 * The page's language: the host's `en` or `zh` when it set one, else the viewer's saved choice, else `zh` for a
 * Chinese browser and `en` for any other.
 */
export function pickLang(host: string, saved: string, browser: string): 'en' | 'zh' {
  if (host === 'en' || host === 'zh') return host
  if (saved === 'en' || saved === 'zh') return saved
  return /^zh/i.test(browser) ? 'zh' : 'en'
}

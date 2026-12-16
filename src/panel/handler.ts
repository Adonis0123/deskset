// HTTP handler for the local Panel, mountable under any basePath; standalone and embedded use the same rules.
// Copied from sideby src/panel/handler.ts (sideby ADR-0006: the Kit starts as a copy). The contract a Portal relies
// on is kept: the PanelHandlerOptions fields, the Promise<boolean> result (false outside basePath), the `token`
// property, the CSP with `frame-ancestors 'self'` and a nonce, and Host, Origin and token checks on every POST.
// The routes are deskset's; each one calls the same Runtime function as the matching CLI command.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type DoctorReport, fixableFindings } from '../core/doctor.ts'
import { UserError } from '../core/errors.ts'
import { BUNDLE_ID } from '../core/icon-id.ts'
import { tildify } from '../core/paths.ts'
import { settingsFixes } from '../core/settings.ts'
import type { ApplyResult, Finding, Plan } from '../core/types.ts'
import type { Runtime, SnapshotPlan } from '../runtime.ts'
import { FAVICON_SVG, ICON_SVG } from './brand-mark.ts'
import { type HostLang, resolveLang } from './i18n.ts'
import { type PanelAsk, pageBuild, renderPage } from './page.ts'

export type { PanelAsk }

import { type PanelTheme, resolveTheme } from './theme.ts'

export const MAX_BODY_BYTES = 64 * 1024
/** Write requests allowed to wait behind the running one; more get 503 `busy`. */
export const MAX_QUEUED_WRITES = 4
/** Header the page sends its per-instance token in. */
const TOKEN_HEADER = 'x-deskset-token'

/** The version in deskset's package.json, found by walking up from this file (source and dist alike). */
export function packageVersion(): string {
  let dir = dirname(fileURLToPath(import.meta.url))
  for (;;) {
    try {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        name?: string
        version?: string
      }
      if (pkg.name === 'deskset') return pkg.version ?? 'unknown'
    } catch {}
    const up = dirname(dir)
    if (up === dir) return 'unknown'
    dir = up
  }
}

export const PANEL_VERSION = packageVersion()

export interface PanelHandlerOptions {
  /** A Runtime, or a factory called per request so every response reflects the disk. */
  runtime: Runtime | (() => Runtime | Promise<Runtime>)
  /** Mount point such as `/desk`; empty or `/` for the root. */
  basePath?: string
  /** Accepted `Host` header values, including the actual port. */
  allowedHosts: string[]
  /** Hides the write buttons and rejects every POST (Apply, Snapshot, Fix settings and their previews) with 403. */
  readOnly?: boolean
  version?: string
  /**
   * Design tokens that make the page match the embedding page (the same PanelTheme as sideby's). Checked when the
   * handler is created: an unknown token or a value that could leave its CSS declaration throws a TypeError.
   */
  theme?: PanelTheme
  /**
   * The page's language. `en` or `zh` wins over what the viewer saved and hides the page's own switch; `auto` (the
   * default) keeps the viewer's saved choice, then the browser language. Checked when the handler is created: any
   * other value throws a TypeError. Being a creation option, it changes only when the Portal creates the handler again.
   */
  lang?: HostLang
  /**
   * How the page hands an AI Task to the Portal around it (ADR-0004). With `{ bridge: 'postMessage' }`, and only while
   * the page sits in a frame, each Doctor Finding that Fix settings cannot fix gets a "Let AI fix it" button that posts
   * the Finding to the parent page. Absent: no button. Checked when the handler is created: any other value throws a
   * TypeError.
   */
  ask?: PanelAsk
}

/** Checks the handler's `ask` option; absent stays absent. */
export function resolveAsk(value: unknown): PanelAsk | undefined {
  if (value === undefined) return undefined
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (value as { bridge?: unknown }).bridge !== 'postMessage' ||
    Object.keys(value).length !== 1
  )
    throw new TypeError(
      `panel ask must be { bridge: "postMessage" } or left out, not ${JSON.stringify(value)}`,
    )
  return { bridge: 'postMessage' }
}

export type PanelHandler = ((req: IncomingMessage, res: ServerResponse) => Promise<boolean>) & {
  /** Per-instance secret the page sends as `x-deskset-token`. */
  readonly token: string
}

/** GET /api/state: the Plan and the Doctor Findings, each part with its own error so one failure hides nothing else. */
export interface PanelState {
  schemaVersion: 1
  app: 'deskset'
  version: string
  /** The page build this server renders; a page served with another reloads itself. */
  build: string
  readOnly: boolean
  generatedAt: string
  /** UI capabilities only. Personal file paths and the configuration itself stay on the server. */
  capabilities?: { apply: boolean; syncDesktops: boolean; appIcons: boolean; portalAi: boolean }
  /** The layout file, with HOME shown as `~`. */
  layoutPath: string
  layout: 'ok' | 'missing' | 'invalid' | 'unreadable'
  /** `invalid` only: what is wrong, field by field. */
  layoutErrors?: string[]
  /** `unreadable` only. */
  layoutError?: string
  /** `ok` layouts whose desk could be read (the same Plan as `deskset status --json`). */
  plan?: Plan
  /** Why the desk could not be read. */
  planError?: string
  doctor?: DoctorReport
  doctorError?: string
  /** True when `deskset doctor --fix` would change something, so the page offers "Fix settings". */
  fixable: boolean
}

/** POST /api/snapshot: the change before (`written: false`) or after it is written. */
export interface SnapshotResponse {
  path: string
  previous: 'ok' | 'missing' | 'invalid'
  changes: string[]
  /**
   * Hash of the layout this preview would write. The page sends it back on confirm, so a desk that changed since the
   * preview is caught also when there are no `changes` to compare (no layout file yet).
   */
  signature: string
  /** True when writing replaces an existing file, which the CLI holds behind `--yes` (exit 10). */
  needsConfirm: boolean
  written: boolean
  /** Per Display: name, Desktops and Placements in the new layout. */
  displays: { name: string; desktops: number; placements: number }[]
}

/** POST /api/doctor/fix: the same shape as `deskset doctor --fix --json`. */
export interface FixResponse {
  status: DoctorReport['status']
  findings: Finding[]
  fixes: { id: string; change: string; applied: boolean }[]
}

/** POST /api/apply: the same shape as `deskset apply --json`. */
export interface ApplyResponse {
  layoutPath: string
  result: ApplyResult
}

class HttpError extends Error {
  readonly status: number
  /** Machine-readable reason the page acts on, such as `bad-token`. */
  readonly code?: string
  readonly data?: unknown
  /** Extra response headers, such as `Allow` on a 405. */
  readonly headers?: Record<string, string>
  constructor(
    status: number,
    message: string,
    code?: string,
    data?: unknown,
    headers?: Record<string, string>,
  ) {
    super(message)
    this.status = status
    if (code) this.code = code
    if (data !== undefined) this.data = data
    if (headers) this.headers = headers
  }
}

function normalizeBase(p: string | undefined): string {
  if (!p || p === '/') return ''
  const withSlash = p.startsWith('/') ? p : `/${p}`
  return withSlash.replace(/\/+$/, '')
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

function send(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}): void {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extra,
  })
  res.end(data)
}

function readBody(req: IncomingMessage): Promise<unknown> {
  const declared = Number(req.headers['content-length'])
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES)
    return Promise.reject(new HttpError(413, `request body over ${MAX_BODY_BYTES} bytes`))
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let failed = false
    req.on('data', (c: Buffer) => {
      if (failed) return
      size += c.length
      if (size > MAX_BODY_BYTES) {
        failed = true
        reject(new HttpError(413, `request body over ${MAX_BODY_BYTES} bytes`))
        return
      }
      chunks.push(c)
    })
    req.on('error', (err) => {
      if (!failed) reject(err)
    })
    req.on('end', () => {
      if (failed) return
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) return resolve({})
      try {
        const parsed: unknown = JSON.parse(raw)
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
          return reject(new HttpError(400, 'request body must be a JSON object'))
        resolve(parsed)
      } catch {
        reject(new HttpError(400, 'request body is not valid JSON'))
      }
    })
  })
}

function optBool(body: Record<string, unknown>, key: string): boolean {
  const v = body[key]
  if (v === undefined || v === null) return false
  if (typeof v !== 'boolean') throw new HttpError(400, `"${key}" must be true or false`)
  return v
}

function optString(body: Record<string, unknown>, key: string): string | undefined {
  const v = body[key]
  if (v === undefined || v === null) return undefined
  if (typeof v !== 'string') throw new HttpError(400, `"${key}" must be a string`)
  return v
}

function optStrings(body: Record<string, unknown>, key: string): string[] | undefined {
  const v = body[key]
  if (v === undefined || v === null) return undefined
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string'))
    throw new HttpError(400, `"${key}" must be a list of strings`)
  return v as string[]
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err))

/** Shows HOME as `~` in text meant for the page, as the CLI does. */
function homeHider(home: string): (s: string) => string {
  return (s) => tildify(s, home)
}

function hideFindings(report: DoctorReport, hide: (s: string) => string): DoctorReport {
  return {
    status: report.status,
    findings: report.findings.map((f) => ({
      ...f,
      message: hide(f.message),
      ...(f.fix !== undefined ? { fix: hide(f.fix) } : {}),
    })),
  }
}

async function buildState(rt: Runtime, opts: { version: string; readOnly: boolean }): Promise<PanelState> {
  const hide = homeHider(rt.paths.home)
  const base = {
    schemaVersion: 1 as const,
    app: 'deskset' as const,
    version: opts.version,
    build: pageBuild(),
    readOnly: opts.readOnly,
    generatedAt: new Date().toISOString(),
    layoutPath: tildify(rt.paths.layoutFile, rt.paths.home),
  }
  // Prefer the deduplicated `inspect()` path (one layout read + one desk-read shared between Plan and Doctor).
  if (rt.inspect) {
    const got = await rt.inspect()
    let layout: Pick<PanelState, 'layout' | 'layoutErrors' | 'layoutError' | 'plan' | 'planError'>
    if (!got.layout) layout = { layout: 'unreadable', layoutError: hide(message(got.layoutError)) }
    else if (got.layout.status === 'missing') layout = { layout: 'missing' }
    else if (got.layout.status === 'invalid')
      layout = { layout: 'invalid', layoutErrors: got.layout.errors.map(hide) }
    else if (got.plan) layout = { layout: 'ok', plan: got.plan }
    else layout = { layout: 'ok', planError: hide(message(got.planError)) }

    const doc = got.doctor
      ? { doctor: hideFindings(got.doctor, hide), fixable: fixableFindings(got.doctor).length > 0 }
      : { doctorError: hide(message(got.doctorError)), fixable: false }
    return { ...base, ...layout, ...doc }
  }
  // Fallback for custom Runtime mocks without `inspect()`.
  const doctor = rt.doctor().then(
    (d) => ({ doctor: hideFindings(d, hide), fixable: fixableFindings(d).length > 0 }),
    (err: unknown) => ({ doctorError: hide(message(err)), fixable: false }),
  )
  let layout: Pick<PanelState, 'layout' | 'layoutErrors' | 'layoutError' | 'plan' | 'planError'>
  try {
    const read = await rt.readLayout()
    if (read.status === 'missing') layout = { layout: 'missing' }
    else if (read.status === 'invalid') layout = { layout: 'invalid', layoutErrors: read.errors.map(hide) }
    else
      try {
        layout = { layout: 'ok', plan: (await rt.status()).plan }
      } catch (err) {
        layout = { layout: 'ok', planError: hide(message(err)) }
      }
  } catch (err) {
    layout = { layout: 'unreadable', layoutError: hide(message(err)) }
  }
  return { ...base, ...layout, ...(await doctor) }
}

/** Hash of a layout as JSON: what a Snapshot preview showed, checked again before writing. */
function layoutSignature(layout: unknown): string {
  return createHash('sha256').update(JSON.stringify(layout)).digest('base64url').slice(0, 22)
}

/** Runs write requests one at a time; a few may wait, the rest are told to retry. */
function writeQueue() {
  let tail: Promise<unknown> = Promise.resolve()
  let inFlight = 0
  return <T>(fn: () => Promise<T>): Promise<T> => {
    if (inFlight > MAX_QUEUED_WRITES)
      return Promise.reject(
        new HttpError(
          503,
          'deskset is still busy with earlier changes; wait until they finish, then try again',
          'busy',
        ),
      )
    inFlight++
    const run = tail.then(fn)
    tail = run.catch(() => undefined)
    return run.finally(() => {
      inFlight--
    })
  }
}

export function createPanelHandler(opts: PanelHandlerOptions): PanelHandler {
  const basePath = normalizeBase(opts.basePath)
  const allowed = new Set(opts.allowedHosts.map((h) => h.toLowerCase()))
  const readOnly = Boolean(opts.readOnly)
  const version = opts.version ?? PANEL_VERSION
  const theme = resolveTheme(opts.theme)
  const lang = resolveLang(opts.lang)
  const ask = resolveAsk(opts.ask)
  const token = randomBytes(32).toString('base64url')
  const serial = writeQueue()
  const runtime = opts.runtime
  // Every HOME a Runtime reported, plus this process's, so no error message shows one (longest first, so a HOME
  // inside another is not cut short).
  const homes = new Set([homedir()])
  const hideHomes = (s: string) =>
    [...homes].sort((a, b) => b.length - a.length).reduce((out, home) => tildify(out, home), s)
  const getRuntime = async () => {
    const rt = typeof runtime === 'function' ? await runtime() : runtime
    homes.add(rt.paths.home)
    const plugins = await rt.plugins?.()
    if (plugins && !plugins.enabled('panel'))
      throw new HttpError(
        403,
        'Panel disabled. Run `deskset plugins enable panel` and reload the page.',
        'plugin-disabled',
      )
    return { rt, plugins }
  }

  // The two steps every layout change takes: a preview, then a confirm that writes only the change it previewed.
  async function layoutChange(
    body: Record<string, unknown>,
    planFor: (rt: Runtime) => Promise<SnapshotPlan>,
  ): Promise<SnapshotResponse> {
    const confirm = optBool(body, 'confirm')
    const expected = optStrings(body, 'changes')
    const expectedSignature = optString(body, 'signature')
    const { rt } = await getRuntime()
    const p = await planFor(rt)
    const signature = layoutSignature(p.layout)
    const view = (written: boolean): SnapshotResponse => ({
      path: tildify(p.path, rt.paths.home),
      previous: p.previous,
      changes: p.changes,
      signature,
      needsConfirm: p.needsConfirm,
      written,
      displays: p.layout.displays.map((d) => ({
        name: d.name,
        desktops: d.desktops.length,
        placements: d.desktops.reduce((n, desk) => n + desk.placements.length, 0),
      })),
    })
    if (!confirm) return view(false)
    // The viewer confirmed one preview; if the desk moved on since, show the new one instead of writing it. The
    // changes cover an existing file; the signature also covers a first write, where there are no changes to list.
    if (
      (expected && JSON.stringify(expected) !== JSON.stringify(p.changes)) ||
      (expectedSignature !== undefined && expectedSignature !== signature)
    )
      throw new HttpError(
        409,
        'the desk changed since the preview; check the new changes, then write again',
        'changed',
        view(false),
      )
    const write = p.previous === 'missing' || p.needsConfirm
    if (write) await rt.writeSnapshot(p)
    return view(write)
  }

  // Every POST route maps to a CLI command. A read-only Panel refuses all of them, previews included.
  const routes: Record<string, (body: Record<string, unknown>) => Promise<unknown>> = {
    // `deskset apply`
    '/api/apply': async (): Promise<ApplyResponse> => {
      const { rt } = await getRuntime()
      const run = await rt.apply()
      return { layoutPath: tildify(run.layoutPath, rt.paths.home), result: run.result }
    },
    // `deskset snapshot [--display <uuid>]` (preview) and the same with `--yes` (confirm). Unlike the CLI, a preview
    // never writes, also when there is no file yet; the page shows what it would write and waits for a click.
    '/api/snapshot': async (body): Promise<SnapshotResponse> => {
      const display = optString(body, 'display')
      return layoutChange(body, (rt) => rt.planSnapshot(display === undefined ? {} : { display }))
    },
    // `deskset forget --display <uuid>` (preview) and the same with `--yes` (confirm).
    '/api/forget': async (body): Promise<SnapshotResponse> => {
      const display = optString(body, 'display')
      if (display === undefined) throw new HttpError(400, '"display" is required')
      return layoutChange(body, (rt) => rt.planForget(display))
    },
    // `deskset doctor --fix` (preview) and `deskset doctor --fix --yes` (confirm). On confirm the page sends the
    // commands its preview showed (`expected`); if the fix plan changed since, it gets the new preview (409 `changed`).
    '/api/doctor/fix': async (body): Promise<FixResponse> => {
      const confirm = optBool(body, 'confirm')
      const expected = optStrings(body, 'expected')
      const { rt } = await getRuntime()
      let report = await rt.doctor()
      const fixes = fixableFindings(report)
      const { ids, change } = settingsFixes(fixes)
      const view = (applied: boolean): FixResponse => {
        const hidden = hideFindings(report, homeHider(rt.paths.home))
        return {
          status: hidden.status,
          findings: hidden.findings,
          fixes: fixes.map((f) => ({ id: f.id, change, applied })),
        }
      }
      if (confirm && expected && JSON.stringify(expected) !== JSON.stringify(fixes.length ? [change] : []))
        throw new HttpError(
          409,
          'the settings changed since the preview; check the new change, then apply again',
          'changed',
          view(false),
        )
      const applied = confirm && fixes.length > 0
      if (applied) {
        await rt.fixSettings(ids)
        report = await rt.doctor()
      }
      return view(applied)
    },
  }

  const icon = (sub: string) => /^\/api\/icon\/(.+)\.png$/.exec(sub)
  /** The methods a path answers to: GET and HEAD for the page and the reads, POST for the writes, none elsewhere. */
  const allowedMethods = (sub: string): string[] => {
    if (
      ['/', '/index.html', '/icon.svg', '/favicon.svg', '/api/health', '/api/session', '/api/state'].includes(
        sub,
      ) ||
      icon(sub)
    )
      return ['GET', 'HEAD']
    return Object.hasOwn(routes, sub) ? ['POST'] : []
  }

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    let pathname: string
    try {
      pathname = new URL(req.url ?? '/', 'http://x').pathname
    } catch {
      return false
    }
    if (basePath && pathname !== basePath && !pathname.startsWith(`${basePath}/`)) return false
    const sub = pathname.slice(basePath.length) || '/'

    try {
      const host = (req.headers.host ?? '').toLowerCase()
      if (!allowed.has(host)) throw new HttpError(403, 'host not allowed')
      const method = req.method ?? 'GET'
      const methods = allowedMethods(sub)
      if (!methods.length) throw new HttpError(404, 'not found')
      if (!methods.includes(method))
        throw new HttpError(405, `use ${methods.join(' or ')}`, undefined, undefined, {
          allow: methods.join(', '),
        })
      // HEAD gets the headers a GET would carry and skips the work behind the body (rendering, reading the desk,
      // extracting an icon), so it only says that the route exists. Node sends no body for HEAD in any case.
      const head = method === 'HEAD'

      if (method !== 'POST') {
        if (sub === '/' || sub === '/index.html') {
          const nonce = randomBytes(16).toString('base64')
          res.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
            'content-security-policy': [
              "default-src 'none'",
              `script-src 'nonce-${nonce}'`,
              `style-src 'nonce-${nonce}'`,
              "connect-src 'self'",
              "img-src 'self' data:",
              "base-uri 'none'",
              "form-action 'none'",
              "frame-ancestors 'self'",
            ].join('; '),
          })
          res.end(
            head ? undefined : renderPage({ basePath, token, nonce, version, readOnly, theme, lang, ask }),
          )
          return true
        }
        // The mark for a Portal's menu, and its small cut for the browser tab (src/panel/brand-mark.ts).
        if (sub === '/icon.svg' || sub === '/favicon.svg') {
          res.writeHead(200, {
            'content-type': 'image/svg+xml; charset=utf-8',
            'cache-control': 'no-cache',
            'x-content-type-options': 'nosniff',
          })
          res.end(head ? undefined : sub === '/icon.svg' ? ICON_SVG : FAVICON_SVG)
          return true
        }
        if (sub === '/api/health') {
          send(res, 200, { app: 'deskset', version })
          return true
        }
        // The page fetches a fresh token here after the server restarted (a new process, a new token).
        // It reveals nothing a same-origin read of the page does not; a cross-site page cannot read it.
        if (sub === '/api/session') {
          if (req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'origin not allowed')
          send(res, 200, { token })
          return true
        }
        if (sub === '/api/state') {
          if (head) {
            send(res, 200, {})
            return true
          }
          const { rt, plugins } = await getRuntime()
          const state = await buildState(rt, { version, readOnly })
          if (plugins)
            state.capabilities = {
              apply: !readOnly && plugins.enabled('automation'),
              syncDesktops: plugins.enabled('desktop-sync'),
              appIcons: plugins.enabled('app-icons'),
              portalAi: !!ask && plugins.enabled('portal-ai'),
            }
          send(res, 200, state)
          return true
        }
        // App icons for the Desk view: /api/icon/<bundle id>.png.
        const bundleId = icon(sub)?.[1] ?? ''
        if (!BUNDLE_ID.test(bundleId)) throw new HttpError(400, 'not a bundle id')
        const headers = {
          'cache-control': 'private, no-cache',
          'x-content-type-options': 'nosniff',
        }
        if (head) {
          res.writeHead(200, { ...headers, 'content-type': 'image/png' })
          res.end()
          return true
        }
        const png = await (await getRuntime()).rt.appIcon(bundleId)
        if (!png) throw new HttpError(404, 'no app with that bundle id')
        // The browser asks again each time and gets 304 while the icon is the same, so an updated app shows its
        // new icon at once.
        const etag = `"${createHash('sha256').update(png).digest('base64url').slice(0, 22)}"`
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, { ...headers, etag })
          res.end()
          return true
        }
        res.writeHead(200, {
          ...headers,
          etag,
          'content-type': 'image/png',
          'content-length': String(png.byteLength),
        })
        res.end(png)
        return true
      }

      const route = routes[sub]!
      const origin = req.headers.origin
      if (!origin || origin.toLowerCase() !== `http://${host}`) throw new HttpError(403, 'origin not allowed')
      const given = req.headers[TOKEN_HEADER]
      if (typeof given !== 'string' || !sameSecret(given, token))
        throw new HttpError(403, `missing or wrong ${TOKEN_HEADER}; reload the page`, 'bad-token')
      if (readOnly)
        throw new HttpError(
          403,
          'this panel is read-only; use the deskset command line to make changes',
          'read-only',
        )
      const body = (await readBody(req)) as Record<string, unknown>
      send(res, 200, await serial(() => route(body)))
      return true
    } catch (err) {
      if (res.headersSent) {
        res.end()
        return true
      }
      // Error messages can name files under HOME (`no layout at /Users/…`); the page shows `~` instead.
      if (err instanceof HttpError) {
        const body: Record<string, unknown> = { error: hideHomes(err.message) }
        if (err.code) body.code = err.code
        if (err.data !== undefined) body.data = err.data
        send(res, err.status, body, {
          ...err.headers,
          ...(err.status === 413 ? { connection: 'close' } : {}),
        })
        if (err.status === 413) req.resume()
      } else if (err instanceof UserError) {
        const error = hideHomes(err.message)
        send(res, 400, err.code ? { error, code: err.code } : { error })
      } else {
        send(res, 500, { error: hideHomes(message(err)) || 'internal error' })
      }
      return true
    }
  }
  return Object.assign(handle, { token })
}

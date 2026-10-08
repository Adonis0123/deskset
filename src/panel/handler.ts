// HTTP handler for the local Panel, mountable under any basePath; standalone and embedded use the same rules.
// Copied from sideby src/panel/handler.ts (sideby ADR-0006: the Kit starts as a copy). The contract a Portal relies
// on is kept: the PanelHandlerOptions fields, the Promise<boolean> result (false outside basePath), the `token`
// property, the CSP with `frame-ancestors 'self'` and a nonce, and Host, Origin and token checks on every POST.
// The routes are deskset's; each one calls the same Runtime function as the matching CLI command.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type DoctorReport, fixableFindings } from '../core/doctor.ts'
import { UserError } from '../core/errors.ts'
import { tildify } from '../core/paths.ts'
import { DOCK_SETTINGS, fixCommand } from '../core/settings.ts'
import type { ApplyResult, Finding, Plan } from '../core/types.ts'
import { BUNDLE_ID } from '../macos/app-icon.ts'
import type { Runtime } from '../runtime.ts'
import { pageBuild, renderPage } from './page.ts'
import { type PanelTheme, resolveTheme } from './theme.ts'

export const MAX_BODY_BYTES = 64 * 1024
/** Write requests allowed to wait behind the running one; more get 409. */
export const MAX_QUEUED_WRITES = 4
/** Header the page sends its per-instance token in. */
export const TOKEN_HEADER = 'x-deskset-token'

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
  /** Accepted `Host` header values, for example `127.0.0.1:43121`. */
  allowedHosts: string[]
  /** Hides the write buttons and rejects every POST (Apply, Snapshot, Fix settings and their previews) with 403. */
  readOnly?: boolean
  version?: string
  /**
   * Design tokens that make the page match the embedding page (the same PanelTheme as sideby's). Checked when the
   * handler is created: an unknown token or a value that could leave its CSS declaration throws a TypeError.
   */
  theme?: PanelTheme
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
  constructor(status: number, message: string, code?: string, data?: unknown) {
    super(message)
    this.status = status
    if (code) this.code = code
    if (data !== undefined) this.data = data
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
  return (s) => (home && home !== '/' ? s.split(`${home}/`).join('~/') : s)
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
  // Doctor reads the desk too, so it runs beside the Plan; either may fail without hiding the other.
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

/** Runs write requests one at a time; a few may wait, the rest are told to retry. */
function writeQueue() {
  let tail: Promise<unknown> = Promise.resolve()
  let inFlight = 0
  return <T>(fn: () => Promise<T>): Promise<T> => {
    if (inFlight > MAX_QUEUED_WRITES)
      return Promise.reject(new HttpError(409, 'another change is still running; try again in a moment'))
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
  const token = randomBytes(32).toString('base64url')
  const serial = writeQueue()
  const runtime = opts.runtime
  const getRuntime = async (): Promise<Runtime> => (typeof runtime === 'function' ? runtime() : runtime)

  // Every POST route maps to a CLI command. A read-only Panel refuses all of them, previews included.
  const routes: Record<string, (body: Record<string, unknown>) => Promise<unknown>> = {
    // `deskset apply`
    '/api/apply': async (): Promise<ApplyResponse> => {
      const rt = await getRuntime()
      const run = await rt.apply()
      return { layoutPath: tildify(run.layoutPath, rt.paths.home), result: run.result }
    },
    // `deskset snapshot` (preview) and `deskset snapshot --yes` (confirm). Unlike the CLI, a preview never writes,
    // also when there is no file yet; the page shows what it would write and waits for a click.
    '/api/snapshot': async (body): Promise<SnapshotResponse> => {
      const confirm = optBool(body, 'confirm')
      const expected = optStrings(body, 'changes')
      const rt = await getRuntime()
      const p = await rt.planSnapshot()
      const view = (written: boolean): SnapshotResponse => ({
        path: tildify(p.path, rt.paths.home),
        previous: p.previous,
        changes: p.changes,
        needsConfirm: p.needsConfirm,
        written,
        displays: p.layout.displays.map((d) => ({
          name: d.name,
          desktops: d.desktops.length,
          placements: d.desktops.reduce((n, desk) => n + desk.placements.length, 0),
        })),
      })
      if (!confirm) return view(false)
      // The viewer confirmed one list of changes; if the desk moved on since, show the new list instead of writing it.
      if (expected && JSON.stringify(expected) !== JSON.stringify(p.changes))
        throw new HttpError(
          409,
          'the desk changed since the preview; check the new changes, then write again',
          'changed',
          view(false),
        )
      const write = p.previous === 'missing' || p.needsConfirm
      if (write) await rt.writeSnapshot(p)
      return view(write)
    },
    // `deskset doctor --fix` (preview) and `deskset doctor --fix --yes` (confirm).
    '/api/doctor/fix': async (body): Promise<FixResponse> => {
      const confirm = optBool(body, 'confirm')
      const rt = await getRuntime()
      let report = await rt.doctor()
      const fixes = fixableFindings(report)
      const ids = fixes.map((f) => f.id)
      const change = fixCommand(DOCK_SETTINGS.filter((s) => ids.includes(`settings.${s.id}`)))
      const applied = confirm && fixes.length > 0
      if (applied) {
        await rt.fixSettings(ids)
        report = await rt.doctor()
      }
      const hidden = hideFindings(report, homeHider(rt.paths.home))
      return {
        status: hidden.status,
        findings: hidden.findings,
        fixes: fixes.map((f) => ({ id: f.id, change, applied })),
      }
    },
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

      if (method === 'GET' || method === 'HEAD') {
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
            method === 'HEAD' ? undefined : renderPage({ basePath, token, nonce, version, readOnly, theme }),
          )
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
          send(res, 200, await buildState(await getRuntime(), { version, readOnly }))
          return true
        }
        // App icons for the Desk view: /api/icon/<bundle id>.png.
        const icon = /^\/api\/icon\/(.+)\.png$/.exec(sub)
        if (icon) {
          const bundleId = icon[1] ?? ''
          if (!BUNDLE_ID.test(bundleId)) throw new HttpError(400, 'not a bundle id')
          const png = await (await getRuntime()).appIcon(bundleId)
          if (!png) throw new HttpError(404, 'no app with that bundle id')
          // The browser asks again each time and gets 304 while the icon is the same, so an updated app shows its
          // new icon at once.
          const etag = `"${createHash('sha256').update(png).digest('base64url').slice(0, 22)}"`
          const headers = {
            etag,
            'cache-control': 'private, no-cache',
            'x-content-type-options': 'nosniff',
          }
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, headers)
            res.end()
            return true
          }
          res.writeHead(200, {
            ...headers,
            'content-type': 'image/png',
            'content-length': String(png.byteLength),
          })
          res.end(method === 'HEAD' ? undefined : png)
          return true
        }
        if (Object.hasOwn(routes, sub)) throw new HttpError(405, 'use POST')
        throw new HttpError(404, 'not found')
      }

      if (method !== 'POST') throw new HttpError(405, 'method not allowed')
      const route = Object.hasOwn(routes, sub) ? routes[sub] : undefined
      if (!route) throw new HttpError(404, 'not found')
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
      if (err instanceof HttpError) {
        const body: Record<string, unknown> = { error: err.message }
        if (err.code) body.code = err.code
        if (err.data !== undefined) body.data = err.data
        send(res, err.status, body, err.status === 413 ? { connection: 'close' } : {})
        if (err.status === 413) req.resume()
      } else if (err instanceof UserError) {
        send(res, 400, err.code ? { error: err.message, code: err.code } : { error: err.message })
      } else {
        send(res, 500, { error: message(err) || 'internal error' })
      }
      return true
    }
  }
  return Object.assign(handle, { token })
}

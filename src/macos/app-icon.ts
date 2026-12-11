// App icons for the Panel, drawn by native/app-icon.swift (reused via `--daemon`, ADR-0006) and kept as PNG files
// in the cache directory. A cached icon is named after the app's modification time, so an app that was updated gets
// its icon drawn again.
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Env } from '../core/paths.ts'
import { cacheDir, nativeBinary } from './native.ts'
import { LineWorker } from './worker.ts'

export const ICON_SIZE = 128

/** Characters a bundle id may have; anything else is refused before it reaches a path or a command. */
export const BUNDLE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/

export interface IconSourceDeps {
  /** Runs native/app-icon.swift with these arguments; tests pass a fake. */
  run?: (args: string[]) => Promise<Buffer>
}

const workers = new Map<string, LineWorker>()

function workerFor(binary: string): LineWorker {
  let w = workers.get(binary)
  if (!w) {
    w = new LineWorker(binary, ['--daemon'])
    workers.set(binary, w)
  }
  return w
}

/** Closes any cached app-icon daemon workers (mainly for tests). */
export function closeAppIconWorkers(): void {
  for (const w of workers.values()) w.close()
  workers.clear()
}

/** When the app at `path` last changed: its Info.plist (rewritten by every update), else the bundle itself. */
async function stamp(path: string): Promise<number | undefined> {
  for (const p of [join(path, 'Contents', 'Info.plist'), path]) {
    try {
      return Math.floor((await stat(p)).mtimeMs)
    } catch {}
  }
  return undefined
}

/** The icon of the app with this bundle id, or undefined when no such app is installed. */
export function createIconSource(
  env: Env,
  deps: IconSourceDeps = {},
): (bundleId: string) => Promise<Uint8Array | undefined> {
  const customRun = deps.run
  const daemonReq = async (line: string): Promise<{ ok?: boolean; path?: string; png?: string }> => {
    const bin = await nativeBinary(env, 'app-icon')
    return JSON.parse(await workerFor(bin).request(line, 10_000)) as {
      ok?: boolean
      path?: string
      png?: string
    }
  }
  // Where each app is installed, asked once per process and again when the app is no longer there.
  const paths = new Map<string, string>()
  // Coalesce concurrent requests for the same bundle id so six parallel Panel img fetches render once.
  const inflight = new Map<string, Promise<Uint8Array | undefined>>()

  const locate = async (bundleId: string, fresh: boolean): Promise<string | undefined> => {
    const known = paths.get(bundleId)
    if (known && !fresh) return known
    paths.delete(bundleId)
    try {
      let path: string
      if (customRun) {
        path = (await customRun([bundleId, 'path'])).toString('utf8').trim()
      } else {
        const res = await daemonReq(`path ${bundleId}`)
        path = res.ok && typeof res.path === 'string' ? res.path : ''
      }
      if (!path) return undefined
      paths.set(bundleId, path)
      return path
    } catch {
      return undefined
    }
  }

  const draw = async (bundleId: string): Promise<Buffer | undefined> => {
    try {
      if (customRun) {
        const png = await customRun([bundleId, String(ICON_SIZE)])
        return png.length > 0 ? png : undefined
      }
      const res = await daemonReq(`icon ${bundleId} ${ICON_SIZE}`)
      if (!res.ok || typeof res.png !== 'string' || !res.png) return undefined
      if (typeof res.path === 'string' && res.path) paths.set(bundleId, res.path)
      return Buffer.from(res.png, 'base64')
    } catch {
      return undefined
    }
  }

  const fetchOne = async (bundleId: string): Promise<Uint8Array | undefined> => {
    let path = await locate(bundleId, false)
    let changed = path === undefined ? undefined : await stamp(path)
    if (path !== undefined && changed === undefined) {
      path = await locate(bundleId, true)
      changed = path === undefined ? undefined : await stamp(path)
    }
    if (changed === undefined) return undefined
    const dir = join(cacheDir(env), 'icons')
    const prefix = `${bundleId}-${ICON_SIZE}`
    const name = `${prefix}-${changed}.png`
    const file = join(dir, name)
    try {
      return await readFile(file)
    } catch {}
    const png = await draw(bundleId)
    if (!png || png.length === 0) return undefined
    // The icon is served even when it cannot be cached; the next request just draws it again. Each request writes
    // its own temp file, so two requests for one app never rename the same file.
    const tmp = `${file}.${process.pid}-${randomBytes(4).toString('hex')}.tmp`
    try {
      await mkdir(dir, { recursive: true })
      await writeFile(tmp, png)
      await rename(tmp, file)
      // Older icons of this app, including ones cached before icons carried a time.
      for (const old of await readdir(dir))
        if (
          old !== name &&
          (old === `${prefix}.png` || (old.startsWith(`${prefix}-`) && old.endsWith('.png')))
        )
          await rm(join(dir, old), { force: true })
    } catch {
      await rm(tmp, { force: true }).catch(() => undefined)
    }
    return png
  }

  return (bundleId) => {
    if (!BUNDLE_ID.test(bundleId)) return Promise.resolve(undefined)
    let pending = inflight.get(bundleId)
    if (!pending) {
      pending = fetchOne(bundleId).finally(() => inflight.delete(bundleId))
      inflight.set(bundleId, pending)
    }
    return pending
  }
}

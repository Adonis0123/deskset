// Moves an individual window directly to a managed Space using native/desk-move.m (ADR-0006).
// Returns `supported: false` cleanly when the host macOS does not expose the bridged SkyLight symbol, so callers
// fall back to switching Desktops / Dock Assign To without surfacing an error.
import type { Env } from '../core/paths.ts'
import { nativeBinary } from './native.ts'
import { LineWorker } from './worker.ts'

export type DirectMoveResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'timeout' | 'bad-args' | 'failed'; detail?: string }

export interface DeskMoveDeps {
  /** Runs one line command (`probe` or `move <wid> <sid>`) and returns one JSON line; tests pass a fake. */
  request?: (line: string) => Promise<string>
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

/** Closes any cached desk-move daemon workers (mainly for tests). */
export function closeDeskMoveWorkers(): void {
  for (const w of workers.values()) w.close()
  workers.clear()
}

export interface DeskMover {
  probe(): Promise<boolean>
  move(windowId: number, spaceId: number, timeoutMs?: number): Promise<DirectMoveResult>
}

export function createDeskMover(env: Env, deps: DeskMoveDeps = {}): DeskMover {
  let supported: boolean | undefined
  const send =
    deps.request ??
    (async (line: string) => {
      const bin = await nativeBinary(env, 'desk-move')
      return workerFor(bin).request(line, 5_000)
    })

  return {
    async probe(): Promise<boolean> {
      if (supported !== undefined) return supported
      try {
        const raw = await send('probe')
        const parsed = JSON.parse(raw) as { supported?: unknown }
        supported = parsed.supported === true
      } catch {
        supported = false
      }
      return supported
    },

    async move(windowId: number, spaceId: number, timeoutMs = 1000): Promise<DirectMoveResult> {
      if (supported === false) return { ok: false, reason: 'unsupported' }
      try {
        const raw = await send(`move ${Math.trunc(windowId)} ${Math.trunc(spaceId)} ${Math.trunc(timeoutMs)}`)
        const parsed = JSON.parse(raw) as { ok?: unknown; reason?: unknown }
        if (parsed.ok === true) {
          supported = true
          return { ok: true }
        }
        const reason =
          parsed.reason === 'unsupported' || parsed.reason === 'timeout' || parsed.reason === 'bad-args'
            ? parsed.reason
            : 'failed'
        if (reason === 'unsupported') supported = false
        return { ok: false, reason }
      } catch (err) {
        return { ok: false, reason: 'failed', detail: err instanceof Error ? err.message : String(err) }
      }
    },
  }
}

// Persistent line-oriented daemon client for native helpers (ADR-0006): keeps one `--daemon` process warm across
// repeated calls (~10 ms per desk read instead of ~65 ms with a new process) while never keeping Node alive after
// CLI work ends.
import { type ChildProcess, spawn } from 'node:child_process'

const MAX_LINE_BYTES = 16 * 1024 * 1024
const DEFAULT_IDLE_MS = 15_000

interface Pending {
  line: string
  timeoutMs: number
  resolve: (value: string) => void
  reject: (err: Error) => void
  timer?: ReturnType<typeof setTimeout>
}

interface Refable {
  ref?(): void
  unref?(): void
}

const liveWorkers = new Set<LineWorker>()
let exitHookInstalled = false

function ensureExitHook() {
  if (exitHookInstalled) return
  exitHookInstalled = true
  process.once('exit', () => {
    for (const w of liveWorkers) w.killSync()
  })
}

function setStreamRef(stream: unknown, ref: boolean) {
  const s = stream as Refable | null | undefined
  if (!s) return
  if (ref) s.ref?.()
  else s.unref?.()
}

export class LineWorker {
  private readonly binary: string
  private readonly args: readonly string[]
  private readonly idleMs: number
  private child: ChildProcess | undefined
  private buffer = ''
  private active: Pending | undefined
  private readonly queue: Pending[] = []
  private idleTimer: ReturnType<typeof setTimeout> | undefined

  constructor(binary: string, args: readonly string[] = ['--daemon'], idleMs = DEFAULT_IDLE_MS) {
    this.binary = binary
    this.args = args
    this.idleMs = idleMs
  }

  /** Sends one command line and resolves with the daemon's next stdout line. */
  request(line: string, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      this.queue.push({ line, timeoutMs, resolve, reject })
      this.pump()
    })
  }

  /** Closes stdin, tears down the child cleanly, and rejects any in-flight or queued requests. */
  close(): void {
    this.clearIdle()
    const child = this.child
    this.child = undefined
    this.buffer = ''
    liveWorkers.delete(this)
    const err = new Error(`${this.binary} worker closed`)
    const cur = this.active
    this.active = undefined
    if (cur) {
      if (cur.timer) clearTimeout(cur.timer)
      cur.reject(err)
    }
    while (this.queue.length > 0) {
      const queued = this.queue.shift()!
      if (queued.timer) clearTimeout(queued.timer)
      queued.reject(err)
    }
    if (!child) return
    try {
      child.stdin?.end('quit\n')
    } catch {}
    if (child.exitCode === null && !child.killed) child.kill('SIGTERM')
  }

  /** Synchronous kill used from the process `exit` hook so no orphan daemon survives. */
  killSync(): void {
    const child = this.child
    this.child = undefined
    if (child && child.exitCode === null && !child.killed) {
      try {
        child.kill('SIGTERM')
      } catch {}
    }
  }

  private clearIdle() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = undefined
    }
  }

  private setRef(ref: boolean) {
    const child = this.child
    if (!child) return
    if (ref) child.ref()
    else child.unref()
    setStreamRef(child.stdin, ref)
    setStreamRef(child.stdout, ref)
    setStreamRef(child.stderr, ref)
  }

  private scheduleIdle() {
    this.clearIdle()
    this.setRef(false)
    this.idleTimer = setTimeout(() => this.close(), this.idleMs)
    this.idleTimer.unref()
  }

  private ensureChild(): ChildProcess {
    if (this.child && this.child.exitCode === null && !this.child.killed) return this.child
    ensureExitHook()
    this.buffer = ''
    const child = spawn(this.binary, [...this.args], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.child = child
    liveWorkers.add(this)
    // Prevent EPIPE on stdin (when a daemon exits before `exit` fires) from becoming an uncaught exception.
    child.stdin?.on('error', (err) => {
      if (this.child === child) this.failActive(child, err)
    })
    let stderr = ''
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => {
      if (stderr.length < 4096) stderr += chunk
    })
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      if (this.child !== child) return
      this.buffer += chunk
      if (this.buffer.length > MAX_LINE_BYTES) {
        this.failActive(child, new Error(`${this.binary} output exceeded ${MAX_LINE_BYTES} bytes`))
        return
      }
      for (;;) {
        const nl = this.buffer.indexOf('\n')
        if (nl < 0) break
        const line = this.buffer.slice(0, nl).replace(/\r$/, '')
        this.buffer = this.buffer.slice(nl + 1)
        const cur = this.active
        if (!cur) continue
        this.active = undefined
        if (cur.timer) clearTimeout(cur.timer)
        cur.resolve(line)
        this.pump()
      }
    })
    child.on('error', (err) => {
      if (this.child !== child) return
      this.failActive(child, err)
    })
    child.on('exit', (code, signal) => {
      if (this.child !== child) return
      const detail = stderr.trim() || `exited (${signal ?? code ?? 'unknown'})`
      this.failActive(child, new Error(`${this.binary} ${detail}`))
    })
    return child
  }

  private failActive(child: ChildProcess, err: Error) {
    if (this.child === child) {
      this.clearIdle()
      this.child = undefined
      this.buffer = ''
      liveWorkers.delete(this)
      if (child.exitCode === null && !child.killed) {
        try {
          child.kill('SIGTERM')
        } catch {}
      }
    }
    const cur = this.active
    this.active = undefined
    if (cur) {
      if (cur.timer) clearTimeout(cur.timer)
      cur.reject(err)
    }
    if (this.queue.length > 0) this.pump()
  }

  private pump() {
    if (this.active) return
    const next = this.queue.shift()
    if (!next) {
      if (this.child) this.scheduleIdle()
      return
    }
    this.clearIdle()
    let child: ChildProcess
    try {
      child = this.ensureChild()
    } catch (err) {
      next.reject(err instanceof Error ? err : new Error(String(err)))
      this.pump()
      return
    }
    this.active = next
    this.setRef(true)
    next.timer = setTimeout(() => {
      this.failActive(child, new Error(`${this.binary} did not finish within ${next.timeoutMs / 1000} s`))
    }, next.timeoutMs)
    child.stdin?.write(`${next.line}\n`, (err) => {
      if (err && this.active === next) this.failActive(child, err)
    })
  }
}

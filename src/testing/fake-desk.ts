// A fake desk for tests: Displays with Desktops, a current Desktop per Display, Ctrl+←/→ stepping and windows that
// appear some reads after `open`. Never touches the real desk.
import type {
  Clock,
  CommandResult,
  CommandRunner,
  DeskDriver,
  DeskState,
  DeskWindow,
  DisplayFrame,
  HammerspoonProbe,
  InstallProbe,
  InstallState,
  Placement,
} from '../core/types.ts'

export interface FakeDisplay {
  uuid: string
  name?: string
  builtIn?: boolean
  frame?: DisplayFrame
  /** Space ids and windows of each Desktop, in Mission Control order. */
  desktops: { spaceId: number; windows: DeskWindow[] }[]
  /** Space ids of full-screen apps, to the right of the Desktops; `readState` does not list them. */
  fullScreen?: number[]
  /** 0-based index of the current Space: the Desktops first, then `fullScreen`. */
  current?: number
}

/**
 * What happens after `open`: a number is how many `readState` calls later a window appears on the focused Display's
 * current Desktop; `never` opens nothing; `fail` makes `open` throw.
 */
export type OpenBehavior = number | 'never' | 'fail'

export interface FakeDeskOptions {
  /** One behaviour for every `open`, or a function that picks one per Placement. */
  onOpen?: OpenBehavior | ((p: Placement) => OpenBehavior)
  /** Uuids whose Ctrl+←/→ does nothing. */
  stuck?: string[]
}

export function win(id: number, app: string, extra: Partial<DeskWindow> = {}): DeskWindow {
  const appName = app.split('.').pop() ?? app
  return { id, app, appName, title: `${appName} ${id}`, ...extra }
}

export class FakeDesk implements DeskDriver {
  readonly calls: string[] = []
  readonly displays: (Required<Omit<FakeDisplay, 'frame'>> & Pick<FakeDisplay, 'frame'>)[]
  readonly notifications: { title: string; body: string }[] = []
  reads = 0
  private focused: string | undefined
  private nextId = 9000
  private pending: { at: number; display: string; desk: number; window: DeskWindow }[] = []
  private readonly opts: FakeDeskOptions

  constructor(displays: FakeDisplay[], opts: FakeDeskOptions = {}) {
    this.opts = opts
    this.displays = displays.map((d) => ({
      name: d.uuid,
      builtIn: false,
      current: 0,
      fullScreen: [],
      ...d,
      desktops: d.desktops.map((desk) => ({ ...desk, windows: [...desk.windows] })),
    }))
    this.focused = this.displays[0]?.uuid
  }

  private display(uuid: string) {
    const d = this.displays.find((x) => x.uuid === uuid)
    if (!d) throw new Error(`fake: no Display ${uuid}`)
    return d
  }

  /** 1-based number of the Display's current Desktop (past the Desktops: a full-screen Space). */
  currentDesktop(uuid: string): number {
    return this.display(uuid).current + 1
  }

  async readState(): Promise<DeskState> {
    this.reads++
    for (const p of this.pending.filter((x) => x.at <= this.reads)) {
      // A window opened over a full-screen Space is not modelled; it is dropped.
      this.display(p.display).desktops[p.desk]?.windows.push(p.window)
    }
    this.pending = this.pending.filter((x) => x.at > this.reads)
    return structuredClone({
      displays: this.displays.map((d) => ({
        uuid: d.uuid,
        name: d.name,
        builtIn: d.builtIn,
        ...(d.frame ? { frame: d.frame } : {}),
        currentSpaceId: d.desktops[d.current]?.spaceId ?? d.fullScreen[d.current - d.desktops.length]!,
        desktops: d.desktops,
      })),
    })
  }

  async focusDisplay(uuid: string): Promise<void> {
    this.calls.push(`focus ${uuid}`)
    this.display(uuid)
    this.focused = uuid
  }

  async step(uuid: string, direction: 'left' | 'right'): Promise<void> {
    this.calls.push(`step ${uuid} ${direction}`)
    if (this.opts.stuck?.includes(uuid)) return
    const d = this.display(uuid)
    const last = d.desktops.length + d.fullScreen.length - 1
    d.current = Math.min(last, Math.max(0, d.current + (direction === 'left' ? -1 : 1)))
  }

  async open(placement: Placement): Promise<void> {
    this.calls.push(`open ${placement.app}${placement.url ? ` ${placement.url}` : ''}`)
    const rule = this.opts.onOpen ?? 1
    const how = typeof rule === 'function' ? rule(placement) : rule
    if (how === 'fail') throw new Error('the app would not start')
    if (how === 'never') return
    const d = this.display(this.focused!)
    this.pending.push({
      at: this.reads + how,
      display: d.uuid,
      desk: d.current,
      window: win(this.nextId++, placement.app, placement.url ? { url: placement.url } : {}),
    })
  }

  async maximize(windowId: number): Promise<void> {
    this.calls.push(`maximize ${windowId}`)
  }

  async notify(title: string, body: string): Promise<void> {
    this.notifications.push({ title, body })
  }
}

/** A clock whose `sleep` returns at once and moves time forward. */
export function fakeClock(): Clock & { slept: number } {
  const clock = {
    t: 0,
    slept: 0,
    now: () => clock.t,
    sleep: async (ms: number) => {
      clock.t += ms
      clock.slept += ms
    },
  }
  return clock
}

export function fakeHammerspoon(
  over: Partial<Record<keyof HammerspoonProbe, boolean>> = {},
): HammerspoonProbe {
  const v = { installed: true, running: true, ipc: true, accessibility: true, ...over }
  return {
    installed: () => v.installed,
    running: () => v.running,
    ipc: async () => v.ipc,
    accessibility: async () => v.accessibility,
  }
}

export function fakeInstall(
  initLua: InstallState = 'installed',
  launchAgent: InstallState = 'installed',
): InstallProbe {
  return { initLua: async () => initLua, launchAgent: async () => launchAgent }
}

/**
 * A `defaults`/`killall` runner backed by in-memory com.apple.dock values. `initial` is every key's starting
 * value (`undefined` = key absent); `values` holds what was written since.
 */
export function fakeDefaults(initial: boolean | undefined): CommandRunner & {
  calls: string[]
  values: Record<string, boolean | undefined>
  value(key: string): boolean | undefined
} {
  const runner = Object.assign(
    async (cmd: string, args: readonly string[]): Promise<CommandResult> => {
      runner.calls.push([cmd, ...args].join(' '))
      const key = args[2] ?? ''
      if (cmd === 'defaults' && args[0] === 'read') {
        const v = runner.value(key)
        return v === undefined
          ? { code: 1, stdout: '', stderr: 'does not exist' }
          : { code: 0, stdout: v ? '1\n' : '0\n', stderr: '' }
      }
      if (cmd === 'defaults' && args[0] === 'write') {
        runner.values[key] = args.at(-1) === 'true'
        return { code: 0, stdout: '', stderr: '' }
      }
      if (cmd === 'killall') return { code: 0, stdout: '', stderr: '' }
      return { code: 127, stdout: '', stderr: `fake: unknown command ${cmd}` }
    },
    {
      calls: [] as string[],
      values: {} as Record<string, boolean | undefined>,
      value(key: string): boolean | undefined {
        return key in runner.values ? runner.values[key] : initial
      },
    },
  )
  return runner
}

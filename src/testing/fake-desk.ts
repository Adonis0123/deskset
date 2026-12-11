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
  /** Apps whose `moveWindow` throws, as for an app with its own Dock assignment. */
  moveFails?: string[]
  /** Whether fitting a window `moveWindow` brought from another Display fails, so the move resolves with a note. */
  fitFails?: boolean
  /** Uuids whose `addDesktop` and `removeDesktop` throw. */
  desktopsFail?: string[]
  /** Uuid of the Display whose current Desktop gets every new window, as a browser does; default the focused one. */
  openOn?: string
  /** Opt-in ADR-0006 direct move capability: true succeeds, 'unsupported' probes false, 'fail' throws on move. */
  directMove?: boolean | 'unsupported' | 'fail' | 'throw-unsupported'
  /** Opt-in ADR-0006 batched Mission Control addDesktops/removeDesktops support. */
  batchDesktops?: boolean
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
    if (opts.directMove !== undefined) {
      this.canMoveDirectly = async () => opts.directMove !== 'unsupported'
      this.fitWindow = async (windowId: number, uuid: string) => {
        this.calls.push(`fit ${windowId} ${uuid}`)
        if (this.opts.fitFails) throw new Error('no-window')
      }
      this.moveWindowToSpace = async (windowId: number, spaceId: number, uuid: string) => {
        this.calls.push(`direct-move ${windowId} ${spaceId}`)
        if (opts.directMove === 'throw-unsupported') {
          throw Object.assign(new Error('direct move failed (unsupported)'), { code: 'unsupported' })
        }
        if (opts.directMove === 'fail') throw new Error('direct move failed (timeout)')
        const targetDisplay = this.display(uuid)
        const targetDesk = targetDisplay.desktops.find((d) => d.spaceId === spaceId)
        if (!targetDesk) throw new Error(`fake: no space ${spaceId} on ${uuid}`)
        for (const d of this.displays)
          for (const desk of d.desktops) {
            const i = desk.windows.findIndex((w) => w.id === windowId)
            if (i < 0) continue
            const [w] = desk.windows.splice(i, 1)
            targetDesk.windows.push(w!)
            return
          }
        throw new Error(`fake: no window ${windowId}`)
      }
    }
    if (opts.batchDesktops) {
      this.addDesktops = async (uuid: string, count: number) => {
        this.calls.push(`add desktops ${uuid} ${count}`)
        if (this.opts.desktopsFail?.includes(uuid)) throw new Error('Mission Control did not answer')
        const d = this.display(uuid)
        for (let i = 0; i < count; i++) {
          const top = Math.max(0, ...this.displays.flatMap((x) => x.desktops.map((desk) => desk.spaceId)))
          d.desktops.push({ spaceId: top + 1, windows: [] })
        }
        return count
      }
      this.removeDesktops = async (uuid: string, spaceIds: readonly number[]) => {
        this.calls.push(`remove desktops ${uuid} ${spaceIds.join(',')}`)
        if (this.opts.desktopsFail?.includes(uuid)) throw new Error('Mission Control did not answer')
        const d = this.display(uuid)
        let removed = 0
        for (const spaceId of spaceIds) {
          const i = d.desktops.findIndex((desk) => desk.spaceId === spaceId)
          if (i < 0) continue
          if (i < d.current) d.current--
          d.desktops.splice(i, 1)
          removed++
        }
        return removed
      }
    }
  }

  canMoveDirectly?: () => Promise<boolean>
  fitWindow?: (windowId: number, uuid: string) => Promise<void>
  moveWindowToSpace?: (windowId: number, spaceId: number, uuid: string) => Promise<void>
  addDesktops?: (uuid: string, count: number) => Promise<number>
  removeDesktops?: (uuid: string, spaceIds: readonly number[]) => Promise<number>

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
    const d = this.display(this.opts.openOn ?? this.focused!)
    this.pending.push({
      at: this.reads + how,
      display: d.uuid,
      desk: d.current,
      window: win(this.nextId++, placement.app, placement.url ? { url: placement.url } : {}),
    })
  }

  /** Like the Dock: takes the window from wherever it is to the Display's current Desktop. */
  async moveWindow(windowId: number, app: string, uuid: string): Promise<string | undefined> {
    this.calls.push(`move ${windowId} ${uuid}`)
    if (this.opts.moveFails?.includes(app)) throw new Error('the app has a Dock assignment of its own')
    const to = this.display(uuid)
    for (const d of this.displays)
      for (const desk of d.desktops) {
        const i = desk.windows.findIndex((w) => w.id === windowId)
        if (i < 0) continue
        const [w] = desk.windows.splice(i, 1)
        to.desktops[to.current]?.windows.push(w!)
        return d.uuid !== uuid && this.opts.fitFails
          ? 'moved, but could not fit it to this Display'
          : undefined
      }
    throw new Error(`fake: no window ${windowId}`)
  }

  async bringToDisplay(windowId: number, uuid: string): Promise<void> {
    this.calls.push(`bring ${windowId} ${uuid}`)
    const to = this.display(uuid)
    for (const d of this.displays) {
      const desk = d.desktops[d.current]
      const i = desk?.windows.findIndex((w) => w.id === windowId) ?? -1
      if (i < 0) continue
      const [w] = desk!.windows.splice(i, 1)
      to.desktops[to.current]?.windows.push(w!)
      return
    }
    throw new Error(`fake: window ${windowId} is not on a current Desktop`)
  }

  async addDesktop(uuid: string): Promise<void> {
    this.calls.push(`add desktop ${uuid}`)
    if (this.opts.desktopsFail?.includes(uuid)) throw new Error('Mission Control did not answer')
    const d = this.display(uuid)
    const top = Math.max(0, ...this.displays.flatMap((x) => x.desktops.map((desk) => desk.spaceId)))
    d.desktops.push({ spaceId: top + 1, windows: [] })
  }

  async removeDesktop(uuid: string, spaceId: number): Promise<void> {
    this.calls.push(`remove desktop ${uuid} ${spaceId}`)
    if (this.opts.desktopsFail?.includes(uuid)) throw new Error('Mission Control did not answer')
    const d = this.display(uuid)
    const i = d.desktops.findIndex((desk) => desk.spaceId === spaceId)
    if (i < 0) throw new Error(`fake: no Desktop ${spaceId}`)
    if (i < d.current) d.current--
    d.desktops.splice(i, 1)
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

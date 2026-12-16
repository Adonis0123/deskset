// The one service layer the CLI and the Panel share. Tests pass fakes through RuntimeDeps.
import type { ApplyTimings } from './core/apply.ts'
import type { AtLoginTimings } from './core/at-login.ts'
import { type DoctorReport, runDoctor } from './core/doctor.ts'
import { execCommand } from './core/exec.ts'
import { type LayoutRead, readLayout, requireLayout, writeLayout } from './core/layout.ts'
import { type Env, type Paths, resolvePaths } from './core/paths.ts'
import { plan } from './core/plan.ts'
import { DOCK_SETTINGS } from './core/settings.ts'
import { diff, findDisplay, forgetDisplay, mergeSnapshot, type SnapshotScope } from './core/snapshot.ts'
import type {
  ApplyResult,
  Clock,
  CommandRunner,
  DeskDriver,
  DeskState,
  HammerspoonProbe,
  InstallProbe,
  InstallResult,
  Layout,
  Plan,
} from './core/types.ts'
import { withApplyLock } from './macos/apply-lock.ts'
import { checkLayoutTarget, readPlugins } from './plugins/config.ts'
import type { Plugins } from './plugins/registry.ts'

export interface RuntimeDeps {
  env?: Env
  driver?: DeskDriver
  hammerspoon?: HammerspoonProbe
  install?: InstallProbe
  /** Runs `defaults` and `killall`. */
  run?: CommandRunner
  clock?: Clock
  timings?: Partial<ApplyTimings>
  atLogin?: AtLoginTimings
  /** PNG icon of an installed app by bundle id, for the Panel. */
  icons?: (bundleId: string) => Promise<Uint8Array | undefined>
}

export interface StatusResult {
  layoutPath: string
  plan: Plan
}

export interface ApplyRun {
  layoutPath: string
  result: ApplyResult
  /** `--at-login` only: Layout Displays that had not appeared when Apply started. */
  missingDisplays?: string[]
}

export interface SnapshotPlan {
  path: string
  /** What was on disk before. */
  previous: LayoutRead['status']
  layout: Layout
  /** Empty when the file already matches. */
  changes: string[]
  /** True when writing replaces an existing file and so waits for `--yes`. */
  needsConfirm: boolean
}

export interface RuntimeInspect {
  layout?: LayoutRead
  layoutError?: unknown
  plan?: Plan
  planError?: unknown
  doctor?: DoctorReport
  doctorError?: unknown
}

export interface Runtime {
  paths: Paths
  /** Local policy for hosts mounting the Panel. Never serialized to a client. */
  plugins?(): Promise<Pick<Plugins, 'enabled'>>
  readLayout(): Promise<LayoutRead>
  status(): Promise<StatusResult>
  /**
   * Reads layout and desk state once and computes both Plan and Doctor concurrently (ADR-0006, used by Panel
   * `GET /api/state`). Each part isolates its own error so one failure never hides the other.
   */
  inspect?(): Promise<RuntimeInspect>
  /** Throws `apply-running` while another Apply (any process) holds the lock in `paths.cacheDir`. */
  apply(opts?: { atLogin?: boolean; hotkey?: boolean }): Promise<ApplyRun>
  /**
   * `display` omitted: every connected Display; `true`: the New Displays only; a name or UUID: that connected Display.
   * Displays that are not connected keep their Layout entry in every case (ADR-0005).
   */
  planSnapshot(opts?: { display?: string | true }): Promise<SnapshotPlan>
  /** The Layout without one Display, found by name or UUID among the Layout's. Always waits for `--yes`. */
  planForget(display: string): Promise<SnapshotPlan>
  writeSnapshot(p: SnapshotPlan): Promise<void>
  doctor(): Promise<DoctorReport>
  /** Turns off the Mission Control settings Doctor marked fixable (by Finding id) and restarts the Dock once. */
  fixSettings(findingIds: readonly string[]): Promise<void>
  install(opts: { yes: boolean }): Promise<InstallResult>
  uninstall(): Promise<InstallResult>
  /** PNG icon of an installed app, or undefined when there is none. */
  appIcon(bundleId: string): Promise<Uint8Array | undefined>
}

export function createRuntime(deps: RuntimeDeps = {}): Runtime {
  const env = deps.env ?? process.env
  const paths = resolvePaths(env)
  const run = deps.run ?? execCommand
  const plugins = () => readPlugins(paths)
  const read = async () =>
    deps.driver ? deps.driver.readState() : (await import('./macos/desk-read.ts')).readDesk(env)
  const load = async () => {
    await checkLayoutTarget(paths)
    return readLayout(paths.layoutFile)
  }
  const probe = async (host: Plugins) =>
    deps.hammerspoon ?? (await host.load('automation')).createHammerspoonProbe(env)
  let icons = deps.icons
  const diagnose = async (layout: LayoutRead, readState: () => Promise<DeskState>) => {
    const host = await plugins()
    const checks = host.enabled('automation')
    const hotkey = host.enabled('hotkey')
    const atLogin = host.enabled('at-login')
    const settings = host.enabled('dock-settings') ? await host.load('dock-settings') : undefined
    return runDoctor({
      layout,
      readState,
      hotkey,
      atLogin,
      syncDesktops: host.enabled('desktop-sync'),
      hammerspoon: checks ? await probe(host) : undefined,
      install: checks
        ? (deps.install ?? (await host.load('automation')).createInstallProbe(env, { hotkey, atLogin }))
        : undefined,
      dockSetting: settings ? (setting) => settings.readDockSetting(run, setting) : undefined,
    })
  }

  return {
    paths,
    plugins: async () => ({ enabled: (await plugins()).enabled }),
    readLayout: load,

    async status() {
      const layout = requireLayout(await load())
      return { layoutPath: paths.layoutFile, plan: plan(layout, await read()) }
    },

    async inspect() {
      let layout: LayoutRead | undefined
      let layoutError: unknown
      try {
        layout = await load()
      } catch (err) {
        layoutError = err
      }
      // Share one `readState()` promise between Plan and Doctor when the layout is valid.
      let sharedDesk: Promise<DeskState> | undefined
      const readShared = () => {
        if (!sharedDesk) sharedDesk = read()
        return sharedDesk
      }
      const doctorPromise = layout
        ? diagnose(layout, readShared).then(
            (doctor) => ({ doctor }),
            (doctorError: unknown) => ({ doctorError }),
          )
        : Promise.resolve({ doctorError: layoutError })

      const planPromise =
        layout?.status === 'ok'
          ? readShared().then(
              (desk) => ({ plan: plan(layout.layout, desk) }),
              (planError: unknown) => ({ planError }),
            )
          : Promise.resolve({})

      const [planPart, doctorPart] = await Promise.all([planPromise, doctorPromise])
      return {
        ...(layout ? { layout } : { layoutError }),
        ...planPart,
        ...doctorPart,
      }
    },

    async apply(opts = {}) {
      const host = await plugins()
      host.require('automation')
      if (opts.atLogin) host.require('at-login')
      if (opts.hotkey) host.require('hotkey')
      const layout = requireLayout(await load())
      // The login wait is inside the lock, so the hotkey cannot start a second Apply meanwhile.
      return withApplyLock(paths.cacheDir, async () => {
        const { apply, realClock } = await import('./core/apply.ts')
        const clock = deps.clock ?? realClock
        const driver = deps.driver ?? (await host.load('automation')).createDriver(env, { plugins: host })
        let missingDisplays: string[] | undefined
        if (opts.atLogin) {
          const { waitForReady, AT_LOGIN_TIMINGS } = await host.load('at-login')
          const ready = await waitForReady(
            layout,
            await probe(host),
            () => driver.readState(),
            clock,
            deps.atLogin ?? AT_LOGIN_TIMINGS,
          )
          missingDisplays = ready.missingDisplays
        }
        const result = await apply(layout, driver, {
          clock,
          syncDesktops: host.enabled('desktop-sync'),
          fitWindows: host.enabled('window-fit'),
          directMoves: host.enabled('direct-move'),
          notify: host.enabled('notifications'),
          ...(deps.timings ? { timings: deps.timings } : {}),
        })
        return { layoutPath: paths.layoutFile, result, ...(missingDisplays ? { missingDisplays } : {}) }
      })
    },

    async planSnapshot(opts = {}) {
      const before = await load()
      const ignore = before.status === 'ok' ? before.layout.ignore : []
      const state = await read()
      const scope: SnapshotScope =
        opts.display === undefined
          ? { kind: 'all' }
          : opts.display === true
            ? { kind: 'new' }
            : { kind: 'display', uuid: findDisplay(state.displays, opts.display, 'is connected').uuid }
      const layout = mergeSnapshot(before.status === 'ok' ? before.layout : undefined, state, ignore, scope)
      const changes =
        before.status === 'ok'
          ? diff(before.layout, layout)
          : before.status === 'invalid'
            ? [
                `replace the invalid file (${before.errors.length} problem${before.errors.length === 1 ? '' : 's'})`,
              ]
            : []
      return {
        path: paths.layoutFile,
        previous: before.status,
        layout,
        changes,
        needsConfirm: before.status !== 'missing' && changes.length > 0,
      }
    },

    async planForget(display) {
      const before = requireLayout(await load())
      const spec = findDisplay(before.displays, display, 'is in the layout')
      const layout = forgetDisplay(before, spec.uuid)
      const changes = diff(before, layout)
      return { path: paths.layoutFile, previous: 'ok', layout, changes, needsConfirm: changes.length > 0 }
    },

    async writeSnapshot(p) {
      await checkLayoutTarget(paths, p.path)
      await writeLayout(p.path, p.layout)
    },

    doctor: async () => diagnose(await load(), read),

    async fixSettings(findingIds) {
      const { disableDockSettings } = await (await plugins()).load('dock-settings')
      await disableDockSettings(
        run,
        DOCK_SETTINGS.filter((s) => findingIds.includes(`settings.${s.id}`)),
      )
    },
    async install({ yes }) {
      const host = await plugins()
      host.require('automation')
      return (await host.load('automation')).install({
        yes,
        env,
        hotkey: host.enabled('hotkey'),
        atLogin: host.enabled('at-login'),
      })
    },
    uninstall: async () => (await import('./macos/install.ts')).uninstall({ env }),
    async appIcon(id) {
      const host = await plugins()
      if (!host.enabled('app-icons')) return undefined
      if (!icons) {
        const { createIconSource } = await host.load('app-icons')
        icons ??= createIconSource(env)
      }
      return icons(id)
    },
  }
}

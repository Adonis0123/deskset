// The one service layer the CLI and the Panel share. Tests pass fakes through RuntimeDeps.
import { type ApplyTimings, apply, realClock } from './core/apply.ts'
import { AT_LOGIN_TIMINGS, type AtLoginTimings, waitForReady } from './core/at-login.ts'
import { type DoctorReport, runDoctor } from './core/doctor.ts'
import { execCommand } from './core/exec.ts'
import { type LayoutRead, readLayout, requireLayout, writeLayout } from './core/layout.ts'
import { type Env, type Paths, resolvePaths } from './core/paths.ts'
import { plan } from './core/plan.ts'
import { DOCK_SETTINGS, disableDockSettings, readDockSetting } from './core/settings.ts'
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
import * as macos from './macos/index.ts'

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
  readLayout(): Promise<LayoutRead>
  status(): Promise<StatusResult>
  /**
   * Reads layout and desk state once and computes both Plan and Doctor concurrently (ADR-0006, used by Panel
   * `GET /api/state`). Each part isolates its own error so one failure never hides the other.
   */
  inspect?(): Promise<RuntimeInspect>
  /** Throws `apply-running` while another Apply (any process) holds the lock in `paths.cacheDir`. */
  apply(opts?: { atLogin?: boolean }): Promise<ApplyRun>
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
  const driver = deps.driver ?? macos.createDriver(env)
  const hammerspoon = deps.hammerspoon ?? macos.createHammerspoonProbe(env)
  const installProbe = deps.install ?? macos.createInstallProbe(env)
  const run = deps.run ?? execCommand
  const clock = deps.clock ?? realClock
  const icons = deps.icons ?? macos.createIconSource(env)
  const load = () => readLayout(paths.layoutFile)

  return {
    paths,
    readLayout: load,

    async status() {
      const layout = requireLayout(await load())
      return { layoutPath: paths.layoutFile, plan: plan(layout, await driver.readState()) }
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
        if (!sharedDesk) sharedDesk = driver.readState()
        return sharedDesk
      }
      const doctorPromise = layout
        ? runDoctor({
            layout,
            hammerspoon,
            install: installProbe,
            readState: readShared,
            dockSetting: (setting) => readDockSetting(run, setting),
          }).then(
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
      const layout = requireLayout(await load())
      // The login wait is inside the lock, so the hotkey cannot start a second Apply meanwhile.
      return withApplyLock(paths.cacheDir, async () => {
        let missingDisplays: string[] | undefined
        if (opts.atLogin)
          ({ missingDisplays } = await waitForReady(
            layout,
            hammerspoon,
            () => driver.readState(),
            clock,
            deps.atLogin ?? AT_LOGIN_TIMINGS,
          ))
        const result = await apply(layout, driver, {
          clock,
          ...(deps.timings ? { timings: deps.timings } : {}),
        })
        return { layoutPath: paths.layoutFile, result, ...(missingDisplays ? { missingDisplays } : {}) }
      })
    },

    async planSnapshot(opts = {}) {
      const before = await load()
      const ignore = before.status === 'ok' ? before.layout.ignore : []
      const state = await driver.readState()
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

    writeSnapshot: (p) => writeLayout(p.path, p.layout),

    doctor: async () =>
      runDoctor({
        layout: await load(),
        hammerspoon,
        install: installProbe,
        readState: () => driver.readState(),
        dockSetting: (setting) => readDockSetting(run, setting),
      }),

    fixSettings: (findingIds) =>
      disableDockSettings(
        run,
        DOCK_SETTINGS.filter((s) => findingIds.includes(`settings.${s.id}`)),
      ),
    install: ({ yes }) => macos.install({ yes, env }),
    uninstall: () => macos.uninstall({ env }),
    appIcon: icons,
  }
}

// Apply orchestration (spec §4, ADR-0001, ADR-0002, ADR-0003, ADR-0006):
// - Aligns Desktop counts (batched per Display when supported).
// - When the driver supports direct per-window Space moves (SkyLight bridged operation, ADR-0006), moves
//   `movable` Misplaced Windows directly and launches distinct missing apps in parallel without switching Desktops,
//   routing each new window straight to its target Space.
// - Falls back transparently to shortest-direction Ctrl+←/→ Desktop switching and Dock Assign To when direct moves
//   are unavailable or fail. Never closes apps and never resizes existing windows.
import { countStatuses, placementLabel, plan } from './plan.ts'
import type {
  ApplyResult,
  ApplyStatus,
  Clock,
  DeskDisplay,
  DeskDriver,
  DeskState,
  DesktopResult,
  DeskWindow,
  DisplayResult,
  Layout,
  Placement,
  PlacementResult,
} from './types.ts'

export interface ApplyTimings {
  /** How often to read the desk while waiting for a new window (ADR-0006: 50 ms). */
  pollMs: number
  /** How long to wait for one new window before `timeout` (spec: 15 s). */
  openTimeoutMs: number
}

export const DEFAULT_TIMINGS: ApplyTimings = { pollMs: 50, openTimeoutMs: 15_000 }

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}

export interface ApplyOptions {
  clock?: Clock
  timings?: Partial<ApplyTimings>
}

interface OpenJob {
  display: DisplayResult<ApplyStatus | 'open'>
  desk: DesktopResult<ApplyStatus | 'open'>
  pi: number
  placement: Placement
  targetSpaceId: number
  single: boolean
}

interface LocatedWindow {
  window: DeskWindow
  display: DeskDisplay
  spaceId: number
}

export async function apply(
  layout: Layout,
  driver: DeskDriver,
  opts: ApplyOptions = {},
): Promise<ApplyResult> {
  const clock = opts.clock ?? realClock
  const timings = { ...DEFAULT_TIMINGS, ...opts.timings }
  let state = await driver.readState()
  const start = new Map(state.displays.map((d) => [d.uuid, d.currentSpaceId]))
  const read = async (): Promise<DeskState> => {
    state = await driver.readState()
    return state
  }
  const fits = await fitDesktops(layout, driver, state, read)
  const planned = plan(layout, state)
  const touched = new Set<string>()
  // `open` Placements stay `open` here until they are opened or failed; `settle` makes sure none is left.
  const displays: DisplayResult<ApplyStatus | 'open'>[] = planned.displays.map((d) => ({
    ...d,
    ...fits.get(d.uuid),
    desktops: d.desktops.map((desk) => ({ ...desk, placements: [...desk.placements] })),
  }))

  let returned = true
  try {
    const hasWork = displays.some((d) => d.desktops.some((desk) => desk.placements.some(isWork)))
    if (hasWork) {
      let directAvailable = false
      if (typeof driver.moveWindowToSpace === 'function') {
        directAvailable = driver.canMoveDirectly ? await driver.canMoveDirectly().catch(() => false) : true
      }

      if (directAvailable) {
        await runDirect(layout, displays, driver, state, read, clock, timings)
      }

      // Any remaining work (when direct move is unsupported, or a window failed direct move and needs Dock fallback)
      // runs through the shortest-direction Desktop-switching path.
      await runBySwitching(layout, displays, driver, () => state, read, clock, timings, touched)
    }
  } finally {
    // Check every connected Display whose current Space drifted from start (including macOS auto-swoosh during direct
    // opens), and only touch Displays that are not already on their starting Space.
    returned = await returnToStart(driver, touched, start, () => state, read)
  }

  const result = settle(displays)
  const known = new Set(layout.displays.map((d) => d.uuid))
  const summary = summarize(
    result,
    state.displays.filter((d) => !known.has(d.uuid)).map((d) => d.name),
  )
  try {
    await driver.notify(summary.title, summary.body)
  } catch {
    // The summary is also printed; a failed notification is not worth failing Apply for.
  }
  return { displays: result, returnedToStart: returned, summary: summary.body }
}

/**
 * Fast path (ADR-0006): moves `movable` Misplaced Windows directly to their target `spaceId` without switching
 * Desktops, and launches missing `open` Placements in parallel across distinct apps (serializing same-app
 * Placements so URLs/paths never swap), routing each newly opened window straight to its target Space.
 * Misplaced Windows whose direct move fails stay `misplaced` (`movable: true`) so the Dock fallback handles them;
 * if direct move becomes `unsupported` mid-run, unopened Placements stay `open` for the switching fallback.
 */
async function runDirect(
  layout: Layout,
  displays: DisplayResult<ApplyStatus | 'open'>[],
  driver: DeskDriver,
  initialState: DeskState,
  read: () => Promise<DeskState>,
  clock: Clock,
  timings: ApplyTimings,
): Promise<void> {
  const moveDirect = driver.moveWindowToSpace!
  let directBroken = false

  // 1. Move every `movable` Misplaced Window directly (no Desktop switch, no Dock menu).
  for (const display of displays) {
    if (directBroken) break
    for (const desk of display.desktops) {
      if (directBroken) break
      const target = desk.spaceId!
      for (const [pi, p] of desk.placements.entries()) {
        if (directBroken) break
        if (p.status !== 'misplaced' || p.movable !== true) continue
        try {
          await moveDirect(p.windowId!, target, display.uuid)
          desk.placements[pi] = { placement: p.placement, status: 'moved', windowId: p.windowId! }
        } catch (err) {
          if (errorCode(err) === 'unsupported') {
            directBroken = true
            break
          }
          // Leave as `misplaced` (`movable: true`) so the Dock fallback gets a chance to move it or report why.
        }
      }
    }
  }

  if (directBroken) return

  // 2. Collect all missing `open` Placements and group them by bundle id: different apps launch concurrently, while
  //    multiple Placements of the same app run sequentially so URL/path identity stays deterministic.
  const groups = new Map<string, OpenJob[]>()
  for (const [di, display] of displays.entries()) {
    for (const desk of display.desktops) {
      const targetSpaceId = desk.spaceId
      if (targetSpaceId === undefined) continue
      const single = layout.displays[di]!.desktops[desk.index - 1]!.placements.length === 1
      for (const [pi, p] of desk.placements.entries()) {
        if (p.status !== 'open') continue
        const list = groups.get(p.placement.app) ?? []
        list.push({ display, desk, pi, placement: p.placement, targetSpaceId, single })
        groups.set(p.placement.app, list)
      }
    }
  }
  if (groups.size === 0) return

  const known = new Set(
    initialState.displays.flatMap((d) => d.desktops.flatMap((desk) => desk.windows.map((w) => w.id))),
  )
  const poller = createSharedPoller(read, clock, timings.pollMs)

  await Promise.all(
    [...groups.values()].map(async (jobs) => {
      for (const job of jobs) {
        if (directBroken) break
        job.desk.placements[job.pi] = await openOneDirect(driver, job, known, poller, clock, timings, () => {
          directBroken = true
        })
      }
    }),
  )
}

interface Poller {
  waitFor(
    deadline: number,
    match: (state: DeskState) => LocatedWindow | undefined,
  ): Promise<{
    found?: LocatedWindow
    state: DeskState
  }>
}

/**
 * Shares one periodic `readState()` loop across all concurrent app launches so opening 10 apps in parallel still
 * reads the desk once per `pollMs` and keeps fake-clock tests deterministic.
 */
function createSharedPoller(read: () => Promise<DeskState>, clock: Clock, pollMs: number): Poller {
  interface Waiter {
    deadline: number
    match: (state: DeskState) => LocatedWindow | undefined
    resolve: (res: { found?: LocatedWindow; state: DeskState }) => void
    reject: (err: unknown) => void
  }
  const waiters = new Set<Waiter>()
  let running = false

  const loop = async () => {
    running = true
    try {
      while (waiters.size > 0) {
        await clock.sleep(pollMs)
        let st: DeskState
        try {
          st = await read()
        } catch (err) {
          for (const w of [...waiters]) {
            waiters.delete(w)
            w.reject(err)
          }
          break
        }
        const now = clock.now()
        for (const w of [...waiters]) {
          const found = w.match(st)
          if (found) {
            waiters.delete(w)
            w.resolve({ found, state: st })
          } else if (now >= w.deadline) {
            waiters.delete(w)
            w.resolve({ state: st })
          }
        }
      }
    } finally {
      running = false
    }
  }

  return {
    waitFor(deadline, match) {
      return new Promise((resolve, reject) => {
        waiters.add({ deadline, match, resolve, reject })
        if (!running) void loop()
      })
    },
  }
}

async function openOneDirect(
  driver: DeskDriver,
  job: OpenJob,
  known: Set<number>,
  poller: Poller,
  clock: Clock,
  timings: ApplyTimings,
  onUnsupported: () => void,
): Promise<PlacementResult<ApplyStatus>> {
  const { placement, display, targetSpaceId, single } = job
  try {
    await driver.open(placement)
  } catch (err) {
    return {
      placement,
      status: 'failed',
      error: `could not open ${placementLabel(placement)}: ${message(err)}`,
    }
  }

  const deadline = clock.now() + timings.openTimeoutMs
  let located: LocatedWindow | undefined
  let latest: DeskState
  try {
    const res = await poller.waitFor(deadline, (st) => {
      const hit = findNewWindow(st, placement.app, known, targetSpaceId)
      // Claim synchronously before yielding so no concurrent job of the same app can claim this window.
      if (hit) known.add(hit.window.id)
      return hit
    })
    located = res.found
    latest = res.state
  } catch (err) {
    return { placement, status: 'failed', error: message(err) }
  }

  if (!located) {
    return {
      placement,
      status: 'timeout',
      error: `no new ${placementLabel(placement)} window appeared on this Desktop within ${Math.round(timings.openTimeoutMs / 1000)} s; open it by hand or run \`deskset apply\` again`,
    }
  }

  const wid = located.window.id
  const targetDisplay = latest.displays.find((d) => d.uuid === display.uuid)
  const onCurrent = located.display.currentSpaceId === located.spaceId
  const alreadyTarget = located.spaceId === targetSpaceId
  let fitError: string | undefined

  const fit = async () => {
    try {
      if (driver.fitWindow) await driver.fitWindow(wid, display.uuid)
      else await driver.maximize(wid)
    } catch (err) {
      fitError = `opened, but could not fill the screen: ${message(err)}`
    }
  }

  const moveDirectOnceOrRetry = async (spaceId: number): Promise<void> => {
    try {
      await driver.moveWindowToSpace!(wid, spaceId, display.uuid)
    } catch (err) {
      if (errorCode(err) === 'unsupported') {
        onUnsupported()
        throw err
      }
      // Freshly created windows can take a moment before WindowServer accepts a bridged move; retry once.
      await clock.sleep(100)
      try {
        await driver.moveWindowToSpace!(wid, spaceId, display.uuid)
      } catch (retryErr) {
        if (errorCode(retryErr) === 'unsupported') onUnsupported()
        throw retryErr
      }
    }
  }

  const fitViaCurrentThenMove = async (targetSid: number): Promise<PlacementResult<ApplyStatus>> => {
    const curSpace = targetDisplay?.currentSpaceId
    const canStageOnCurrent =
      curSpace !== undefined &&
      curSpace !== targetSid &&
      targetDisplay?.desktops.some((d) => d.spaceId === curSpace) === true
    if (canStageOnCurrent) {
      let staged = false
      try {
        await moveDirectOnceOrRetry(curSpace)
        staged = true
      } catch (err) {
        fitError = `opened, but could not fill the screen: ${message(err)}`
      }
      if (staged) {
        await fit()
        try {
          await moveDirectOnceOrRetry(targetSid)
        } catch (err) {
          return {
            placement,
            status: 'failed',
            error: `opened ${placementLabel(placement)}, but could not move it to Desktop ${job.desk.index}: ${message(err)}`,
          }
        }
        return { placement, status: 'opened', windowId: wid, ...(fitError ? { error: fitError } : {}) }
      }
    }
    if (located.spaceId !== targetSid) {
      try {
        await moveDirectOnceOrRetry(targetSid)
      } catch (err) {
        return {
          placement,
          status: 'failed',
          error: `opened ${placementLabel(placement)}, but could not move it to Desktop ${job.desk.index}: ${message(err)}`,
        }
      }
    }
    if (targetDisplay?.currentSpaceId === targetSid) await fit()
    return { placement, status: 'opened', windowId: wid, ...(fitError ? { error: fitError } : {}) }
  }

  if (alreadyTarget) {
    if (single) {
      if (onCurrent) await fit()
      else return fitViaCurrentThenMove(targetSpaceId)
    }
    return { placement, status: 'opened', windowId: wid, ...(fitError ? { error: fitError } : {}) }
  }

  // Fit while visible on a current Space before moving to a non-current target Space (verified in 2026-12-10 spike:
  // WindowServer preserves the fitted frame on the target Display's non-current Space).
  if (single && !onCurrent && targetDisplay?.currentSpaceId !== targetSpaceId) {
    return fitViaCurrentThenMove(targetSpaceId)
  }
  if (single && onCurrent) await fit()

  try {
    await moveDirectOnceOrRetry(targetSpaceId)
  } catch (err) {
    // Last-resort rescue if targetSpaceId is the target Display's current Space and window is on another current Space.
    if (onCurrent && targetDisplay?.currentSpaceId === targetSpaceId) {
      try {
        await driver.bringToDisplay(wid, display.uuid)
        if (single && !fitError) await fit()
        return { placement, status: 'opened', windowId: wid, ...(fitError ? { error: fitError } : {}) }
      } catch {}
    }
    return {
      placement,
      status: 'failed',
      error: `opened ${placementLabel(placement)}, but could not move it to Desktop ${job.desk.index}: ${message(err)}`,
    }
  }

  if (single && !onCurrent && targetDisplay?.currentSpaceId === targetSpaceId) await fit()

  return { placement, status: 'opened', windowId: wid, ...(fitError ? { error: fitError } : {}) }
}

/** Finds an unclaimed new window of `app`, preferring one already on `preferredSpaceId`. */
function findNewWindow(
  state: DeskState,
  app: string,
  known: ReadonlySet<number>,
  preferredSpaceId: number,
): LocatedWindow | undefined {
  let fallback: LocatedWindow | undefined
  for (const display of state.displays) {
    for (const desk of display.desktops) {
      for (const window of desk.windows) {
        if (window.app !== app || known.has(window.id)) continue
        const hit: LocatedWindow = { window, display, spaceId: desk.spaceId }
        if (desk.spaceId === preferredSpaceId) return hit
        if (!fallback) fallback = hit
      }
    }
  }
  return fallback
}

/**
 * Fallback orchestration (ADR-0001, ADR-0002, ADR-0006): switches each Display to Desktops that still have work
 * (visiting the current Desktop first to save switches), opens missing Placements, and moves `movable` Misplaced
 * Windows via the Dock.
 */
async function runBySwitching(
  layout: Layout,
  displays: DisplayResult<ApplyStatus | 'open'>[],
  driver: DeskDriver,
  getState: () => DeskState,
  read: () => Promise<DeskState>,
  clock: Clock,
  timings: ApplyTimings,
  touched: Set<string>,
): Promise<void> {
  for (const [di, display] of displays.entries()) {
    const rawWork = display.desktops.filter((desk) => desk.placements.some(isWork))
    if (rawWork.length === 0) continue
    try {
      await driver.focusDisplay(display.uuid)
    } catch (err) {
      for (const desk of rawWork) failOpen(desk, `could not focus the Display: ${message(err)}`)
      continue
    }
    touched.add(display.uuid)
    const curId = getState().displays.find((d) => d.uuid === display.uuid)?.currentSpaceId
    // Visit the Display's current Desktop first when it has work, saving a round-trip switch (ADR-0006).
    const work = [...rawWork].sort((a, b) =>
      a.spaceId === curId ? -1 : b.spaceId === curId ? 1 : a.index - b.index,
    )
    for (const desk of work) {
      const target = desk.spaceId!
      const single = layout.displays[di]!.desktops[desk.index - 1]!.placements.length === 1
      for (const [pi, p] of desk.placements.entries()) {
        if (!isWork(p)) continue
        // Checked freshly before every open or move: activating an app or moving a window can take the Display to
        // another Desktop after the previous read.
        const away = await switchError(driver, display.uuid, desk.index, target, read)
        if (away) {
          failOpen(desk, away)
          break
        }
        if (p.status === 'misplaced') {
          desk.placements[pi] = await moveOne(driver, p, display.uuid)
          continue
        }
        try {
          desk.placements[pi] = await openOne(
            driver,
            display.uuid,
            p.placement,
            target,
            single,
            getState(),
            read,
            clock,
            timings,
          )
        } catch (err) {
          desk.placements[pi] = { placement: p.placement, status: 'failed', error: message(err) }
        }
      }
    }
  }
}

type DesktopFit = Pick<DisplayResult, 'desktopsAdded' | 'desktopsRemoved' | 'desktopsKept' | 'desktopsError'>

/**
 * Gives each connected Display of the Layout as many Desktops as the Layout has (ADR-0003, ADR-0006): adds the
 * missing ones, and removes Desktops past the Layout's from the last one back while they are empty and not shown
 * now. Batches multiple adds or removes per Display inside one Mission Control session when the driver supports it.
 * The first one that has windows stops the removal; it and the ones before it are kept and reported. Runs before
 * Plan, so Placements on added Desktops are opened in the same Apply. A failure stops that Display's changes only.
 */
async function fitDesktops(
  layout: Layout,
  driver: DeskDriver,
  first: DeskState,
  read: () => Promise<DeskState>,
): Promise<Map<string, DesktopFit>> {
  const fits = new Map<string, DesktopFit>()
  let state = first
  for (const spec of layout.displays) {
    if (!state.displays.some((d) => d.uuid === spec.uuid)) continue
    const need = spec.desktops.length
    const fit: DesktopFit = {}
    try {
      const liveAdd = displayOf(state, spec.uuid)
      const toAdd = need - liveAdd.desktops.length
      if (toAdd > 1 && driver.addDesktops) {
        const added = await driver.addDesktops(spec.uuid, toAdd)
        if (added > 0) fit.desktopsAdded = (fit.desktopsAdded ?? 0) + added
        state = await read()
      }
      while (displayOf(state, spec.uuid).desktops.length < need) {
        await driver.addDesktop(spec.uuid)
        fit.desktopsAdded = (fit.desktopsAdded ?? 0) + 1
        state = await read()
      }

      const liveRem = displayOf(state, spec.uuid)
      if (liveRem.desktops.length > need) {
        const removable: number[] = []
        for (let i = liveRem.desktops.length - 1; i >= need; i--) {
          const desk = liveRem.desktops[i]!
          if (desk.windows.length > 0 || desk.spaceId === liveRem.currentSpaceId) break
          removable.push(desk.spaceId)
        }
        if (removable.length > 1 && driver.removeDesktops) {
          const removed = await driver.removeDesktops(spec.uuid, removable)
          if (removed > 0) fit.desktopsRemoved = (fit.desktopsRemoved ?? 0) + removed
          state = await read()
        } else {
          for (const spaceId of removable) {
            const live = displayOf(state, spec.uuid)
            const last = live.desktops.at(-1)
            if (live.desktops.length <= need || !last || last.spaceId !== spaceId) break
            if (last.windows.length > 0 || last.spaceId === live.currentSpaceId) break
            await driver.removeDesktop(spec.uuid, last.spaceId)
            fit.desktopsRemoved = (fit.desktopsRemoved ?? 0) + 1
            state = await read()
          }
        }
      }
    } catch (err) {
      fit.desktopsError = `could not add or remove a Desktop on ${spec.name} (${message(err)}); do it in Mission Control (Ctrl+↑) and run \`deskset apply\` again`
      // Refresh state in case a batch partially changed Desktops before throwing, so desktopsKept and Plan stay accurate.
      state = await read().catch(() => state)
    }
    const extra = (state.displays.find((d) => d.uuid === spec.uuid)?.desktops.length ?? need) - need
    if (extra > 0) fit.desktopsKept = extra
    if (Object.keys(fit).length) fits.set(spec.uuid, fit)
  }
  return fits
}

/** A Placement Apply acts on: one to open, or a Misplaced Window it can move (ADR-0002). */
const isWork = (p: PlacementResult<ApplyStatus | 'open'>) =>
  p.status === 'open' || (p.status === 'misplaced' && p.movable === true)

/**
 * Moves a `movable` Misplaced Window to the Desktop the Display `uuid` shows now. It becomes `moved` when the driver
 * reports it there; otherwise it stays `misplaced` with the reason, which is reported but is not a failure.
 */
async function moveOne(
  driver: DeskDriver,
  p: PlacementResult<ApplyStatus | 'open'>,
  uuid: string,
): Promise<PlacementResult<ApplyStatus>> {
  try {
    const note = await driver.moveWindow(p.windowId!, p.placement.app, uuid)
    return {
      placement: p.placement,
      status: 'moved',
      windowId: p.windowId!,
      ...(note ? { error: note } : {}),
    }
  } catch (err) {
    return {
      ...p,
      status: 'misplaced',
      error: `could not move ${placementLabel(p.placement)} here: ${message(err)}; drag it here in Mission Control`,
    }
  }
}

/** Takes the Display to Desktop `index` (space id `target`); the error to report when it cannot. */
async function switchError(
  driver: DeskDriver,
  uuid: string,
  index: number,
  target: number,
  read: () => Promise<DeskState>,
  initial?: DeskState,
): Promise<string | undefined> {
  try {
    if (await goToSpace(driver, uuid, target, read, initial)) return undefined
  } catch (err) {
    return `could not switch to Desktop ${index}: ${message(err)}`
  }
  return `could not switch to Desktop ${index}; close any app in full screen on this Display and run \`deskset apply\` again`
}

async function openOne(
  driver: DeskDriver,
  uuid: string,
  placement: Placement,
  spaceId: number,
  maximize: boolean,
  before: DeskState,
  read: () => Promise<DeskState>,
  clock: Clock,
  timings: ApplyTimings,
): Promise<PlacementResult<ApplyStatus>> {
  const known = new Set(
    before.displays.flatMap((d) => d.desktops.flatMap((desk) => desk.windows.map((w) => w.id))),
  )
  try {
    await driver.open(placement)
  } catch (err) {
    return {
      placement,
      status: 'failed',
      error: `could not open ${placementLabel(placement)}: ${message(err)}`,
    }
  }
  const deadline = clock.now() + timings.openTimeoutMs
  let brought = false
  for (;;) {
    await clock.sleep(timings.pollMs)
    const st = await read()
    const isNew = (w: DeskWindow) => w.app === placement.app && !known.has(w.id)
    const fresh = st.displays
      .flatMap((d) => d.desktops)
      .find((desk) => desk.spaceId === spaceId)
      ?.windows.find(isNew)
    // A browser opens its new window on the Display of its last active window: bring it over, once.
    const astray = st.displays
      .filter((d) => d.uuid !== uuid)
      .flatMap((d) => d.desktops.filter((desk) => desk.spaceId === d.currentSpaceId))
      .flatMap((desk) => desk.windows)
      .find(isNew)
    if (!fresh && astray && !brought) {
      brought = true
      try {
        await driver.bringToDisplay(astray.id, uuid)
      } catch {
        // Reported as a timeout below if it never arrives.
      }
      continue
    }
    if (fresh) {
      const result: PlacementResult<ApplyStatus> = { placement, status: 'opened', windowId: fresh.id }
      if (maximize)
        try {
          await driver.maximize(fresh.id)
        } catch (err) {
          result.error = `opened, but could not fill the screen: ${message(err)}`
        }
      return result
    }
    if (clock.now() >= deadline)
      return {
        placement,
        status: 'timeout',
        error: `no new ${placementLabel(placement)} window appeared on this Desktop within ${Math.round(timings.openTimeoutMs / 1000)} s; open it by hand or run \`deskset apply\` again`,
      }
  }
}

/**
 * Switches one Display to the Space `target` (ADR-0001, ADR-0006): nothing when already there; when both current
 * and target are known user Desktops, steps directly in the shorter direction and tries the opposite direction if
 * order shifted; when a full-screen Space is involved, steps Ctrl+← to Desktop 1 then Ctrl+→ to `target`. Each
 * direction takes at most desktops+1 steps (twice that when a full-screen Space is involved) and stops when a step
 * changes nothing. Returns whether the Display arrived.
 */
export async function goToSpace(
  driver: DeskDriver,
  uuid: string,
  target: number,
  read: () => Promise<DeskState>,
  initial?: DeskState,
): Promise<boolean> {
  let display = displayOf(initial ?? (await read()), uuid)
  if (display.currentSpaceId === target) return true
  const desktops = display.desktops
  const desktopIds = new Set(desktops.map((d) => d.spaceId))
  const curIdx = desktops.findIndex((d) => d.spaceId === display.currentSpaceId)
  const targetIdx = desktops.findIndex((d) => d.spaceId === target)
  const fullScreen = !desktopIds.has(display.currentSpaceId) || !desktopIds.has(target)
  const cap = (desktops.length + 1) * (fullScreen ? 2 : 1)

  const stepUntil = async (direction: 'left' | 'right', goal: number | undefined): Promise<boolean> => {
    let moved = false
    for (let steps = 0; display.currentSpaceId !== goal && steps < cap; steps++) {
      const was = display.currentSpaceId
      await driver.step(uuid, direction, was)
      display = displayOf(await read(), uuid)
      if (display.currentSpaceId === was) break
      moved = true
    }
    return moved
  }

  if (curIdx >= 0 && targetIdx >= 0) {
    const primary: 'left' | 'right' = targetIdx > curIdx ? 'right' : 'left'
    const moved = await stepUntil(primary, target)
    if (display.currentSpaceId === target) return true
    if (!moved) return false
    await stepUntil(primary === 'right' ? 'left' : 'right', target)
    return display.currentSpaceId === target
  }

  const first = desktops[0]?.spaceId
  await stepUntil('left', first)
  if (display.currentSpaceId === target) return true
  await stepUntil('right', target)
  return display.currentSpaceId === target
}

async function returnToStart(
  driver: DeskDriver,
  touched: ReadonlySet<string>,
  start: ReadonlyMap<string, number>,
  getState: () => DeskState,
  read: () => Promise<DeskState>,
): Promise<boolean> {
  // Re-read once if we touched anything or if multiple displays exist, so macOS auto-swoosh drift is caught too.
  let latest = getState()
  try {
    latest = await read()
  } catch {
    if (touched.size === 0) return true
    return false
  }
  let ok = true
  for (const [uuid, startSpaceId] of start) {
    const live = latest.displays.find((d) => d.uuid === uuid)
    if (!live) {
      if (touched.has(uuid)) ok = false
      continue
    }
    if (live.currentSpaceId === startSpaceId) continue
    try {
      await driver.focusDisplay(uuid)
      if (!(await goToSpace(driver, uuid, startSpaceId, read, latest))) ok = false
      latest = getState()
    } catch {
      ok = false
    }
  }
  return ok
}

function displayOf(state: DeskState, uuid: string): DeskDisplay {
  const d = state.displays.find((x) => x.uuid === uuid)
  if (!d) throw new Error('the Display was disconnected')
  return d
}

/** Fails every Placement of the Desktop that is still waiting to be opened. */
function failOpen(desk: DesktopResult<ApplyStatus | 'open'>, error: string) {
  desk.placements = desk.placements.map((p) =>
    p.status === 'open' ? { placement: p.placement, status: 'failed', error } : p,
  )
}

/** The final results: a Placement still `open` (Apply stopped before it) counts as failed. */
function settle(displays: readonly DisplayResult<ApplyStatus | 'open'>[]): DisplayResult<ApplyStatus>[] {
  return displays.map((d) => ({
    ...d,
    desktops: d.desktops.map((desk) => ({
      ...desk,
      placements: desk.placements.map((p) =>
        p.status === 'open'
          ? {
              placement: p.placement,
              status: 'failed',
              error: 'Apply stopped before opening it; run `deskset apply` again',
            }
          : { ...p, status: p.status },
      ),
    })),
  }))
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err))
const errorCode = (err: unknown) =>
  typeof err === 'object' && err !== null && 'code' in err ? (err as { code?: unknown }).code : undefined

/** `newDisplays`: names of connected Displays the Layout does not name; Apply leaves them alone and says so. */
export function summarize(
  displays: readonly DisplayResult<ApplyStatus>[],
  newDisplays: readonly string[] = [],
): { title: string; body: string } {
  const n = countStatuses(displays)
  const sum = (k: 'desktopsAdded' | 'desktopsRemoved' | 'desktopsKept') =>
    displays.reduce((t, d) => t + (d[k] ?? 0), 0)
  const plural = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`
  const added = sum('desktopsAdded')
  const removed = sum('desktopsRemoved')
  const kept = sum('desktopsKept')
  const desktopErrors = displays.filter((d) => d.desktopsError).length
  const parts = [
    added && `${plural(added, 'Desktop')} added`,
    removed && `${plural(removed, 'empty Desktop')} removed`,
    kept && `${plural(kept, 'extra Desktop')} kept (they have windows or are shown now)`,
    desktopErrors && `Desktops could not be changed on ${plural(desktopErrors, 'Display')}`,
    n.opened && `${n.opened} opened`,
    n.moved && `${n.moved} moved here`,
    n.ok && `${n.ok} already in place`,
    n.timeout && `${n.timeout} timed out`,
    n.failed && `${n.failed} failed`,
    n.misplaced && `${n.misplaced} on another Desktop`,
    n['needs-new-window'] && `${n['needs-new-window']} to open by hand (the app's windows are all in use)`,
    n['display-missing'] && `${n['display-missing']} skipped (Display not connected)`,
    n['desktop-missing'] && `${n['desktop-missing']} skipped (Desktop missing)`,
    newDisplays.length &&
      `${newDisplays.join(', ')} not in the layout (add with \`deskset snapshot --display\`)`,
  ].filter(Boolean)
  const trouble = (n.timeout ?? 0) + (n.failed ?? 0)
  const attention =
    trouble +
    kept +
    desktopErrors +
    (n.misplaced ?? 0) +
    (n['needs-new-window'] ?? 0) +
    (n['display-missing'] ?? 0) +
    (n['desktop-missing'] ?? 0) +
    newDisplays.length
  return {
    title: trouble
      ? 'deskset: some apps did not open'
      : attention
        ? 'deskset: desk mostly ready'
        : 'deskset: desk ready',
    body: parts.length ? `${parts.join(', ')}.` : 'The layout has no Placements.',
  }
}

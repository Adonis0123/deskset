// Apply orchestration (spec §4, ADR-0001): open what is missing on its target Desktop, never move or close.
// Depends only on the DeskDriver interface so it can be tested with a fake desk.
import { countStatuses, placementLabel, plan } from './plan.ts'
import type {
  ApplyResult,
  ApplyStatus,
  Clock,
  DeskDisplay,
  DeskDriver,
  DeskState,
  DesktopResult,
  DisplayResult,
  Layout,
  Placement,
  PlacementResult,
} from './types.ts'

export interface ApplyTimings {
  /** How often to read the desk while waiting for a new window (spec: 300 ms). */
  pollMs: number
  /** How long to wait for one new window before `timeout` (spec: 15 s). */
  openTimeoutMs: number
}

export const DEFAULT_TIMINGS: ApplyTimings = { pollMs: 300, openTimeoutMs: 15_000 }

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}

export interface ApplyOptions {
  clock?: Clock
  timings?: Partial<ApplyTimings>
}

export async function apply(
  layout: Layout,
  driver: DeskDriver,
  opts: ApplyOptions = {},
): Promise<ApplyResult> {
  const clock = opts.clock ?? realClock
  const timings = { ...DEFAULT_TIMINGS, ...opts.timings }
  let state = await driver.readState()
  const planned = plan(layout, state)
  const start = new Map(state.displays.map((d) => [d.uuid, d.currentSpaceId]))
  const touched: string[] = []
  // `open` Placements stay `open` here until they are opened or failed; `settle` makes sure none is left.
  const displays: DisplayResult<ApplyStatus | 'open'>[] = planned.displays.map((d) => ({
    ...d,
    desktops: d.desktops.map((desk) => ({ ...desk, placements: [...desk.placements] })),
  }))

  const read = async (): Promise<DeskState> => {
    state = await driver.readState()
    return state
  }

  let returned = true
  try {
    for (const [di, display] of displays.entries()) {
      const work = display.desktops.filter((desk) => desk.placements.some((p) => p.status === 'open'))
      if (work.length === 0) continue
      try {
        await driver.focusDisplay(display.uuid)
      } catch (err) {
        for (const desk of work) failOpen(desk, `could not focus the Display: ${message(err)}`)
        continue
      }
      touched.push(display.uuid)
      for (const desk of work) {
        const target = desk.spaceId!
        const single = layout.displays[di]!.desktops[desk.index - 1]!.placements.length === 1
        for (const [pi, p] of desk.placements.entries()) {
          if (p.status !== 'open') continue
          // Checked before every open: activating an app can take the Display to another Desktop.
          const away = await switchError(driver, display.uuid, desk.index, target, read)
          if (away) {
            failOpen(desk, away)
            break
          }
          try {
            desk.placements[pi] = await openOne(
              driver,
              p.placement,
              target,
              single,
              state,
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
  } finally {
    returned = await returnToStart(driver, touched, start, read)
  }

  const result = settle(displays)
  const summary = summarize(result)
  try {
    await driver.notify(summary.title, summary.body)
  } catch {
    // The summary is also printed; a failed notification is not worth failing Apply for.
  }
  return { displays: result, returnedToStart: returned, summary: summary.body }
}

/** Takes the Display to Desktop `index` (space id `target`); the error to report when it cannot. */
async function switchError(
  driver: DeskDriver,
  uuid: string,
  index: number,
  target: number,
  read: () => Promise<DeskState>,
): Promise<string | undefined> {
  try {
    if (await goToSpace(driver, uuid, target, read)) return undefined
  } catch (err) {
    return `could not switch to Desktop ${index}: ${message(err)}`
  }
  return `could not switch to Desktop ${index}; close any app in full screen on this Display and run \`deskset apply\` again`
}

async function openOne(
  driver: DeskDriver,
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
  for (;;) {
    await clock.sleep(timings.pollMs)
    const st = await read()
    const fresh = st.displays
      .flatMap((d) => d.desktops)
      .find((desk) => desk.spaceId === spaceId)
      ?.windows.find((w) => w.app === placement.app && !known.has(w.id))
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
 * Switches one Display to the Space `target`: nothing when already there, else Ctrl+← until Desktop 1, then
 * Ctrl+→ until `currentSpaceId` is the target. Each direction takes at most desktops+1 steps, twice that when the
 * current Space or the target is a full-screen Space (they sit between and after the Desktops and are not
 * counted), and stops when a step changes nothing. Returns whether the Display arrived.
 */
export async function goToSpace(
  driver: DeskDriver,
  uuid: string,
  target: number,
  read: () => Promise<DeskState>,
): Promise<boolean> {
  let display = displayOf(await read(), uuid)
  if (display.currentSpaceId === target) return true
  const first = display.desktops[0]?.spaceId
  const desktops = new Set(display.desktops.map((d) => d.spaceId))
  const fullScreen = !desktops.has(display.currentSpaceId) || !desktops.has(target)
  const cap = (display.desktops.length + 1) * (fullScreen ? 2 : 1)
  for (const [direction, goal] of [
    ['left', first],
    ['right', target],
  ] as const) {
    for (let steps = 0; display.currentSpaceId !== goal && steps < cap; steps++) {
      const was = display.currentSpaceId
      await driver.step(uuid, direction)
      display = displayOf(await read(), uuid)
      if (display.currentSpaceId === was) break
    }
    if (display.currentSpaceId === target) return true
  }
  return false
}

async function returnToStart(
  driver: DeskDriver,
  touched: readonly string[],
  start: ReadonlyMap<string, number>,
  read: () => Promise<DeskState>,
): Promise<boolean> {
  let ok = true
  for (const uuid of touched) {
    try {
      await driver.focusDisplay(uuid)
      if (!(await goToSpace(driver, uuid, start.get(uuid)!, read))) ok = false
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

export function summarize(displays: readonly DisplayResult<ApplyStatus>[]): { title: string; body: string } {
  const n = countStatuses(displays)
  const parts = [
    n.opened && `${n.opened} opened`,
    n.ok && `${n.ok} already in place`,
    n.timeout && `${n.timeout} timed out`,
    n.failed && `${n.failed} failed`,
    n.misplaced && `${n.misplaced} on another Desktop`,
    n['needs-new-window'] && `${n['needs-new-window']} to open by hand (the app's windows are all in use)`,
    n['display-missing'] && `${n['display-missing']} skipped (Display not connected)`,
    n['desktop-missing'] && `${n['desktop-missing']} skipped (Desktop missing)`,
  ].filter(Boolean)
  const trouble = (n.timeout ?? 0) + (n.failed ?? 0)
  const attention =
    trouble +
    (n.misplaced ?? 0) +
    (n['needs-new-window'] ?? 0) +
    (n['display-missing'] ?? 0) +
    (n['desktop-missing'] ?? 0)
  return {
    title: trouble
      ? 'deskset: some apps did not open'
      : attention
        ? 'deskset: desk mostly ready'
        : 'deskset: desk ready',
    body: parts.length ? `${parts.join(', ')}.` : 'The layout has no Placements.',
  }
}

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
  DisplayResult,
  Layout,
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
  const displays: DisplayResult<ApplyStatus>[] = planned.displays.map((d) => ({
    ...d,
    desktops: d.desktops.map((desk) => ({
      ...desk,
      // `open` is resolved below; until then it reads as `failed` so nothing is left in between.
      placements: desk.placements.map((p) => ({ ...p, status: p.status === 'open' ? 'failed' : p.status })),
    })),
  }))

  const read = async (): Promise<DeskState> => {
    state = await driver.readState()
    return state
  }

  let returned = true
  try {
    for (const [di, display] of planned.displays.entries()) {
      const work = display.desktops.filter((desk) => desk.placements.some((p) => p.status === 'open'))
      if (work.length === 0) continue
      try {
        await driver.focusDisplay(display.uuid)
      } catch (err) {
        for (const desk of work)
          markOpenFailed(displays[di]!, desk.index, `could not focus the Display: ${message(err)}`)
        continue
      }
      touched.push(display.uuid)
      for (const desk of work) {
        const out = displays[di]!.desktops[desk.index - 1]!
        const target = desk.spaceId!
        let arrived: boolean
        try {
          arrived = await goToSpace(driver, display.uuid, target, read)
        } catch (err) {
          markOpenFailed(
            displays[di]!,
            desk.index,
            `could not switch to Desktop ${desk.index}: ${message(err)}`,
          )
          continue
        }
        if (!arrived) {
          markOpenFailed(
            displays[di]!,
            desk.index,
            `could not switch to Desktop ${desk.index}; close any app in full screen on this Display and run \`deskset apply\` again`,
          )
          continue
        }
        const single = layout.displays[di]!.desktops[desk.index - 1]!.placements.length === 1
        for (const [pi, p] of desk.placements.entries()) {
          if (p.status !== 'open') continue
          try {
            out.placements[pi] = await openOne(driver, p, target, single, state, read, clock, timings)
          } catch (err) {
            out.placements[pi] = { placement: p.placement, status: 'failed', error: message(err) }
          }
        }
      }
    }
  } finally {
    returned = await returnToStart(driver, touched, start, read)
  }

  const summary = summarize(displays)
  try {
    await driver.notify(summary.title, summary.body)
  } catch {
    // The summary is also printed; a failed notification is not worth failing Apply for.
  }
  return { displays, returnedToStart: returned, summary: summary.body }
}

async function openOne(
  driver: DeskDriver,
  p: PlacementResult,
  spaceId: number,
  maximize: boolean,
  before: DeskState,
  read: () => Promise<DeskState>,
  clock: Clock,
  timings: ApplyTimings,
): Promise<PlacementResult<ApplyStatus>> {
  const { placement } = p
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
 * Switches one Display to the Desktop with `target`: nothing when already there, else Ctrl+← until Desktop 1, then
 * Ctrl+→ until `currentSpaceId` is the target. Each direction takes at most desktops+1 steps and stops when a
 * step changes nothing. Returns whether the Display arrived.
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
  const cap = display.desktops.length + 1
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

function markOpenFailed(display: DisplayResult<ApplyStatus>, index: number, error: string) {
  const desk = display.desktops[index - 1]!
  desk.placements = desk.placements.map((p) => (p.status === 'failed' && !p.error ? { ...p, error } : p))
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
    n['display-missing'] && `${n['display-missing']} skipped (Display not connected)`,
    n['desktop-missing'] && `${n['desktop-missing']} skipped (Desktop missing)`,
  ].filter(Boolean)
  const trouble = (n.timeout ?? 0) + (n.failed ?? 0)
  const attention = trouble + (n.misplaced ?? 0) + (n['display-missing'] ?? 0) + (n['desktop-missing'] ?? 0)
  return {
    title: trouble
      ? 'deskset: some apps did not open'
      : attention
        ? 'deskset: desk mostly ready'
        : 'deskset: desk ready',
    body: parts.length ? `${parts.join(', ')}.` : 'The layout has no Placements.',
  }
}

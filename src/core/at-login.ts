// `deskset apply --at-login` (spec §2): right after login Hammerspoon and external Displays need a moment.
import { UserError } from './errors.ts'
import type { Clock, DeskState, HammerspoonProbe, Layout } from './types.ts'

export interface AtLoginTimings {
  /** Longest wait for Hammerspoon to answer (spec: 60 s). */
  hammerspoonMs: number
  /** Longest wait for the Layout's Displays to appear (spec: 20 s). */
  displaysMs: number
  pollMs: number
}

export const AT_LOGIN_TIMINGS: AtLoginTimings = { hammerspoonMs: 60_000, displaysMs: 20_000, pollMs: 1000 }

export interface ReadyResult {
  /** Layout Displays still missing when the wait ended; Apply skips them. */
  missingDisplays: string[]
}

/**
 * Waits for Hammerspoon's IPC, then for every Display in the Layout, at most `displaysMs`. A missing Display is
 * waited for even when it is the built-in screen with the lid closed, which never appears: the desk does not show
 * a missing Display, so the two cannot be told apart. Throws only when Hammerspoon never answers.
 */
export async function waitForReady(
  layout: Layout,
  hammerspoon: HammerspoonProbe,
  readState: () => Promise<DeskState>,
  clock: Clock,
  timings: AtLoginTimings = AT_LOGIN_TIMINGS,
): Promise<ReadyResult> {
  const hsDeadline = clock.now() + timings.hammerspoonMs
  while (!(await safe(() => hammerspoon.ipc()))) {
    if (clock.now() >= hsDeadline)
      throw new UserError(
        `Hammerspoon did not answer within ${timings.hammerspoonMs / 1000} s; open Hammerspoon, then run \`deskset doctor\` and \`deskset apply\``,
        { code: 'hammerspoon-not-ready' },
      )
    await clock.sleep(timings.pollMs)
  }
  const wanted = layout.displays.map((d) => d.uuid)
  const displayDeadline = clock.now() + timings.displaysMs
  for (;;) {
    const state = await safe(readState)
    const present = new Set(state ? state.displays.map((d) => d.uuid) : [])
    const missing = wanted.filter((u) => !present.has(u))
    if (missing.length === 0 || clock.now() >= displayDeadline) return { missingDisplays: missing }
    await clock.sleep(timings.pollMs)
  }
}

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn()
  } catch {
    return undefined
  }
}

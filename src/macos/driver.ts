// The real DeskDriver (spec §4): reads with desk-read, switches, fills and moves through Hammerspoon, opens with
// `open`.
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { CHROMIUM, CHROMIUM_DATA } from '../core/browsers.ts'
import type { Env } from '../core/paths.ts'
import type { Clock, DeskDriver, DeskState, Placement } from '../core/types.ts'
import { readDesk } from './desk-read.ts'
import { hsEval, luaString } from './hammerspoon.ts'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** How long one Ctrl+←/→ may take before `step` gives up (the slide animation is about half a second). */
const STEP_TIMEOUT_MS = 2000

/** How long the Dock may take to move a window after it was assigned (ADR-0002). */
const MOVE_TIMEOUT_MS = 3000

/** How long Mission Control stays open after a Desktop change, so the change is not undone (ADR-0003). */
const MISSION_CONTROL_SETTLE_MS = 1500

/** How long Mission Control may take to add or remove a Desktop (ADR-0003). */
const DESKTOPS_TIMEOUT_MS = 4000

/** How often clearing a Dock assignment is tried: right after a move the Dock menu sometimes does not open. */
const CLEAR_TRIES = 3

/** What deskset.lua's `spacesBar` answers, as the reason a Desktop was not added or removed. */
export function spacesBarError(answer: string): string {
  switch (answer) {
    case 'spaces-differ':
      return 'Mission Control lists another number of Spaces than deskset sees, for example a full-screen app; deskset does not guess which one to remove'
    case 'no-spaces-bar':
      return "Mission Control's Desktop bar did not appear"
    default:
      return `Hammerspoon answered "${answer}"`
  }
}

/** What deskset.lua's `assign` answers, as the reason a move did not happen. */
export function assignError(answer: string): string {
  switch (answer) {
    case 'assigned':
      return 'the app has a Desktop assignment of its own in its Dock menu (Options > Assign To), which deskset keeps'
    case 'no-dock-item':
      return 'the app has no Dock icon'
    case 'no-app':
      return 'macOS does not know where the app is installed'
    case 'menu-shape':
    case 'no-options':
    case 'no-menu':
      return `the Dock menu did not look as expected (${answer})`
    default:
      return `Hammerspoon answered "${answer}"`
  }
}

/**
 * The profile a Chromium browser used last (`profile.last_used` in its `Local State`), or undefined. Naming it
 * makes `--new-window` open a window even while the browser shows its profile picker, as after a crash.
 */
export function lastProfile(
  app: string,
  home: string,
  read = (f: string) => readFileSync(f, 'utf8'),
): string | undefined {
  const dir = CHROMIUM_DATA[app]
  if (!dir) return undefined
  try {
    const name = JSON.parse(read(join(home, 'Library', 'Application Support', dir, 'Local State')))?.profile
      ?.last_used
    return typeof name === 'string' && /^[\w .-]+$/.test(name) ? name : undefined
  } catch {
    return undefined
  }
}

/** The arguments `open` gets for a Placement; `profile` is a Chromium browser's profile directory. */
export function openArgs(p: Placement, home: string, profile?: string): string[] {
  const path = p.path?.startsWith('~/') ? join(home, p.path.slice(2)) : p.path
  if (CHROMIUM.includes(p.app))
    return [
      '-n',
      '-b',
      p.app,
      '--args',
      '--new-window',
      ...(profile ? [`--profile-directory=${profile}`] : []),
      ...(p.url ? [p.url] : []),
    ]
  return ['-b', p.app, ...(p.url ? [p.url] : []), ...(path ? [path] : [])]
}

/** How long `open` and Safari's AppleScript may take; the first AppleScript can wait on a permission prompt. */
const OPEN_TIMEOUT_MS = 30_000

function open(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('open', args, { timeout: OPEN_TIMEOUT_MS, encoding: 'utf8' }, (err, _out, stderr) => {
      if (err) reject(new Error(`open ${args.join(' ')} failed: ${(stderr || err.message).trim()}`))
      else resolve()
    })
  })
}

/** Runs one AppleScript command for Safari. */
export function safari(command: string, timeoutMs = OPEN_TIMEOUT_MS, osascript = 'osascript'): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      osascript,
      ['-e', `tell application id "com.apple.Safari" to ${command}`],
      { timeout: timeoutMs, encoding: 'utf8' },
      (err, _out, stderr) => {
        if (!err) return resolve()
        const allow =
          'allow the app that ran deskset (Hammerspoon for the hotkey, node for the login item, else your terminal) to control Safari in System Settings > Privacy & Security > Automation, then run `deskset apply` again'
        if ((err as { killed?: boolean }).killed)
          reject(
            new Error(
              `Safari did not answer within ${timeoutMs / 1000} s; macOS may be waiting for permission: ${allow}`,
            ),
          )
        else {
          const why = (stderr || err.message).trim()
          // -1743: the Automation permission was denied.
          reject(
            new Error(/-1743|not authori[sz]ed/i.test(why) ? `Safari: ${why}; ${allow}` : `Safari: ${why}`),
          )
        }
      },
    )
  })
}

/** What the driver talks to; tests replace them so the driver's waits and retries run without a desk. */
export interface DriverDeps {
  /** Runs Lua in Hammerspoon and returns its answer (`hs -c`). */
  hs?: (lua: string, timeoutS?: number) => Promise<string>
  read?: () => Promise<DeskState>
  clock?: Clock
}

export function createDriver(env: Env, deps: DriverDeps = {}): DeskDriver {
  const home = env.HOME || homedir()
  const hs = deps.hs ?? ((lua: string, timeoutS?: number) => hsEval(env, lua, timeoutS))
  const read = deps.read ?? (() => readDesk(env))
  const clock = deps.clock ?? { now: () => Date.now(), sleep }
  const expect = async (lua: string, what: string) => {
    const r = await hs(lua)
    if (r !== 'ok') throw new Error(`${what}: Hammerspoon answered "${r}"`)
  }
  /**
   * Opens Mission Control, runs one Spaces Bar change, closes Mission Control again in every case, then waits until
   * `done` holds for the Display's space ids. Closing it while the change still animates undoes a removal, so it
   * stays open a moment first (1.5 s was enough in every run on macOS 27.0.1).
   */
  const spacesBar = async (
    uuid: string,
    op: 'add' | 'remove',
    index: number,
    count: number,
    done: (ids: number[]) => boolean,
  ) => {
    await open(['-a', 'Mission Control'])
    let answer = ''
    try {
      answer = await hs(
        `return deskset.spacesBar(${luaString(uuid)}, ${luaString(op)}, ${index}, ${count})`,
        10,
      )
      if (answer === 'ok') await clock.sleep(MISSION_CONTROL_SETTLE_MS)
    } finally {
      await hs('return deskset.closeMissionControl()').catch(() => '')
      // Let Mission Control close before the next read or key press.
      await clock.sleep(700)
    }
    if (answer !== 'ok') throw new Error(spacesBarError(answer))
    const deadline = clock.now() + DESKTOPS_TIMEOUT_MS
    for (;;) {
      const d = (await read()).displays.find((x) => x.uuid === uuid)
      if (!d) throw new Error('the Display was disconnected')
      if (done(d.desktops.map((desk) => desk.spaceId))) return
      if (clock.now() >= deadline)
        throw new Error(`Mission Control did not ${op} the Desktop within ${DESKTOPS_TIMEOUT_MS / 1000} s`)
      await clock.sleep(250)
    }
  }
  const current = async (uuid: string) => (await read()).displays.find((d) => d.uuid === uuid)?.currentSpaceId
  return {
    readState: read,
    focusDisplay: (uuid) => expect(`return deskset.focusDisplay(${luaString(uuid)})`, 'focus display'),
    async step(uuid, direction) {
      const before = await current(uuid)
      await expect(`return deskset.step(${luaString(uuid)}, ${luaString(direction)})`, `Ctrl+${direction}`)
      const deadline = clock.now() + STEP_TIMEOUT_MS
      while (clock.now() < deadline) {
        await clock.sleep(100)
        if ((await current(uuid)) !== before) {
          // Let the slide finish before anything opens, or the window can land on the Desktop being left.
          await clock.sleep(350)
          return
        }
      }
    },
    async open(p) {
      // Safari has no "new window" flag; AppleScript makes one on the current Desktop.
      if (p.app === 'com.apple.Safari') {
        const make = p.url
          ? `make new document with properties {URL:${JSON.stringify(p.url)}}`
          : 'make new document'
        await safari(make)
        return
      }
      await open(openArgs(p, home, lastProfile(p.app, home)))
    },
    maximize: (id) => expect(`return deskset.maximize(${Number(id)})`, 'fill the screen'),
    async moveWindow(windowId, app, uuid) {
      const state = await read()
      const n = state.displays.findIndex((d) => d.uuid === uuid) + 1
      if (n === 0) throw new Error('the Display was disconnected')
      const from = state.displays.find((d) =>
        d.desktops.some((desk) => desk.windows.some((w) => w.id === windowId)),
      )
      const assign = (k: number) =>
        hs(`return deskset.assign(${luaString(app)}, ${k}, ${state.displays.length})`)
      const answer = await assign(n)
      if (answer !== 'ok') throw new Error(assignError(answer))
      let arrived = false
      const deadline = clock.now() + MOVE_TIMEOUT_MS
      try {
        while (!arrived && clock.now() < deadline) {
          await clock.sleep(200)
          const d = (await read()).displays.find((x) => x.uuid === uuid)
          const here = d?.desktops.find((desk) => desk.spaceId === d.currentSpaceId)
          arrived = here?.windows.some((w) => w.id === windowId) ?? false
        }
      } catch {
        // A failed read counts as not arrived; the assignment is cleared below either way.
      }
      // Always cleared: the assignment would move the app's future windows too. Right after a move the Dock menu
      // sometimes does not open (`no-menu`), so that is tried again.
      let cleared = ''
      for (let i = 0; i < CLEAR_TRIES; i++) {
        if (i > 0) await clock.sleep(500)
        cleared = await assign(0).catch((err: unknown) => String(err))
        if (cleared !== 'no-menu') break
      }
      if (cleared !== 'ok')
        throw new Error(
          `could not clear the Dock assignment (${cleared}); set the app's Dock menu Options > Assign To back to None`,
        )
      if (!arrived) throw new Error('the window did not arrive')
      // The Dock does not tell the app, whose frame still names the old Display: the window overflows a smaller
      // Display and can slide back at the next switch. Setting the frame once makes them agree.
      if (from?.uuid === uuid) return undefined
      const fit = await hs(`return deskset.fit(${Number(windowId)}, ${luaString(uuid)})`).catch(
        (err: unknown) => (err instanceof Error ? err.message : String(err)),
      )
      return fit === 'ok' ? undefined : `moved, but could not fit it to this Display (${fit})`
    },
    bringToDisplay: (id, uuid) =>
      expect(`return deskset.toScreen(${Number(id)}, ${luaString(uuid)})`, 'bring the window to its Display'),
    async addDesktop(uuid) {
      const d = (await read()).displays.find((x) => x.uuid === uuid)
      if (!d) throw new Error('the Display was disconnected')
      const before = d.desktops.length
      await spacesBar(uuid, 'add', 0, before, (ids) => ids.length > before)
    },
    async removeDesktop(uuid, spaceId) {
      const d = (await read()).displays.find((x) => x.uuid === uuid)
      if (!d) throw new Error('the Display was disconnected')
      const index = d.desktops.findIndex((desk) => desk.spaceId === spaceId) + 1
      if (index === 0) return
      await spacesBar(uuid, 'remove', index, d.desktops.length, (ids) => !ids.includes(spaceId))
    },
    notify: (title, body) =>
      expect(`return deskset.notify(${luaString(title)}, ${luaString(body)})`, 'notify'),
  }
}

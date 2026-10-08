// The real DeskDriver (spec §4): reads with desk-read, switches and fills through Hammerspoon, opens with `open`.
import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { CHROMIUM } from '../core/browsers.ts'
import type { Env } from '../core/paths.ts'
import type { DeskDriver, Placement } from '../core/types.ts'
import { readDesk } from './desk-read.ts'
import { hsEval, luaString } from './hammerspoon.ts'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** How long one Ctrl+←/→ may take before `step` gives up (the slide animation is about half a second). */
const STEP_TIMEOUT_MS = 2000

/** The arguments `open` gets for a Placement. */
export function openArgs(p: Placement, home: string): string[] {
  const path = p.path?.startsWith('~/') ? join(home, p.path.slice(2)) : p.path
  if (CHROMIUM.includes(p.app))
    return ['-n', '-b', p.app, '--args', '--new-window', ...(p.url ? [p.url] : [])]
  return ['-b', p.app, ...(p.url ? [p.url] : []), ...(path ? [path] : [])]
}

function open(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('open', args, { timeout: 30_000, encoding: 'utf8' }, (err, _out, stderr) => {
      if (err) reject(new Error(`open ${args.join(' ')} failed: ${(stderr || err.message).trim()}`))
      else resolve()
    })
  })
}

export function createDriver(env: Env): DeskDriver {
  const home = env.HOME || homedir()
  const expect = async (lua: string, what: string) => {
    const r = await hsEval(env, lua)
    if (r !== 'ok') throw new Error(`${what}: Hammerspoon answered "${r}"`)
  }
  const current = async (uuid: string) =>
    (await readDesk(env)).displays.find((d) => d.uuid === uuid)?.currentSpaceId
  return {
    readState: () => readDesk(env),
    focusDisplay: (uuid) => expect(`return deskset.focusDisplay(${luaString(uuid)})`, 'focus display'),
    async step(uuid, direction) {
      const before = await current(uuid)
      await expect(`return deskset.step(${luaString(uuid)}, ${luaString(direction)})`, `Ctrl+${direction}`)
      const deadline = Date.now() + STEP_TIMEOUT_MS
      while (Date.now() < deadline) {
        await sleep(100)
        if ((await current(uuid)) !== before) {
          // Let the slide finish before anything opens, or the window can land on the Desktop being left.
          await sleep(350)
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
        await new Promise<void>((resolve, reject) =>
          execFile(
            'osascript',
            ['-e', `tell application id "com.apple.Safari" to ${make}`],
            (err, _o, stderr) =>
              err ? reject(new Error(`Safari: ${(stderr || err.message).trim()}`)) : resolve(),
          ),
        )
        return
      }
      await open(openArgs(p, home))
    },
    maximize: (id) => expect(`return deskset.maximize(${Number(id)})`, 'fill the screen'),
    notify: (title, body) =>
      expect(`return deskset.notify(${luaString(title)}, ${luaString(body)})`, 'notify'),
  }
}

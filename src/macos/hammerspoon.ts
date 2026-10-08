// Talking to Hammerspoon through its `hs` command line tool, and the probe Doctor uses.
import { execFile, execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { UserError } from '../core/errors.ts'
import type { Env } from '../core/paths.ts'
import type { HammerspoonProbe } from '../core/types.ts'
import { packageFile } from './package-root.ts'

/** Where Hammerspoon.app can be: the system or the user Applications folder. */
export function hammerspoonApp(env: Env): string | undefined {
  const home = env.HOME ?? ''
  return ['/Applications/Hammerspoon.app', join(home, 'Applications', 'Hammerspoon.app')].find((p) =>
    existsSync(p),
  )
}

/** Quotes a string as a Lua string literal. */
export function luaString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`
}

/**
 * Runs Lua in Hammerspoon and returns what it returned, as text. deskset.lua is loaded on first use, so the
 * driver works before `deskset install`; only `require("hs.ipc")` in init.lua is needed for `hs` to connect.
 */
export function hsEval(env: Env, lua: string, timeoutS = 5): Promise<string> {
  const app = hammerspoonApp(env)
  if (!app)
    return Promise.reject(
      new UserError(
        'Hammerspoon is not installed; install it from https://www.hammerspoon.org, then run `deskset install`',
        {
          code: 'hammerspoon-missing',
        },
      ),
    )
  const cli = join(app, 'Contents', 'Frameworks', 'hs', 'hs')
  const module = packageFile('hammerspoon', 'deskset.lua')
  const code = `deskset = deskset or dofile(${luaString(module)})\n${lua}`
  return new Promise((resolve, reject) => {
    const child = execFile(
      cli,
      ['-q', '-t', String(timeoutS), '-c', code],
      { timeout: (timeoutS + 3) * 1000, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (err)
          reject(
            new UserError(
              `Hammerspoon did not answer (${(stderr || err.message).trim().split('\n')[0]}); open Hammerspoon and run \`deskset install\`, which loads its command line support`,
              { code: 'hammerspoon-ipc' },
            ),
          )
        else resolve(stdout.trim())
      },
    )
    // `hs` reads more commands from stdin when it is a pipe, and would wait for ever on an open one.
    child.stdin?.end()
  })
}

export function createHammerspoonProbe(env: Env): HammerspoonProbe {
  return {
    installed: () => hammerspoonApp(env) !== undefined,
    running: () => {
      try {
        execFileSync('pgrep', ['-x', 'Hammerspoon'], { stdio: 'ignore' })
        return true
      } catch {
        return false
      }
    },
    ipc: async () => {
      try {
        return (await hsEval(env, 'return "pong"', 3)) === 'pong'
      } catch {
        return false
      }
    },
    accessibility: async () => (await hsEval(env, 'return deskset.accessibility()', 3)) === 'yes',
  }
}

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHROMIUM_DATA } from '../core/browsers.ts'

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

import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

export type Env = Record<string, string | undefined>

export interface Paths {
  home: string
  configDir: string
  /** `DESKSET_LAYOUT`, else `$XDG_CONFIG_HOME/deskset/layout.json`, else `~/.config/deskset/layout.json`. */
  layoutFile: string
  /** `$XDG_CACHE_HOME/deskset`, else `~/Library/Caches/deskset`. Holds the Apply lock. */
  cacheDir: string
}

export function resolvePaths(env: Env = process.env): Paths {
  const home = env.HOME || homedir()
  const configBase =
    env.XDG_CONFIG_HOME && isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : join(home, '.config')
  const configDir = join(configBase, 'deskset')
  const override = env.DESKSET_LAYOUT
  const layoutFile = override ? resolve(expandHome(override, home)) : join(configDir, 'layout.json')
  const cacheBase =
    env.XDG_CACHE_HOME && isAbsolute(env.XDG_CACHE_HOME)
      ? env.XDG_CACHE_HOME
      : join(home, 'Library', 'Caches')
  return { home, configDir, layoutFile, cacheDir: join(cacheBase, 'deskset') }
}

function expandHome(p: string, home: string): string {
  if (p === '~') return home
  return p.startsWith('~/') ? join(home, p.slice(2)) : p
}

/**
 * Shows HOME as `~` for user-facing output: a whole path (`/h/x` → `~/x`, `/h` → `~`) or every HOME path inside a
 * message (`no layout at /h/.config/… yet`). Only a whole path segment counts, so `/h2/x` and `/x/h/y` stay as they are.
 */
export function tildify(text: string, home: string): string {
  const h = home.replace(/\/+$/, '')
  if (!h) return text
  const escaped = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Not inside a longer path before it; after it the path goes on (`/`) or ends (end, a non-name character, or a
  // `.` that ends a sentence).
  const re = new RegExp(`(?<![\\w./~-])${escaped}(?=$|/|[^\\w.-]|\\.(?![\\w-]))`, 'g')
  return text.replace(re, '~')
}

import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

export type Env = Record<string, string | undefined>

export interface Paths {
  home: string
  configDir: string
  /** `DESKSET_LAYOUT`, else `$XDG_CONFIG_HOME/deskset/layout.json`, else `~/.config/deskset/layout.json`. */
  layoutFile: string
}

export function resolvePaths(env: Env = process.env): Paths {
  const home = env.HOME || homedir()
  const configBase =
    env.XDG_CONFIG_HOME && isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : join(home, '.config')
  const configDir = join(configBase, 'deskset')
  const override = env.DESKSET_LAYOUT
  const layoutFile = override ? resolve(expandHome(override, home)) : join(configDir, 'layout.json')
  return { home, configDir, layoutFile }
}

function expandHome(p: string, home: string): string {
  if (p === '~') return home
  return p.startsWith('~/') ? join(home, p.slice(2)) : p
}

/** Replaces the HOME prefix with `~` for user-facing output. */
export function tildify(p: string, home: string): string {
  if (p === home) return '~'
  return p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p
}

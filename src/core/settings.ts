// The Mission Control settings deskset needs (ADR-0001), in `com.apple.dock`, on by default (an absent key means
// on) and required off:
// - `mru-spaces`: macOS reorders Desktops by recent use, so "Desktop N" would not stay the same Desktop.
// "Switch to a Space with open windows for the application" (`workspaces-auto-swoosh`) is not on the list: Apply
// opens only apps without windows elsewhere and new browser windows, which land on the current Desktop either way,
// and people rely on it to reach an app from the menu bar.
import type { CommandRunner } from './types.ts'

const DOMAIN = 'com.apple.dock'

export interface DockSetting {
  /** Finding id suffix: `settings.<id>`. */
  id: 'mru-spaces'
  key: string
  /** Shown when the setting is on. */
  problem: string
  /** Shown when the setting is off. */
  ok: string
}

export const DOCK_SETTINGS: readonly DockSetting[] = [
  {
    id: 'mru-spaces',
    key: 'mru-spaces',
    problem:
      '"Automatically rearrange Spaces based on most recent use" is on; Desktops change order, so the layout would not match',
    ok: 'Desktops keep their order',
  },
]

/** The shell command `doctor --fix` runs for these settings, shown before it runs. */
export function fixCommand(settings: readonly DockSetting[]): string {
  return `${settings.map((s) => `defaults write ${DOMAIN} ${s.key} -bool false`).join(' && ')} && killall Dock`
}

/** True when the setting is on. An absent key means macOS's default, which is on. */
export async function readDockSetting(run: CommandRunner, setting: DockSetting): Promise<boolean> {
  const r = await run('defaults', ['read', DOMAIN, setting.key])
  if (r.code !== 0) return true
  return !['0', 'false', 'no'].includes(r.stdout.trim().toLowerCase())
}

/** Turns the settings off and restarts the Dock once so they take effect. */
export async function disableDockSettings(
  run: CommandRunner,
  settings: readonly DockSetting[],
): Promise<void> {
  if (settings.length === 0) return
  for (const s of settings) {
    const w = await run('defaults', ['write', DOMAIN, s.key, '-bool', 'false'])
    if (w.code !== 0)
      throw new Error(
        `defaults write ${DOMAIN} ${s.key} failed: ${w.stderr.trim() || `exit ${w.code}`}; run \`${fixCommand(settings)}\` by hand`,
      )
  }
  const k = await run('killall', ['Dock'])
  if (k.code !== 0)
    throw new Error(
      `the settings are off, but restarting the Dock failed: ${k.stderr.trim() || `exit ${k.code}`}; run \`killall Dock\` or log out and in`,
    )
}

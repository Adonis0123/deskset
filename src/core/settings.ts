// The Mission Control settings deskset needs (ADR-0001), in `com.apple.dock`, on by default (an absent key means
// on) and required off:
// - `mru-spaces`: macOS reorders Desktops by recent use, so "Desktop N" would not stay the same Desktop.
// "Switch to a Space with open windows for the application" (`workspaces-auto-swoosh`) is not on the list: Apply
// opens a plain app only when it has no window at all (otherwise the Placement is `misplaced` or
// `needs-new-window`), steps back to the target Desktop when an opened app (a browser) takes the Display elsewhere,
// and was tested with the setting on (spec §2). People rely on it to reach an app from the menu bar.
import type { CommandRunner, Finding } from './types.ts'

const DOMAIN = 'com.apple.dock'

export interface DockSetting {
  /** The `defaults` key in com.apple.dock, and the Finding id suffix: `settings.<id>`. */
  id: string
  /** Shown when the setting is on. */
  problem: string
  /** Shown when the setting is off. */
  ok: string
}

export const DOCK_SETTINGS: readonly DockSetting[] = [
  {
    id: 'mru-spaces',
    problem:
      '"Automatically rearrange Spaces based on most recent use" is on; Desktops change order, so the layout would not match',
    ok: 'Desktops keep their order',
  },
]

/** The shell command `doctor --fix` runs for these settings, shown before it runs. */
export function fixCommand(settings: readonly DockSetting[]): string {
  return `${settings.map((s) => `defaults write ${DOMAIN} ${s.id} -bool false`).join(' && ')} && killall Dock`
}

/**
 * What `doctor --fix` would do for these fixable Findings (from `fixableFindings`): their ids, to pass to
 * `Runtime.fixSettings`, and the command it runs, to show before it runs.
 */
export function settingsFixes(fixable: readonly Finding[]): { ids: string[]; change: string } {
  const ids = fixable.map((f) => f.id)
  return { ids, change: fixCommand(DOCK_SETTINGS.filter((s) => ids.includes(`settings.${s.id}`))) }
}

/**
 * True when the setting is on. An absent key means macOS's default, which is on. Throws when `defaults` fails for
 * any other reason, so the setting reads as unknown rather than on.
 */
export async function readDockSetting(run: CommandRunner, setting: DockSetting): Promise<boolean> {
  const r = await run('defaults', ['read', DOMAIN, setting.id])
  if (r.code === 1 && /does not exist/.test(r.stderr)) return true
  if (r.code !== 0)
    throw new Error(
      `\`defaults read ${DOMAIN} ${setting.id}\` failed: ${r.stderr.trim() || `exit ${r.code}`}`,
    )
  return !['0', 'false', 'no'].includes(r.stdout.trim().toLowerCase())
}

/** Turns the settings off and restarts the Dock once so they take effect. */
export async function disableDockSettings(
  run: CommandRunner,
  settings: readonly DockSetting[],
): Promise<void> {
  if (settings.length === 0) return
  for (const s of settings) {
    const w = await run('defaults', ['write', DOMAIN, s.id, '-bool', 'false'])
    if (w.code !== 0)
      throw new Error(
        `defaults write ${DOMAIN} ${s.id} failed: ${w.stderr.trim() || `exit ${w.code}`}; run \`${fixCommand(settings)}\` by hand`,
      )
  }
  const k = await run('killall', ['Dock'])
  if (k.code !== 0)
    throw new Error(
      `the settings are off, but restarting the Dock failed: ${k.stderr.trim() || `exit ${k.code}`}; run \`killall Dock\` or log out and in`,
    )
}

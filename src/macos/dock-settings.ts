import { DOCK_DOMAIN, type DockSetting, fixCommand } from '../core/settings.ts'
import type { CommandRunner } from '../core/types.ts'

/**
 * True when the setting is on. An absent key means macOS's default, which is on. Throws when `defaults` fails for
 * any other reason, so the setting reads as unknown rather than on.
 */
export async function readDockSetting(run: CommandRunner, setting: DockSetting): Promise<boolean> {
  const r = await run('defaults', ['read', DOCK_DOMAIN, setting.id])
  if (r.code === 1 && /does not exist/.test(r.stderr)) return true
  if (r.code !== 0)
    throw new Error(
      `\`defaults read ${DOCK_DOMAIN} ${setting.id}\` failed: ${r.stderr.trim() || `exit ${r.code}`}`,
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
    const w = await run('defaults', ['write', DOCK_DOMAIN, s.id, '-bool', 'false'])
    if (w.code !== 0)
      throw new Error(
        `defaults write ${DOCK_DOMAIN} ${s.id} failed: ${w.stderr.trim() || `exit ${w.code}`}; run \`${fixCommand(settings)}\` by hand`,
      )
  }
  const k = await run('killall', ['Dock'])
  if (k.code !== 0)
    throw new Error(
      `the settings are off, but restarting the Dock failed: ${k.stderr.trim() || `exit ${k.code}`}; run \`killall Dock\` or log out and in`,
    )
}

// Doctor: everything deskset needs, as Findings (spec §5). Reads only; `--fix` lives in the CLI and runtime.
import { type LayoutRead, layoutErrorMessage } from './layout.ts'
import { DOCK_SETTINGS, type DockSetting, fixCommand } from './settings.ts'
import type {
  DeskState,
  Finding,
  FindingLevel,
  HammerspoonProbe,
  InstallProbe,
  InstallState,
} from './types.ts'

export type { HammerspoonProbe, InstallProbe, InstallState }

export interface DoctorInput {
  layout: LayoutRead
  hammerspoon: HammerspoonProbe
  install: InstallProbe
  readState: () => Promise<DeskState>
  /** True when the Mission Control setting is on (deskset needs it off). */
  dockSetting: (setting: DockSetting) => Promise<boolean>
}

export interface DoctorReport {
  status: FindingLevel
  findings: Finding[]
}

export async function runDoctor(input: DoctorInput): Promise<DoctorReport> {
  const findings: Finding[] = []
  const hsReady = await checkHammerspoon(input.hammerspoon, findings)

  const { layout } = input
  if (layout.status === 'missing')
    findings.push({
      level: 'warn',
      id: 'layout',
      message: `no layout at ${layout.path} yet`,
      fix: 'run `deskset snapshot` to write one from the current desk',
    })
  else if (layout.status === 'invalid')
    findings.push({
      level: 'fail',
      id: 'layout',
      message: layoutErrorMessage(layout.path, layout.errors),
      fix: 'fix the fields listed, or run `deskset snapshot` to rewrite the file',
    })
  else findings.push({ level: 'ok', id: 'layout', message: `layout ${layout.path} is valid` })

  if (layout.status === 'ok' && hsReady) {
    let state: DeskState | undefined
    try {
      state = await input.readState()
    } catch (err) {
      findings.push({
        level: 'warn',
        id: 'displays',
        message: `could not read the Displays: ${err instanceof Error ? err.message : String(err)}`,
        fix: 'reload the Hammerspoon config, then run `deskset doctor` again',
      })
    }
    if (state) {
      const live = new Map(state.displays.map((d) => [d.uuid, d]))
      for (const spec of layout.layout.displays) {
        const d = live.get(spec.uuid)
        if (!d) {
          findings.push({
            level: 'warn',
            id: `display.${spec.uuid}`,
            message: `Display ${spec.name} (${spec.uuid}) is not connected; Apply skips its Placements`,
            fix: 'connect the Display, or remove it from the layout',
          })
          continue
        }
        const need = spec.desktops.length
        const have = d.desktops.length
        if (have < need)
          findings.push({
            level: 'warn',
            id: `display.${spec.uuid}.desktops`,
            message: `Display ${spec.name} has ${have} Desktop${have === 1 ? '' : 's'}, the layout needs ${need}`,
            fix: `add ${need - have} in Mission Control (Ctrl+↑, then + at the top right of ${spec.name}); deskset does not create Desktops`,
          })
        else
          findings.push({
            level: 'ok',
            id: `display.${spec.uuid}`,
            message: `Display ${spec.name} is connected with ${have} Desktop${have === 1 ? '' : 's'}`,
          })
      }
    }
  }

  for (const setting of DOCK_SETTINGS) {
    const id = `settings.${setting.id}`
    let on: boolean
    try {
      on = await input.dockSetting(setting)
    } catch (err) {
      findings.push({
        level: 'warn',
        id,
        message: `could not read the Mission Control setting ${setting.key}: ${err instanceof Error ? err.message : String(err)}`,
        fix: 'check it by hand: System Settings > Desktop & Dock > Mission Control',
      })
      continue
    }
    if (on)
      findings.push({
        level: 'fail',
        id,
        message: setting.problem,
        fix: `run \`deskset doctor --fix --yes\` (runs \`${fixCommand([setting])}\`)`,
        fixable: true,
      })
    else findings.push({ level: 'ok', id, message: setting.ok })
  }

  const install = input.install
  for (const [id, what, read] of [
    ['install.init-lua', '~/.hammerspoon/init.lua (hotkey Ctrl+Opt+Cmd+D)', () => install.initLua()],
    ['install.launch-agent', 'the login LaunchAgent', () => install.launchAgent()],
  ] as const) {
    const state = await read()
    findings.push(installFinding(id, what, state))
  }

  return { status: worst(findings), findings }
}

async function checkHammerspoon(hs: HammerspoonProbe, findings: Finding[]): Promise<boolean> {
  const fail = (id: string, message: string, fix: string) => {
    findings.push({ level: 'fail', id, message, fix })
    return false
  }
  if (!hs.installed())
    return fail(
      'hammerspoon.installed',
      'Hammerspoon is not installed; deskset uses it to read and switch Desktops',
      'install it (`brew install --cask hammerspoon` or https://www.hammerspoon.org), then run `deskset install`',
    )
  if (!hs.running())
    return fail(
      'hammerspoon.running',
      'Hammerspoon is not running',
      'open Hammerspoon and turn on "Launch at login"',
    )
  if (!(await hs.ipc()))
    return fail(
      'hammerspoon.ipc',
      'Hammerspoon does not answer `hs -c` or has not loaded deskset',
      'run `deskset install`, then choose Reload Config in the Hammerspoon menu',
    )
  if (!(await hs.accessibility()))
    return fail(
      'hammerspoon.accessibility',
      'Hammerspoon has no Accessibility permission, so it cannot switch Desktops or resize windows',
      'turn on Hammerspoon in System Settings > Privacy & Security > Accessibility',
    )
  findings.push({
    level: 'ok',
    id: 'hammerspoon',
    message: 'Hammerspoon is running with IPC and Accessibility',
  })
  return true
}

function installFinding(id: string, what: string, state: InstallState): Finding {
  switch (state) {
    case 'installed':
      return { level: 'ok', id, message: `${what} is installed` }
    case 'missing':
      return { level: 'warn', id, message: `${what} is not installed`, fix: 'run `deskset install`' }
    case 'outdated':
      return {
        level: 'warn',
        id,
        message: `${what} was written by an older deskset`,
        fix: 'run `deskset install` to update it',
      }
    case 'unmarked':
      return {
        level: 'warn',
        id,
        message: `${what} exists but was not written by deskset, so \`deskset install\` leaves it alone`,
        fix: 'move the file aside and run `deskset install`, then copy your own lines back in',
      }
  }
}

function worst(findings: readonly Finding[]): FindingLevel {
  if (findings.some((f) => f.level === 'fail')) return 'fail'
  return findings.some((f) => f.level === 'warn') ? 'warn' : 'ok'
}

export function fixableFindings(report: DoctorReport): Finding[] {
  return report.findings.filter((f) => f.fixable && f.level !== 'ok')
}

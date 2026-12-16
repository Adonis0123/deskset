// Doctor: everything deskset needs, as Findings (spec §5, ADR-0006). Reads only; `--fix` lives in the CLI and
// runtime. Independent probes run concurrently while preserving the canonical finding order.
import { type LayoutRead, layoutProblems } from './layout.ts'
import { DOCK_SETTINGS, type DockSetting, fixCommand } from './settings.ts'
import type {
  DeskState,
  Finding,
  FindingLevel,
  HammerspoonProbe,
  InstallProbe,
  InstallState,
} from './types.ts'

export interface DoctorInput {
  layout: LayoutRead
  hammerspoon?: HammerspoonProbe
  install?: InstallProbe
  atLogin?: boolean
  hotkey?: boolean
  syncDesktops?: boolean
  readState: () => Promise<DeskState>
  /** True when the Mission Control setting is on (deskset needs it off). */
  dockSetting?: (setting: DockSetting) => Promise<boolean>
}

export interface DoctorReport {
  status: FindingLevel
  findings: Finding[]
}

export async function runDoctor(input: DoctorInput): Promise<DoctorReport> {
  const [hsFindings, layoutAndDisplays, settingFindings, installFindings] = await Promise.all([
    input.hammerspoon ? checkHammerspoon(input.hammerspoon, input.atLogin) : [],
    checkLayoutAndDisplays(input.layout, input.readState, input.syncDesktops),
    input.dockSetting ? checkSettings(input.dockSetting) : [],
    input.install ? checkInstall(input.install, input.hotkey, input.atLogin) : [],
  ])
  const findings = [...hsFindings, ...layoutAndDisplays, ...settingFindings, ...installFindings]
  return { status: worst(findings), findings }
}

async function checkLayoutAndDisplays(
  layout: LayoutRead,
  readState: () => Promise<DeskState>,
  syncDesktops = true,
): Promise<Finding[]> {
  const findings: Finding[] = []
  if (layout.status === 'missing') {
    findings.push({
      level: 'warn',
      id: 'layout',
      message: `no layout at ${layout.path} yet`,
      fix: 'run `deskset snapshot` to write one from the current desk',
    })
    return findings
  }
  if (layout.status === 'invalid') {
    findings.push({
      level: 'fail',
      id: 'layout',
      message: layoutProblems(layout.path, layout.errors),
      fix: 'fix the fields listed, or run `deskset snapshot` to rewrite the file',
    })
    return findings
  }
  findings.push({ level: 'ok', id: 'layout', message: `layout ${layout.path} is valid` })

  // The Displays are read natively, so they are checked even when Hammerspoon is not ready.
  let state: DeskState | undefined
  try {
    state = await readState()
  } catch (err) {
    findings.push({
      level: 'warn',
      id: 'displays',
      message: `could not read the Displays: ${message(err)}`,
      fix: 'run `deskset doctor` again; if it keeps failing, run `deskset status` for the full error',
    })
  }
  if (state) {
    const live = new Map(state.displays.map((d) => [d.uuid, d]))
    for (const spec of layout.layout.displays) {
      const d = live.get(spec.uuid)
      if (!d) {
        // Not connected is normal for a laptop moved between desks (ADR-0005): ok, not a warning.
        const n = spec.desktops.length
        findings.push({
          level: 'ok',
          id: `display.${spec.uuid}`,
          message: `Display ${spec.name} is not connected; its ${n} Desktop${n === 1 ? '' : 's'} wait in the layout until it is`,
          fix: `if it is gone for good, run \`deskset forget --display ${spec.uuid}\` to remove it from the layout`,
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
          fix: !syncDesktops
            ? 'add the missing Desktops manually in Mission Control, or run `deskset snapshot` to keep the current count'
            : 'run `deskset apply`, which adds the missing Desktops in Mission Control',
        })
      else if (have > need)
        findings.push({
          level: 'warn',
          id: `display.${spec.uuid}.desktops`,
          message: `Display ${spec.name} has ${have} Desktops, the layout needs ${need}`,
          fix: !syncDesktops
            ? 'remove unused Desktops manually in Mission Control, or run `deskset snapshot` to keep the current count'
            : 'run `deskset apply`, which removes the extra Desktops at the end while they are empty; move or close the windows on any you want gone, or run `deskset snapshot` to keep them in the layout',
        })
      else
        findings.push({
          level: 'ok',
          id: `display.${spec.uuid}`,
          message: `Display ${spec.name} is connected with ${have} Desktop${have === 1 ? '' : 's'}`,
        })
    }
    const known = new Set(layout.layout.displays.map((d) => d.uuid))
    for (const d of state.displays.filter((x) => !known.has(x.uuid)))
      findings.push({
        level: 'warn',
        id: `display.${d.uuid}.new`,
        message: `Display ${d.name} is connected but not in the layout; Apply leaves it alone`,
        fix: `run \`deskset snapshot --display "${d.name}"\` to add it with its Desktops and apps, then \`--yes\` to write it`,
      })
  }
  return findings
}

async function checkSettings(dockSetting: (setting: DockSetting) => Promise<boolean>): Promise<Finding[]> {
  return Promise.all(
    DOCK_SETTINGS.map(async (setting): Promise<Finding> => {
      const id = `settings.${setting.id}`
      let on: boolean
      try {
        on = await dockSetting(setting)
      } catch (err) {
        return {
          level: 'warn',
          id,
          message: `could not read the Mission Control setting ${setting.id}: ${message(err)}`,
          fix: 'check it by hand: System Settings > Desktop & Dock > Mission Control, "Automatically rearrange Spaces based on most recent use" must be off; then run `deskset doctor` again',
        }
      }
      if (on)
        return {
          level: 'fail',
          id,
          message: setting.problem,
          fix: `run \`deskset doctor --fix --yes\` (runs \`${fixCommand([setting])}\`)`,
          fixable: true,
        }
      return { level: 'ok', id, message: setting.ok }
    }),
  )
}

async function checkInstall(install: InstallProbe, hotkey = true, atLogin = true): Promise<Finding[]> {
  const entries = [
    [
      'install.init-lua',
      hotkey ? '~/.hammerspoon/init.lua (hotkey Ctrl+Opt+Cmd+D)' : '~/.hammerspoon/init.lua (IPC)',
      () => install.initLua(),
    ],
    ['install.launch-agent', 'the login LaunchAgent', () => install.launchAgent()],
  ] as const
  return Promise.all(
    entries
      .filter(([id]) => atLogin || id !== 'install.launch-agent')
      .map(async ([id, what, read]): Promise<Finding> => {
        try {
          return installFinding(id, what, await read())
        } catch (err) {
          return {
            level: 'warn',
            id,
            message: `could not check ${what}: ${message(err)}`,
            fix: 'check that the file is readable, then run `deskset install`',
          }
        }
      }),
  )
}

async function checkHammerspoon(hs: HammerspoonProbe, atLogin = true): Promise<Finding[]> {
  const startAdvice = atLogin ? 'open Hammerspoon and turn on "Launch at login"' : 'open Hammerspoon'
  const fail = (id: string, message: string, fix: string): Finding[] => [{ level: 'fail', id, message, fix }]
  /** A probe that throws counts as a `no`, with the error added to the message. */
  const check = async (probe: () => Promise<boolean>): Promise<{ ok: boolean; why: string }> => {
    try {
      return { ok: await probe(), why: '' }
    } catch (err) {
      return { ok: false, why: ` (${message(err)})` }
    }
  }
  if (!hs.installed())
    return fail(
      'hammerspoon.installed',
      'Hammerspoon is not installed. Install it to switch Desktops and position windows',
      'install it (`brew install --cask hammerspoon` or https://www.hammerspoon.org), then run `deskset install`',
    )
  if (hs.check) {
    let combined: { running: boolean; ipc: boolean; accessibility: boolean; error?: string }
    try {
      combined = await hs.check()
    } catch (err) {
      return fail(
        'hammerspoon.ipc',
        `Hammerspoon does not answer \`hs -c\` or has not loaded deskset (${message(err)})`,
        'run `deskset install`, then choose Reload Config in the Hammerspoon menu',
      )
    }
    if (!combined.running) return fail('hammerspoon.running', 'Hammerspoon is not running', startAdvice)
    if (!combined.ipc)
      return fail(
        'hammerspoon.ipc',
        combined.error
          ? `Hammerspoon does not answer \`hs -c\` or has not loaded deskset (${combined.error})`
          : 'Hammerspoon does not answer `hs -c` or has not loaded deskset',
        'run `deskset install`, then choose Reload Config in the Hammerspoon menu',
      )
    if (!combined.accessibility)
      return fail(
        'hammerspoon.accessibility',
        combined.error
          ? `could not check Hammerspoon's Accessibility permission (${combined.error})`
          : 'Hammerspoon has no Accessibility permission, so it cannot switch Desktops or resize windows',
        'turn on Hammerspoon in System Settings > Privacy & Security > Accessibility, then run `deskset doctor` again',
      )
    return [
      {
        level: 'ok',
        id: 'hammerspoon',
        message: 'Hammerspoon is running with IPC and Accessibility',
      },
    ]
  }
  if (!hs.running()) return fail('hammerspoon.running', 'Hammerspoon is not running', startAdvice)
  const ipc = await check(() => hs.ipc())
  if (!ipc.ok)
    return fail(
      'hammerspoon.ipc',
      `Hammerspoon does not answer \`hs -c\` or has not loaded deskset${ipc.why}`,
      'run `deskset install`, then choose Reload Config in the Hammerspoon menu',
    )
  const ax = await check(() => hs.accessibility())
  if (!ax.ok)
    return fail(
      'hammerspoon.accessibility',
      ax.why
        ? `could not check Hammerspoon's Accessibility permission${ax.why}`
        : 'Hammerspoon has no Accessibility permission, so it cannot switch Desktops or resize windows',
      'turn on Hammerspoon in System Settings > Privacy & Security > Accessibility, then run `deskset doctor` again',
    )
  return [
    {
      level: 'ok',
      id: 'hammerspoon',
      message: 'Hammerspoon is running with IPC and Accessibility',
    },
  ]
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

const message = (err: unknown) => (err instanceof Error ? err.message : String(err))

export function fixableFindings(report: DoctorReport): Finding[] {
  return report.findings.filter((f) => f.fixable && f.level !== 'ok')
}

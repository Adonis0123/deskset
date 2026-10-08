// Human output: one line per Desktop with each Placement and its status.
import type { DoctorReport } from '../core/doctor.ts'
import { countStatuses, placementLabel } from '../core/plan.ts'
import type { DisplayResult, Finding, PlacementResult } from '../core/types.ts'

/** Colors for one output stream: on only when that stream is a terminal and NO_COLOR is unset. */
function palette(stream: () => { isTTY?: boolean }) {
  const paint = (code: number) => (s: string) =>
    !process.env.NO_COLOR && stream().isTTY ? `\x1b[${code}m${s}\x1b[0m` : s
  return {
    dim: paint(2),
    bold: paint(1),
    red: paint(31),
    green: paint(32),
    yellow: paint(33),
    cyan: paint(36),
  }
}

/** For text written to stdout. */
export const c = palette(() => process.stdout)
/** For text written to stderr. */
export const cErr = palette(() => process.stderr)

function statusText(p: PlacementResult<string>): string {
  switch (p.status) {
    case 'ok':
      return c.green('✓')
    case 'opened':
      return c.green('opened')
    case 'open':
      return c.cyan('to open')
    case 'misplaced':
      return c.yellow(
        p.foundOn ? `on ${p.foundOn.displayName} Desktop ${p.foundOn.desktop}` : 'on another Desktop',
      )
    case 'needs-new-window':
      return c.yellow('open another window by hand')
    case 'display-missing':
      return c.dim('skipped')
    case 'desktop-missing':
      return c.yellow('no Desktop')
    case 'timeout':
      return c.red('timed out')
    default:
      return c.red(p.status)
  }
}

export function deskLines(displays: readonly DisplayResult<string>[]): string[] {
  const lines: string[] = []
  for (const d of displays) {
    const head = d.connected
      ? `${c.bold(d.name)} ${c.dim(`${d.desktopsFound} Desktop${d.desktopsFound === 1 ? '' : 's'}`)}`
      : `${c.bold(d.name)} ${c.yellow('not connected; its Placements are skipped')}`
    lines.push(head)
    for (const desk of d.desktops) {
      const items = desk.placements.map((p) => `${placementLabel(p.placement)} ${statusText(p)}`)
      lines.push(`  Desktop ${desk.index}: ${items.length ? items.join(', ') : c.dim('(empty)')}`)
      for (const p of desk.placements)
        if (p.error) lines.push(`    ${c.dim(`${placementLabel(p.placement)}: ${p.error}`)}`)
    }
  }
  return lines
}

export function planSummary(displays: readonly DisplayResult<string>[]): string {
  const n = countStatuses(displays) as Record<string, number | undefined>
  const parts = [
    n.open && `${n.open} to open`,
    n.misplaced && `${n.misplaced} on another Desktop (left where they are)`,
    n['needs-new-window'] &&
      `${n['needs-new-window']} to open by hand (the app's windows serve other Placements; open another one on that Desktop, for example with ⌘N)`,
    n['desktop-missing'] && `${n['desktop-missing']} without a Desktop (add Desktops in Mission Control)`,
    n['display-missing'] && `${n['display-missing']} on a Display that is not connected`,
  ].filter(Boolean)
  if (parts.length === 0) return 'The desk matches the layout.'
  return `${parts.join(', ')}.${n.open ? ' Run `deskset apply` to open what is missing.' : ''}`
}

const MARK: Record<Finding['level'], string> = { ok: '✓', warn: '!', fail: '✗' }

export function doctorLines(report: DoctorReport): string[] {
  const lines: string[] = []
  for (const f of report.findings) {
    const color = f.level === 'ok' ? c.green : f.level === 'warn' ? c.yellow : c.red
    lines.push(`${color(MARK[f.level])} ${f.message.split('\n').join('\n  ')}`)
    if (f.fix && f.level !== 'ok') lines.push(`  ${c.dim(`→ ${f.fix}`)}`)
  }
  return lines
}

// Snapshot: DeskState → Layout, and the human-readable difference between two Layouts (spec §2).
import { BROWSERS } from './browsers.ts'
import { placementLabel } from './plan.ts'
import type { DeskState, DisplaySpec, Layout, Placement } from './types.ts'

export { BROWSERS }

// Browsers get one Placement per window (with its URL when known); other apps one per Desktop.

export function snapshot(state: DeskState, ignore: readonly string[] = []): Layout {
  return {
    schemaVersion: 1,
    displays: state.displays.map((d) => ({
      uuid: d.uuid,
      name: d.name,
      desktops: d.desktops.map((desk) => {
        const placements: Placement[] = []
        const seen = new Set<string>()
        for (const w of desk.windows) {
          if (ignore.includes(w.app)) continue
          if (BROWSERS.includes(w.app)) {
            placements.push({ app: w.app, name: w.appName, ...(w.url ? { url: w.url } : {}) })
            continue
          }
          if (seen.has(w.app)) continue
          seen.add(w.app)
          placements.push({ app: w.app, name: w.appName })
        }
        return { placements }
      }),
    })),
    ignore: [...ignore],
  }
}

const key = (p: Placement) => [p.app, p.url ?? '', p.path ?? ''].join('\0')

/** Lines such as `+ Studio Display · Desktop 2: Slack`; empty when the Layouts place the same things. */
export function diff(old: Layout, next: Layout): string[] {
  const lines: string[] = []
  const oldBy = new Map(old.displays.map((d) => [d.uuid, d]))
  const nextBy = new Map(next.displays.map((d) => [d.uuid, d]))
  for (const d of old.displays)
    if (!nextBy.has(d.uuid)) lines.push(`- Display ${d.name} (${d.uuid}) with ${count(d.desktops.length)}`)
  for (const d of next.displays) {
    const before = oldBy.get(d.uuid)
    if (!before) {
      lines.push(`+ Display ${d.name} (${d.uuid}) with ${count(d.desktops.length)}`)
      lines.push(...placementLines('+', d))
      continue
    }
    if (before.name !== d.name) lines.push(`~ Display ${before.name} renamed to ${d.name}`)
    if (before.desktops.length !== d.desktops.length)
      lines.push(`~ ${d.name}: ${count(before.desktops.length)} → ${count(d.desktops.length)}`)
    const n = Math.max(before.desktops.length, d.desktops.length)
    for (let i = 0; i < n; i++) {
      const was = before.desktops[i]?.placements ?? []
      const now = d.desktops[i]?.placements ?? []
      const where = `${d.name} · Desktop ${i + 1}`
      for (const p of minus(was, now)) lines.push(`- ${where}: ${placementLabel(p)}`)
      for (const p of minus(now, was)) lines.push(`+ ${where}: ${placementLabel(p)}`)
    }
  }
  return lines
}

function placementLines(sign: '+' | '-', d: DisplaySpec): string[] {
  return d.desktops.flatMap((desk, i) =>
    desk.placements.map((p) => `${sign} ${d.name} · Desktop ${i + 1}: ${placementLabel(p)}`),
  )
}

/** Multiset difference a − b by app, URL and path. */
function minus(a: readonly Placement[], b: readonly Placement[]): Placement[] {
  const left = new Map<string, number>()
  for (const p of b) left.set(key(p), (left.get(key(p)) ?? 0) + 1)
  return a.filter((p) => {
    const n = left.get(key(p)) ?? 0
    if (n === 0) return true
    left.set(key(p), n - 1)
    return false
  })
}

const count = (n: number) => `${n} Desktop${n === 1 ? '' : 's'}`

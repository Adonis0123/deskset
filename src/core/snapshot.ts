// Snapshot: DeskState → Layout, and the human-readable difference between two Layouts (spec §2).
import { BROWSERS } from './browsers.ts'
import { UserError } from './errors.ts'
import { placementLabel } from './plan.ts'
import type { DeskState, DisplaySpec, Layout, Placement } from './types.ts'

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

/**
 * Which connected Displays a Snapshot rewrites: every one, only the New Displays (connected, not in the Layout), or
 * one Display by UUID. Displays outside the scope, and every Display that is not connected, keep their Layout entry.
 */
export type SnapshotScope = { kind: 'all' } | { kind: 'new' } | { kind: 'display'; uuid: string }

/** The Layout after a Snapshot of `scope`: changed Displays stay in place, added ones go at the end (ADR-0005). */
export function mergeSnapshot(
  old: Layout | undefined,
  state: DeskState,
  ignore: readonly string[],
  scope: SnapshotScope,
): Layout {
  const known = new Set(old?.displays.map((d) => d.uuid) ?? [])
  const inScope = (uuid: string) =>
    scope.kind === 'all' ? true : scope.kind === 'new' ? !known.has(uuid) : scope.uuid === uuid
  const fresh = snapshot(state, ignore).displays.filter((d) => inScope(d.uuid))
  const byUuid = new Map(fresh.map((d) => [d.uuid, d]))
  const kept = (old?.displays ?? []).map((d) => byUuid.get(d.uuid) ?? d)
  const added = fresh.filter((d) => !known.has(d.uuid))
  return { schemaVersion: 1, displays: [...kept, ...added], ignore: [...ignore] }
}

/** Connected Displays not in the Layout. */
export function newDisplays(layout: Layout, state: DeskState): DeskState['displays'] {
  const known = new Set(layout.displays.map((d) => d.uuid))
  return state.displays.filter((d) => !known.has(d.uuid))
}

/** The Layout without one Display. */
export function forgetDisplay(layout: Layout, uuid: string): Layout {
  return { ...layout, displays: layout.displays.filter((d) => d.uuid !== uuid) }
}

/**
 * Finds a Display by UUID, else by the name macOS gives it (case does not matter). Two Displays of one model share a
 * name, so a name that matches several is refused and the UUIDs are listed.
 */
export function findDisplay<D extends { uuid: string; name: string }>(
  displays: readonly D[],
  query: string,
  where: string,
): D {
  const byUuid = displays.find((d) => d.uuid.toLowerCase() === query.toLowerCase())
  if (byUuid) return byUuid
  const named = displays.filter((d) => d.name.toLowerCase() === query.toLowerCase())
  if (named.length === 1) return named[0]!
  const list = (ds: readonly D[]) => ds.map((d) => `${d.name} (${d.uuid})`).join(', ')
  if (named.length > 1)
    throw new UserError(
      `${named.length} Displays are called ${query}: ${list(named)}; pass the UUID instead`,
      {
        code: 'display-ambiguous',
      },
    )
  throw new UserError(
    displays.length
      ? `no Display ${query} ${where}; use one of: ${list(displays)}`
      : `no Display ${query} ${where}; run \`deskset status\` to see the Displays`,
    { code: 'display-not-found' },
  )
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
      lines.push(...addedPlacements(d))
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

function addedPlacements(d: DisplaySpec): string[] {
  return d.desktops.flatMap((desk, i) =>
    desk.placements.map((p) => `+ ${d.name} · Desktop ${i + 1}: ${placementLabel(p)}`),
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

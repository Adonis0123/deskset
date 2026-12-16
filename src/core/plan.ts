// Plan: Layout × DeskState → a status for every Placement (spec §2). Pure; never touches the desk.
import { opensNewWindow } from './browsers.ts'
import type {
  DeskDesktop,
  DeskDisplay,
  DeskWindow,
  DisplayResult,
  Layout,
  Placement,
  PlacementResult,
  PlacementStatus,
  Plan,
  WindowLocation,
} from './types.ts'

interface Located {
  window: DeskWindow
  where: WindowLocation
}

function currentDesktop(live: DeskDisplay): { currentDesktop?: number } {
  const i = live.desktops.findIndex((d) => d.spaceId === live.currentSpaceId)
  // A full-screen app's Space is current but is not a Desktop.
  return i < 0 ? {} : { currentDesktop: i + 1 }
}

/**
 * Matching rules:
 * 1. On its own Desktop a Placement is `ok` when an unclaimed window of the same app is there; several Placements
 *    of one app on one Desktop match by count. A window whose URL equals the Placement's URL is preferred.
 * 2. A window counted for one Placement never satisfies another.
 * 3. An unmatched Placement with `url`, or of a browser, is `open` (Apply always opens a new window for it).
 *    Otherwise it is `misplaced` when the app has an unclaimed window on another Desktop (that window is then
 *    claimed), and `movable` too when that is the app's only window on the desk; `needs-new-window` when the app has windows but all are claimed (`open` would only bring the
 *    app forward, not make a window); else `open`.
 * 4. Connected Displays the Layout does not name are listed in `newDisplays` and get no Placements.
 * 5. A Display that is not connected makes its Placements `display-missing`; Desktops past the ones the Display
 *    has make theirs `desktop-missing`.
 */
export function plan(
  layout: Layout,
  state: { displays: DeskDisplay[] },
  previous?: readonly DisplayResult<string>[],
): Plan {
  const byUuid = new Map(state.displays.map((d) => [d.uuid, d]))
  const claimed = new Set<number>()
  const displays: DisplayResult[] = layout.displays.map((spec) => {
    const live = byUuid.get(spec.uuid)
    return {
      uuid: spec.uuid,
      name: spec.name,
      connected: live !== undefined,
      ...(live
        ? { builtIn: live.builtIn, ...(live.frame ? { frame: live.frame } : {}), ...currentDesktop(live) }
        : {}),
      desktopsFound: live?.desktops.length ?? 0,
      desktops: spec.desktops.map((desktop, i) => {
        const liveDesktop = live?.desktops[i]
        const status: PlacementStatus = !live ? 'display-missing' : !liveDesktop ? 'desktop-missing' : 'open'
        return {
          index: i + 1,
          ...(liveDesktop ? { spaceId: liveDesktop.spaceId } : {}),
          placements: desktop.placements.map((placement) => ({ placement, status })),
        }
      }),
    }
  })

  const { onDesktop, everywhere } = indexWindows(state.displays)
  const take = (group?: WindowGroup) => {
    if (!group) return
    while (group.next < group.windows.length) {
      const candidate = group.windows[group.next++]!
      if (claimed.has(candidate.window.id)) continue
      claimed.add(candidate.window.id)
      return candidate
    }
  }

  // Pass 1: reserve exact URL matches before taking the remaining windows in front-to-back order.
  for (const [di, display] of displays.entries()) {
    const live = byUuid.get(display.uuid)
    if (!live) continue
    for (const desktop of display.desktops) {
      const here = live.desktops[desktop.index - 1]
      const groups = here && onDesktop.get(here)
      if (!groups) continue
      // A launch can restore several windows in a different stacking order. Preserve IDs already confirmed
      // for these same Placements when verifying Apply, so a sibling cannot take credit for a move.
      const prior = previous?.[di]?.desktops[desktop.index - 1]
      if (prior) {
        const hereById = new Map(here.windows.map((w) => [w.id, w.app]))
        for (const [pi, p] of desktop.placements.entries()) {
          const old = prior.placements[pi]
          if (!old || (old.status !== 'opened' && old.status !== 'moved' && old.status !== 'ok')) continue
          const id = old.windowId
          if (id === undefined || claimed.has(id) || hereById.get(id) !== p.placement.app) continue
          claimed.add(id)
          p.windowId = id
          p.status = 'ok'
        }
      }
      const claim = (p: PlacementResult, group?: WindowGroup) => {
        const hit = take(group)
        if (!hit) return
        p.status = 'ok'
        p.windowId = hit.window.id
      }
      for (const p of desktop.placements) {
        const { app, url } = p.placement
        if (url && p.status === 'open') claim(p, groups.get(app)?.byUrl?.get(url))
      }
      for (const p of desktop.placements) if (p.status === 'open') claim(p, groups.get(p.placement.app))
    }
  }

  // Pass 2: Misplaced Windows and windows to open by hand, only for Placements that do not get a new window (browsers and URLs do).
  for (const display of displays)
    for (const desktop of display.desktops)
      for (const p of desktop.placements) {
        if (p.status !== 'open' || opensNewWindow(p.placement)) continue
        const ofApp = everywhere.get(p.placement.app)
        if (!ofApp) continue
        const stray = take(ofApp)
        if (!stray) {
          p.status = 'needs-new-window'
          continue
        }
        p.status = 'misplaced'
        p.windowId = stray.window.id
        p.foundOn = { ...stray.where }
        // The Dock moves every window of the app, so only an app with this one window is moved (ADR-0002).
        if (ofApp.windows.length === 1) p.movable = true
      }

  // A missing Desktop can still have its sole candidate elsewhere. Existing Desktops get first claim.
  for (const display of displays)
    for (const desktop of display.desktops) {
      if (!display.connected || desktop.spaceId !== undefined) continue
      for (const p of desktop.placements) {
        if (opensNewWindow(p.placement)) continue
        const group = everywhere.get(p.placement.app)
        if (group?.windows.length !== 1) continue
        const candidate = take(group)
        if (candidate) p.foundOn = { ...candidate.where }
      }
    }

  // What else is open on each Desktop, so the difference from the real desk shows.
  const ignore = new Set(layout.ignore)
  for (const display of displays) {
    const live = byUuid.get(display.uuid)
    for (const desktop of display.desktops) {
      const windows = live?.desktops[desktop.index - 1]?.windows ?? []
      const placed = new Set(desktop.placements.map((p) => p.placement.app))
      const others = new Map<string, string>()
      for (const w of windows)
        if (!placed.has(w.app) && !ignore.has(w.app) && !others.has(w.app)) others.set(w.app, w.appName)
      if (others.size) desktop.others = [...others].map(([app, name]) => ({ app, name }))
    }
  }
  const known = new Set(layout.displays.map((d) => d.uuid))
  const newDisplays = state.displays
    .filter((d) => !known.has(d.uuid))
    .map((d) => ({
      uuid: d.uuid,
      name: d.name,
      builtIn: d.builtIn,
      ...(d.frame ? { frame: d.frame } : {}),
      desktopsFound: d.desktops.length,
    }))
  return { displays, newDisplays }
}

interface WindowGroup {
  windows: Located[]
  next: number
  byUrl?: Map<string, WindowGroup>
}

// Each group advances independently, but the window ID is claimed globally. Keep the original count for
// Dock safety even after some of an app's windows have been claimed.
function indexWindows(displays: readonly DeskDisplay[]) {
  const everywhere = new Map<string, WindowGroup>()
  const onDesktop = new Map<DeskDesktop, Map<string, WindowGroup>>()
  const add = (groups: Map<string, WindowGroup>, key: string, entry: Located) => {
    let group = groups.get(key)
    if (!group) {
      group = { windows: [], next: 0 }
      groups.set(key, group)
    }
    group.windows.push(entry)
    return group
  }
  for (const display of displays) {
    for (const [i, desk] of display.desktops.entries()) {
      if (!desk.windows.length) continue
      const here = new Map<string, WindowGroup>()
      onDesktop.set(desk, here)
      const where = { display: display.uuid, displayName: display.name, desktop: i + 1 }
      for (const window of desk.windows) {
        const entry = { window, where }
        add(everywhere, window.app, entry)
        const group = add(here, window.app, entry)
        if (window.url) {
          group.byUrl ??= new Map()
          add(group.byUrl, window.url, entry)
        }
      }
    }
  }
  return { onDesktop, everywhere }
}

export function placementsOf<S extends string>(displays: readonly DisplayResult<S>[]): PlacementResult<S>[] {
  return displays.flatMap((d) => d.desktops.flatMap((desk) => desk.placements))
}

export function countStatuses<S extends string>(
  displays: readonly DisplayResult<S>[],
): Partial<Record<S, number>> {
  const counts: Partial<Record<S, number>> = {}
  for (const p of placementsOf(displays)) counts[p.status] = (counts[p.status] ?? 0) + 1
  return counts
}

/** A short label for a Placement: its name (or bundle id) and, for a URL, the host. */
export function placementLabel(p: Placement): string {
  const base = p.path ? `${p.name ?? p.app} ${p.path}` : (p.name ?? p.app)
  if (!p.url) return base
  try {
    return `${base} ${new URL(p.url).host || p.url}`
  } catch {
    return `${base} ${p.url}`
  }
}

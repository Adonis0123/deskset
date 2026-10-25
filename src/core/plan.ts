// Plan: Layout × DeskState → a status for every Placement (spec §2). Pure; never touches the desk.
import { opensNewWindow } from './browsers.ts'
import type {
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
export function plan(layout: Layout, state: { displays: DeskDisplay[] }): Plan {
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

  // Pass 1: windows already on their Desktop. Exact URL matches first so the right window id is reported.
  for (const display of displays) {
    const live = byUuid.get(display.uuid)
    if (!live) continue
    for (const desktop of display.desktops) {
      const windows = live.desktops[desktop.index - 1]?.windows
      if (!windows) continue
      const claim = (p: PlacementResult, accept: (w: DeskWindow) => boolean) => {
        const w = windows.find((x) => !claimed.has(x.id) && x.app === p.placement.app && accept(x))
        if (!w) return
        claimed.add(w.id)
        p.status = 'ok'
        p.windowId = w.id
      }
      const open = () => desktop.placements.filter((p) => p.status === 'open')
      for (const p of open()) if (p.placement.url) claim(p, (w) => w.url === p.placement.url)
      for (const p of open()) claim(p, () => true)
    }
  }

  // Pass 2: Misplaced Windows and windows to open by hand, only for Placements that do not get a new window (browsers and URLs do).
  const everywhere = locateAll(state.displays)
  for (const display of displays)
    for (const desktop of display.desktops)
      for (const p of desktop.placements) {
        if (p.status !== 'open' || opensNewWindow(p.placement)) continue
        const ofApp = everywhere.filter((x) => x.window.app === p.placement.app)
        const stray = ofApp.find((x) => !claimed.has(x.window.id))
        if (!stray) {
          if (ofApp.length > 0) p.status = 'needs-new-window'
          continue
        }
        claimed.add(stray.window.id)
        p.status = 'misplaced'
        p.windowId = stray.window.id
        p.foundOn = stray.where
        // The Dock moves every window of the app, so only an app with this one window is moved (ADR-0002).
        if (ofApp.length === 1) p.movable = true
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

function locateAll(displays: readonly DeskDisplay[]): Located[] {
  return displays.flatMap((d) =>
    d.desktops.flatMap((desk, i) =>
      desk.windows.map((window) => ({
        window,
        where: { display: d.uuid, displayName: d.name, desktop: i + 1 },
      })),
    ),
  )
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

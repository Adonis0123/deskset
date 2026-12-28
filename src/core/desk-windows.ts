// Which of the windows WindowServer lists count as windows of a Desktop (ADR-0008). Pure: native/desk-read.swift
// reports facts about each window, this decides.
import type { DeskDesktop, DeskDisplay, DeskState, DeskWindow, DisplayFrame } from './types.ts'

/** One window as native/desk-read.swift prints it. */
export interface RawWindow extends DeskWindow {
  frame: DisplayFrame
  /** Shown on its Desktop, also while another Desktop is the current one. */
  orderedIn: boolean
  /** Absent when this macOS does not answer the window query; the geometry rule then decides alone. */
  facts?: {
    /** Window id it is attached to (a sheet, a child window); 0 for none. */
    parent: number
    /** WindowServer's document tag: every normal window measured has it, Chrome's popups do not. */
    document: boolean
    /** Minimized, or its app is hidden. A closed window that its app keeps in memory is neither. */
    putAway: boolean
  }
}

export interface RawDeskState {
  /** Windows shown in full-screen Spaces, which are not Desktops. */
  elsewhere?: RawWindow[]
  displays: (Omit<DeskDisplay, 'desktops'> & {
    desktops: (Omit<DeskDesktop, 'windows'> & { windows: RawWindow[] })[]
  })[]
}

export function deskWindows(raw: RawDeskState): DeskState {
  const shown = [
    ...(raw.elsewhere ?? []),
    ...raw.displays.flatMap((d) => d.desktops.flatMap((desk) => desk.windows.filter((w) => w.orderedIn))),
  ]
  return {
    displays: raw.displays.map((d) => ({
      ...d,
      desktops: d.desktops.map((desk) => ({
        ...desk,
        windows: countedOn(desk.windows, shown).map(
          ({ frame: _frame, orderedIn: _orderedIn, facts: _facts, ...w }) => w,
        ),
      })),
    })),
  }
}

/**
 * Only a window that stays may stand for another one: a closed parent does not stand for its child, nor a larger
 * window for one inside it when it is dropped itself. So a Desktop with a shown window never looks empty, which
 * matters because Apply removes empty Desktops.
 */
function countedOn(here: readonly RawWindow[], shown: readonly RawWindow[]): RawWindow[] {
  const present = here.filter((w) => !w.facts || w.orderedIn || w.facts.putAway)
  const ids = new Set(present.map((w) => w.id))
  const unattached = present.filter((w) => !w.facts || !ids.has(w.facts.parent))
  return unattached.filter((w) => {
    if (w.facts?.document) return true
    return !insideLarger(w, w.facts || w.orderedIn ? unattached : [...unattached, ...shown])
  })
}

/**
 * Whether 80% or more of the window lies inside a larger window of the same app, as a browser's popups do. Only a
 * guess: two real windows can lie like this too, so it decides only about windows the facts leave open. Without
 * facts, a hidden popup left behind on another Desktop shows only by comparing it with the windows shown anywhere.
 */
function insideLarger(w: RawWindow, others: readonly RawWindow[]): boolean {
  const area = w.frame.width * w.frame.height
  return others.some((o) => {
    if (o.id === w.id || o.app !== w.app || o.frame.width * o.frame.height <= area) return false
    const width =
      Math.min(o.frame.x + o.frame.width, w.frame.x + w.frame.width) - Math.max(o.frame.x, w.frame.x)
    const height =
      Math.min(o.frame.y + o.frame.height, w.frame.y + w.frame.height) - Math.max(o.frame.y, w.frame.y)
    return width > 0 && height > 0 && width * height >= 0.8 * area
  })
}

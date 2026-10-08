// Browsers keep any number of windows, so a browser Placement always gets a window of its own: Apply opens a new
// window instead of reporting the browser's other windows as misplaced (spec §2).
import type { Placement } from './types.ts'

export const BROWSERS: readonly string[] = [
  'com.google.Chrome',
  'com.apple.Safari',
  'company.thebrowser.Browser',
  'com.microsoft.edgemac',
]

/** Chromium browsers accept `--new-window [url]`. */
export const CHROMIUM: readonly string[] = ['com.google.Chrome', 'com.microsoft.edgemac']

/** True when Apply opens a new window for an unmatched Placement instead of looking for one elsewhere. */
export function opensNewWindow(p: Placement): boolean {
  return p.url !== undefined || BROWSERS.includes(p.app)
}

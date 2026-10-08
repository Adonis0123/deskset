// Browsers keep any number of windows, so a browser Placement always gets a window of its own: Apply opens a new
// window instead of reporting the browser's other windows as misplaced (spec §2). Arc is not listed: how to open
// a new Arc window has not been tested, so it is treated as a plain app.
import type { Placement } from './types.ts'

export const BROWSERS: readonly string[] = ['com.google.Chrome', 'com.apple.Safari', 'com.microsoft.edgemac']

/** Chromium browsers accept `--new-window [url]`. */
export const CHROMIUM: readonly string[] = ['com.google.Chrome', 'com.microsoft.edgemac']

/** Each Chromium browser's data folder under `~/Library/Application Support`, where `Local State` names its profiles. */
export const CHROMIUM_DATA: Readonly<Record<string, string>> = {
  'com.google.Chrome': 'Google/Chrome',
  'com.microsoft.edgemac': 'Microsoft Edge',
}

/** True when Apply opens a new window for an unmatched Placement instead of looking for one elsewhere. */
export function opensNewWindow(p: Placement): boolean {
  return p.url !== undefined || BROWSERS.includes(p.app)
}

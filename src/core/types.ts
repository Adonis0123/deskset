// Shared data shapes (spec §3) and the seams the pure core depends on (spec §4).

/** One window that belongs on one Desktop. `app` is a bundle id; `name` is shown only. */
export interface Placement {
  app: string
  name?: string
  /** Browsers only: open a new window on this URL. */
  url?: string
  /** Handed to `open -a <app> <path>`. */
  path?: string
}

export interface DesktopSpec {
  placements: Placement[]
}

export interface DisplaySpec {
  /** Display UUID; this is what identifies the Display. */
  uuid: string
  /** Shown only. */
  name: string
  desktops: DesktopSpec[]
}

export interface Layout {
  schemaVersion: 1
  displays: DisplaySpec[]
  /** Bundle ids Snapshot leaves out. */
  ignore: string[]
}

export interface DeskWindow {
  id: number
  app: string
  appName: string
  title: string
  /** Browser windows only. */
  url?: string
}

/** One user Desktop; full-screen Spaces are not listed. */
export interface DeskDesktop {
  spaceId: number
  windows: DeskWindow[]
}

/** Where a Display sits in System Settings > Displays: global points, main Display's top left at 0,0, y down. */
export interface DisplayFrame {
  x: number
  y: number
  width: number
  height: number
}

export interface DeskDisplay {
  uuid: string
  name: string
  builtIn: boolean
  frame?: DisplayFrame
  currentSpaceId: number
  /** In Mission Control order: index 0 is Desktop 1. */
  desktops: DeskDesktop[]
}

export interface DeskState {
  displays: DeskDisplay[]
}

/** The atomic macOS operations Apply needs; the real one lives in src/macos. */
export interface DeskDriver {
  readState(): Promise<DeskState>
  focusDisplay(uuid: string): Promise<void>
  /** Presses Ctrl+←/→ once and waits until `currentSpaceId` changes or a timeout passes. */
  step(uuid: string, direction: 'left' | 'right'): Promise<void>
  open(placement: Placement): Promise<void>
  maximize(windowId: number): Promise<void>
  notify(title: string, body: string): Promise<void>
}

export type FindingLevel = 'ok' | 'warn' | 'fail'

export interface Finding {
  level: FindingLevel
  /** Stable id such as `settings.mru-spaces`. */
  id: string
  message: string
  /** What to do about it, in words or as a command. */
  fix?: string
  /** True when `deskset doctor --fix` can repair it. */
  fixable?: boolean
}

/**
 * What Plan says about one Placement before Apply runs. `needs-new-window`: the app has windows, but other
 * Placements claim all of them, and `open` would only bring the app forward; the user opens one by hand.
 */
export type PlacementStatus =
  | 'ok'
  | 'open'
  | 'misplaced'
  | 'needs-new-window'
  | 'display-missing'
  | 'desktop-missing'

/** After Apply, `open` Placements become `opened`, `timeout` or `failed`. */
export type ApplyStatus = Exclude<PlacementStatus, 'open'> | 'opened' | 'timeout' | 'failed'

export interface WindowLocation {
  display: string
  displayName: string
  /** 1-based Desktop number on that Display. */
  desktop: number
}

export interface PlacementResult<S extends string = PlacementStatus> {
  placement: Placement
  status: S
  /** The window that satisfies the Placement (`ok`, `opened`) or sits elsewhere (`misplaced`). */
  windowId?: number
  /** Where the Misplaced Window is. */
  foundOn?: WindowLocation
  /** Why `failed` or `timeout`, or a note on an `opened` window that could not be resized. */
  error?: string
}

export interface DesktopResult<S extends string = PlacementStatus> {
  /** 1-based Desktop number on its Display. */
  index: number
  /** Absent when the Display is missing or has fewer Desktops. */
  spaceId?: number
  placements: PlacementResult<S>[]
  /** Apps with a window on this Desktop that no Placement of this Desktop names; omitted when none. */
  others?: { app: string; name: string }[]
}

export interface DisplayResult<S extends string = PlacementStatus> {
  uuid: string
  name: string
  connected: boolean
  /** Whether it is the Mac's own screen; connected Displays only. Shown only. */
  builtIn?: boolean
  /** Where it sits in the Displays arrangement; connected Displays only. Shown only. */
  frame?: DisplayFrame
  /** 1-based number of the Desktop the Display shows now; connected Displays only. Shown only. */
  currentDesktop?: number
  /** Desktops the Display has now; 0 when not connected. */
  desktopsFound: number
  desktops: DesktopResult<S>[]
}

export interface Plan {
  displays: DisplayResult<PlacementStatus>[]
}

export interface ApplyResult {
  displays: DisplayResult<ApplyStatus>[]
  /** False when a Display could not be switched back to the Desktop it started on. */
  returnedToStart: boolean
  summary: string
}

export interface CommandResult {
  code: number
  stdout: string
  stderr: string
}

/** Runs a program without a shell; never throws for a non-zero exit. */
export type CommandRunner = (cmd: string, args: readonly string[]) => Promise<CommandResult>

export interface Clock {
  now(): number
  sleep(ms: number): Promise<void>
}

/** Implemented in src/macos. */
export interface HammerspoonProbe {
  installed(): boolean
  running(): boolean
  /** True when `hs -c` reaches Hammerspoon and deskset.lua is loaded. */
  ipc(): Promise<boolean>
  accessibility(): Promise<boolean>
}

/**
 * `installed`: written by deskset and current. `outdated`: written by deskset, older content. `unmarked`: the file
 * exists without deskset's marker, so `deskset install` will not touch it.
 */
export type InstallState = 'installed' | 'missing' | 'outdated' | 'unmarked'

/** Implemented in src/macos. */
export interface InstallProbe {
  /** `~/.hammerspoon/init.lua` (hotkey and IPC). */
  initLua(): Promise<InstallState>
  /** The LaunchAgent that runs `deskset apply --at-login`. */
  launchAgent(): Promise<InstallState>
}

export interface InstallChange {
  /** The file, with HOME shown as `~`. */
  path: string
  action: 'create' | 'update' | 'remove' | 'unchanged'
}

/** What `deskset install` / `uninstall` did, or would do without `--yes`. */
export interface InstallResult {
  applied: boolean
  changes: InstallChange[]
  /** Whether Hammerspoon reloaded its config after init.lua changed; absent when init.lua did not change. */
  reloaded?: boolean
}

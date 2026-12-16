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
  step(uuid: string, direction: 'left' | 'right', currentSpaceId?: number): Promise<void>
  open(placement: Placement): Promise<void>
  maximize(windowId: number): Promise<void>
  /**
   * Fits a visible window to `displayUuid`'s frame without switching Desktops (ADR-0006), used before moving a
   * newly opened single-Placement window to a non-current Space on another Display.
   */
  fitWindow?(windowId: number, displayUuid: string): Promise<void>
  /**
   * Moves a window Apply just opened from another Display's current Desktop to the current Desktop of the Display
   * `uuid`. A browser opens its new window on the Display of its last active window, not where Apply asked.
   */
  bringToDisplay(windowId: number, uuid: string): Promise<void>
  /**
   * Whether `moveWindowToSpace` is supported on this host (ADR-0006). When absent or false, Apply uses the
   * Desktop-switching path.
   */
  canMoveDirectly?(): Promise<boolean>
  /**
   * Moves a single window directly to `spaceId` without switching Desktops or touching other windows of its app
   * (ADR-0006). Throws an error with `code: 'unsupported'` when the host cannot perform bridged moves.
   */
  moveWindowToSpace?(windowId: number, spaceId: number, displayUuid: string): Promise<void>
  /**
   * Moves the window `windowId` of `app` to the Desktop the Display `uuid` shows now (ADR-0002): assigns the app to
   * it in the Dock's Assign To menu, waits for the window, then sets the assignment back to None in every case.
   * The Dock moves every window of the app, so Apply calls it only for an app with one window. A window that came
   * from another Display is positioned here without resizing it. Resolves once the window is there, with a note
   * if positioning failed. Refuses a changed target, pre-existing Dock assignment or missing Dock icon.
   */
  moveWindow(windowId: number, app: string, uuid: string, targetSpaceId?: number): Promise<string | undefined>
  /** Adds one Desktop after the Display's last in Mission Control and waits until it is there (ADR-0003). */
  addDesktop(uuid: string): Promise<void>
  /** Adds `count` Desktops in one Mission Control session (ADR-0006); returns how many were added. */
  addDesktops?(uuid: string, count: number): Promise<number>
  /**
   * Removes the Desktop `spaceId` of the Display in Mission Control and waits until it is gone (ADR-0003). Its
   * windows would go to another Desktop, so Apply calls it only for an empty Desktop past the Layout's.
   */
  removeDesktop(uuid: string, spaceId: number): Promise<void>
  /** Removes trailing empty Desktops `spaceIds` (last first) in one Mission Control session (ADR-0006). */
  removeDesktops?(uuid: string, spaceIds: readonly number[]): Promise<number>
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

/**
 * After Apply, `open` Placements become `opened`, `timeout` or `failed`, and a `movable` `misplaced` one becomes
 * `moved` (or stays `misplaced` with an `error`).
 */
export type ApplyStatus = Exclude<PlacementStatus, 'open'> | 'opened' | 'moved' | 'timeout' | 'failed'

export interface WindowLocation {
  display: string
  displayName: string
  /** 1-based Desktop number on that Display. */
  desktop: number
}

export interface PlacementResult<S extends string = PlacementStatus> {
  placement: Placement
  status: S
  /** The window that satisfies the Placement (`ok`, `opened`, `moved`) or sits elsewhere (`misplaced`). */
  windowId?: number
  /** Observed location of a Misplaced Window or the sole unused candidate for a missing Desktop. */
  foundOn?: WindowLocation
  /** `misplaced` only: its app has no other window, so Apply moves it through the Dock (ADR-0002). */
  movable?: boolean
  /** Why `failed` or `timeout`, why a `misplaced` window could not be moved, or a note on an `opened` window. */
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
  /** Apply only: Desktops it added because the Display had fewer than the Layout (ADR-0003). */
  desktopsAdded?: number
  /** Apply only: empty Desktops past the Layout's that it removed. */
  desktopsRemoved?: number
  /** Apply only: Desktops past the Layout's it left because they have windows, are shown now or could not go. */
  desktopsKept?: number
  /** Apply only: why adding or removing a Desktop stopped. */
  desktopsError?: string
  desktops: DesktopResult<S>[]
}

export interface Plan {
  displays: DisplayResult<PlacementStatus>[]
  /** New Displays: connected but not in the Layout. Apply leaves them alone; `snapshot --display` adds them. */
  newDisplays: NewDisplay[]
}

export interface NewDisplay {
  uuid: string
  /** The name macOS gives it. */
  name: string
  builtIn: boolean
  frame?: DisplayFrame
  desktopsFound: number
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
  /** Optional single-call check combining `running`, `ipc` and `accessibility` to save `pgrep` and one `hs` spawn (ADR-0006). */
  check?(): Promise<{ running: boolean; ipc: boolean; accessibility: boolean; error?: string }>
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

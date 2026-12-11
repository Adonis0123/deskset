# ADR 0006: Direct per-window Space moves, parallel launches and persistent native helpers

Date: 2026-12-10 · Status: accepted · Amends ADR-0001, ADR-0002 and ADR-0003

## Context

ADR-0001 and ADR-0002 worked around the lack of a working per-window Space move API on macOS 27.0.1 by switching every Display Desktop-by-Desktop (`Ctrl+←` all the way to Desktop 1, then `Ctrl+→`), opening each Placement sequentially, and moving single-window Misplaced Windows through the Dock's `Options > Assign To` menu. ADR-0003 opened and closed Mission Control once per Desktop added or removed.

On a real two-Display desk (7 Desktops, ~10 apps) this made `deskset apply` take 20–50 seconds:

- Each `Ctrl+←/→` step took ~1.7 s (including slide animation and settle), and returning to Desktop 1 before every target Desktop doubled or tripled the step count.
- Each Dock menu move took ~2–3.5 s and flashed menus on screen.
- Each Mission Control add/remove took ~2.5 s because Mission Control opened, settled for 1.5 s, closed and waited 0.7 s per single Desktop.
- `desk-read` spawned a fresh Swift process (~45 ms) 25–40 times per Apply and twice per Panel `/api/state` poll; `doctor` ran probes sequentially; `app-icon` spawned Swift twice per uncached icon.

On macOS 27.2.1 (26B131) with SIP enabled, `SkyLight.framework` exposes `SLSBridgedMoveWindowsToManagedSpaceOperation` executed via `SLSPerformAsynchronousBridgedWindowManagementOperation` (as adopted by `yabai` commit `3002fcf` and Hammerspoon PR `#3889`). Measured in `docs/verification/2026-12-10-skylight-bridged-move.md`, an unprivileged native helper moves an individual window to any Desktop on the same or another Display in **7–11 ms** without switching Desktops, without disturbing other windows of the same app, and with WindowServer automatically translating cross-Display bounds.

## Decision

- **Direct per-window move first, existing paths as fallback.** A small native Objective-C helper (`native/desk-move.m`, compiled on first use with `clang`) executes `SLSBridgedMoveWindowsToManagedSpaceOperation` and confirms arrival via `CGSCopySpacesForWindows`. When the driver provides `moveWindowToSpace`:
  - `movable` Misplaced Windows move directly to their target `spaceId` without switching Desktops or opening Dock menus. Because the bridged operation moves one window without modifying Dock `Assign To` preferences, it never risks erasing a user's Dock assignment; Plan's `movable` rule stays unchanged so existing status output and multi-window safety stay intact. If direct move fails or is unsupported, Apply falls back to switching Desktops and the ADR-0002 Dock move (which continues to skip apps with an existing Dock assignment).
  - Missing `open` Placements launch in parallel across distinct apps (same-app Placements still serialize to avoid URL/path swap or browser launch coalescing) on the current Desk without switching Desktops. As each new window appears, Apply fits single-Placement windows to the target Display while visible, then moves the window directly to its target `spaceId`. If direct move proves unsupported at runtime, remaining work falls back automatically to the switch-and-open path.
- **Shortest-direction Desktop stepping on the fallback path.** When `goToSpace` must switch Desktops with `Ctrl+←/→` (fallback mode or returning a drifted Display to its start Space), and both `currentSpaceId` and `target` are known Desktops in `display.desktops`, it steps directly left or right toward `target`. It falls back to the full left-to-1-then-right sweep only when a full-screen Space is involved or direct stepping does not land. Desktops that have work visit the Display's current Desktop first.
- **Batch Mission Control Desktop changes per Display.** Adding multiple missing Desktops or removing multiple trailing empty Desktops runs inside a single Mission Control open/close session per Display (`addDesktops` / `removeDesktops`), preserving ADR-0003's invariants (never remove a Desktop with windows, never remove the current Desktop, refuse when Mission Control's Space count differs).
- **Persistent native helpers and reduced polling overhead.** `desk-read`, `desk-move` and `app-icon` each support a line-oriented `--daemon` mode reused across calls and torn down cleanly on process exit or idle timeout (never blocking CLI exit). `ApplyTimings.pollMs` drops from `300 ms` to `50 ms` (backed by ~1–3 ms daemon reads); `step` and `deskset.lua` polling intervals shorten accordingly; `apply` reuses already-read `DeskState` instead of redundant reads.
- **Concurrent Doctor probes and deduplicated Panel reads.** `runDoctor` runs independent probes concurrently while preserving finding order; `HammerspoonProbe` can verify IPC and Accessibility in one `hs` call; Panel `GET /api/state` shares one layout read and one `desk-read` between Plan and Doctor.

## Consequences

- On macOS 26/27 where the bridged SkyLight symbol is available, `apply` moves misplaced windows in ~10 ms each (versus ~3 s) and launches missing apps concurrently without sweeping across every Desktop.
- Every functional contract stays identical: `schemaVersion: 1` JSON shapes, exit codes, Plan statuses, single-Placement maximize rule, never closing apps, never resizing existing windows, and returning any drifted Display to its starting Desktop.
- If a future macOS update removes or restricts the bridged SkyLight symbol, `desk-move` reports unsupported and Apply transparently falls back to the faster shortest-path switch-and-open and Dock routes.
- Compiling `native/desk-move.m` uses `clang` from the same Xcode Command Line Tools package that provides `swiftc`.

## Revisit when

Apple removes or gates `SLSPerformAsynchronousBridgedWindowManagementOperation` (the fallback handles it automatically; remove the fast path if permanently dead), or if we decide to lift ADR-0002's single-window restriction in `plan` so multi-window Misplaced Windows are also marked `movable`.

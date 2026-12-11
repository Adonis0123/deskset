# Verification: SkyLight bridged window move on macOS 27.2.1

Date: 2026-12-10 · macOS 27.2.1 (26B131) · Apple Silicon · SIP enabled · two Displays (`Built-in Retina Display` 1512×982 with 4 Desktops, `Studio Monitor` 1920×1080 at `(-210, -1080)` with 3 Desktops).

All probes used a disposable two-process test window (a separate PID owned the window; an unprivileged Objective-C binary moved it) so no real user windows or active Desktops were disturbed.

| # | Question | Result |
| --- | --- | --- |
| 1 | Does `SLSPerformAsynchronousBridgedWindowManagementOperation` + `SLSBridgedMoveWindowsToManagedSpaceOperation` exist on macOS 27.2.1? | Yes. Found in loaded `SkyLight.framework` (`__ZL54SLSPerformAsynchronousBridgedWindowManagementOperationP47SLSAsynchronousBridgedWindowManagementOperation`) and Objective-C class `SLSBridgedMoveWindowsToManagedSpaceOperation` (`initWithWindows:spaceID:`). |
| 2 | Can an unprivileged separate process move another PID's window to a non-current Desktop on the same Display with SIP enabled? | Yes. Verified via `CGSCopySpacesForWindows` in **7.0–8.9 ms**; no Desktop switched (`currentSpaceId` unchanged on every Display). |
| 3 | Can it move a window to a non-current Desktop on another Display, and what happens to its bounds? | Yes. Verified in **6.9–10.6 ms**. WindowServer automatically translated the window bounds from `Built-in` `(200, 610, 240×172)` onto `Studio Monitor` `(54, -397, 240×172)`. |
| 4 | On a two-window app, does moving window 1 leave window 2 on its original Desktop? | Yes. Window 1 moved to Space 5 and then Space 11 while window 2 remained on Space 6 throughout. |
| 5 | Does fitting a visible window to the target Display (`deskset.fit`) right before moving it to a non-current Space on that Display preserve the fitted frame? | Yes. After `deskset.fit` and bridged move to non-current Space 11 on `Studio Monitor`, the window stayed on Space 11 with bounds `(-210, -1050, 1722×1050)` inside `Studio Monitor`'s visible frame, with zero Desktop switches. |
| 6 | Read-only baseline timings on this machine before optimization | `desk-read` one-shot ~43–47 ms; `app-icon` one-shot ~54–61 ms; `hs -c` ~6 ms; `deskset status --json` (TS source) ~120 ms; `deskset doctor --json` ~170 ms. |

# Verification: which windows are really on a Desktop, macOS 27.2.1

Date: 2026-12-28 · macOS 27.2.1 (26B131) · Apple Silicon · two Displays, 7 Desktops. Read-only on the real desk; the labelled windows below belonged to a disposable test app.

## Labelled windows

`SLSWindowQueryWindows` tags for windows in a known state:

| State | Ordered in | Parent | Tags |
| --- | --- | --- | --- |
| Normal, also inside a larger window of the app | yes | 0 | `0x300000100482001` |
| Minimized | no | 0 | `0x1300000100480001` |
| App hidden (⌘H) | no | 0 | `0x300008100480001` |
| Minimized, then app hidden | no | 0 | `0x1300000100480001` |
| Closed, kept by the app | no | 0 | `0x300000100480001` |
| Closed, then app hidden | no | 0 | `0x300000100480001` |
| Child window, sheet | yes | its window | bit 0 set or not |
| Background tab of a tabbed window | no | 0 | on no Desktop |
| Borderless, unattached | yes | 0 | `0x100082001` (Accessibility: `AXUnknown`) |
| Calculator, shown | yes | 0 | `0x100480001` |
| Calculator, minimized | no | 0 | `0x1000000100480001` |
| Calculator, app hidden (⌘H) | no | 0 | `0x8100480001` |

So bit `0x1` marks a document window, `0x1000000000000000` a minimized one and `0x8000000000` one whose app is hidden. Chrome's popups have no bit `0x1` (`0x1400c0402`); other apps' borderless popups can have it.

Not covered: a minimized or hidden Chromium or Electron app, and Stage Manager.

## Real desk, before the change

Accessibility lists the windows of the Desktops shown now, which gives an independent answer.

| Desktop | Accessibility | Old rule |
| --- | --- | --- |
| Built-in 1 (shown) | 4 Chrome windows | 2 |
| Built-in 1 (shown) | none for three apps with closed or helper windows | counted |
| External 2 | not visible to Accessibility | Chrome `ok` from a hidden 1224×89 popup |

After the change the counted windows equalled Accessibility's unattached standard windows and dialogs in 83 of 83 samples over 40 s. One earlier single check listed two windows of a chat app only in Accessibility; they were gone seconds later and were not identified.

## Timing

Old and new reader run alternately, 40 cold starts and 150 daemon reads each, median: 61.5 → 61.8 ms cold, 11.1 → 12.0 ms warm; no real difference. The query itself takes 0.2–0.3 ms for 65 windows. In a new process almost all of the time is connecting to WindowServer (20–30 ms), the first `NSScreen` lookup (13–16 ms) and the window list (15 ms).

## Finding one window in Hammerspoon (ADR-0009)

A test app showed a window and then kept its main thread busy for 5 s. Both versions of `deskset.lua` positioned that window in turn:

| | `hs.window.get` | Through the owner |
| --- | --- | --- |
| No app busy, lookup only | 47–49 ms | 1 ms, plus about 5 ms for the pid |
| App busy, answering | 808 and 2479 ms, `ok` | 6 and 5 ms, `ok` |
| App busy, not answering | 1568 ms, `no-window` | 1508 ms, `no-window` |
| No such window, another app busy | 1561–1696 ms | 3 ms |

# ADR 0001: Open apps on their target Desktop instead of moving windows

Date: 2026-10-08 · Status: accepted; amended by ADR-0002 (moving single-window apps), ADR-0003 (adding and removing Desktops) and ADR-0006 (direct bridged moves, parallel launches and shortest-path stepping)

## Context

deskset rebuilds a Layout: a number of Desktops per Display and the Placements on each Desktop. The obvious design is "open everything, then move each window to its Desktop". On macOS 27 nothing does that reliably:

- Hammerspoon `hs.spaces.moveWindowToSpace` returns `true` and leaves the window where it is (Hammerspoon issues #3698 since macOS 15, #3903 on 27.0.1). macOS 27 also moved the Mission Control accessibility tree from Dock to `WindowManager`, so `hs.spaces.addSpaceToScreen` and `gotoSpace` stopped working (#3897).
- yabai can move windows and create Desktops only through its Dock scripting addition. The released version does not support macOS 27; the community patches restore window management but not Desktop operations (yabai #2800, #2822).
- AeroSpace works, but with its own virtual workspaces: Mission Control no longer shows the Desktops, and it asks to turn off "Displays have separate Spaces".
- Assigning an app to a Desktop in the Dock (`com.apple.spaces` `app-bindings`) works per app, so two Chrome windows cannot go to two Desktops.

What still works (measured on macOS 27.0.1, `docs/verification/2026-10-08-spike.md`): a new window opens on the Desktop that is current, and the "Move left/right a space" shortcuts (`Ctrl+←`, `Ctrl+→`) switch the Desktop of the Display under the mouse.

## Decision

- **Apply opens, it never moves.** For each Desktop in the Layout, Apply switches to it, opens the Placements that are missing there, and waits for their windows. A window that matches a Placement but sits on another Desktop is a Misplaced Window: Apply reports it and leaves it alone. Apply never closes an app and never removes a Desktop.
- **Desktops are switched with `Ctrl+←/→`.** Apply moves the mouse to the Display, steps left until it is on Desktop 1, then right N−1 times, and puts the mouse back. The synthetic key events carry the `fn` flag, which real arrow keys have; without it Mission Control ignores them. The "Switch to Desktop N" shortcuts stay off, so deskset does not take `Ctrl+1…7` from other apps.
- **Desktops are not created.** Nothing creates a Desktop on macOS 27. Desktops survive a restart, so Doctor counts them and tells the person to add missing ones in Mission Control.
- **Hammerspoon presses keys; a small Swift program reads.** The CLI decides what to do (pure TypeScript, tested) and calls small Lua functions through `hs -c` for key presses, filling the screen and notifications. Hammerspoon holds the Accessibility permission once, so the CLI, the hotkey and the Panel's Apply button behave the same whichever process started them. On macOS 27 Hammerspoon cannot tell which app owns a window on another Desktop, so the desk is read by `native/desk-read.swift` (public window list plus the read-only private `CGSCopyManagedDisplaySpaces` and `CGSCopySpacesForWindows`), which needs no permission at all.
- **"Automatically rearrange Spaces based on most recent use" must be off**, or macOS reorders Desktops and "Desktop 2" stops meaning the same Desktop. Doctor reports it; `doctor --fix` turns it off after confirmation.
- **"Switch to a Space with open windows for the application" stays as the person set it.** With it on, a new browser window still opens on the current Desktop, and Apply never opens an app that already has a window elsewhere. Turning it off would stop the menu bar icons of apps such as WeChat from bringing their window into view, which people rely on.

## Consequences

- Apply is visible: it switches Desktops for a few seconds and then returns to the Desktop it started on. Typing during Apply can disturb it.
- Apply is best from a fresh login, when nothing is open yet. Later runs only fill gaps.
- An app that keeps a single window (for example Orca) and is already open on the wrong Desktop stays there until the person moves it or quits it.
- Building the desk reader needs `swiftc` (Xcode Command Line Tools); it is compiled once per version into the cache directory.
- Apply moves the mouse for a moment on each Display it switches.

## Revisit when

macOS or Hammerspoon can move a window to a Desktop again (watch Hammerspoon #3903 and yabai #2800), or the `Ctrl+←/→` shortcuts stop switching Desktops.

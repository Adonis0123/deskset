# ADR 0002: Move a Misplaced Window through the Dock when its app has one window

Date: 2026-10-08 · Status: accepted · Amends ADR-0001 ("Apply opens, it never moves"); amended by ADR-0006 (direct per-window move first, Dock as fallback)

## Context

ADR-0001 left Misplaced Windows where they are because nothing could move a window between Desktops on macOS 27. That made Apply useless right after macOS reopens apps itself: after a WindowServer crash on 2026-10-08, macOS relaunched every app at once, the apps without their own window restoration (Orca, ChatGPT, WorkBuddy, Grok Bot, ego lite, UGit) all landed on the current Desktop, and the hotkey reported "6 on another Desktop" and changed nothing.

Measured on macOS 27.0.1 (26A434), two Displays, SIP on:

| Way to move a window | Result |
| --- | --- |
| `hs.spaces.moveWindowToSpace` | returns `true`, the window stays |
| `SLSSpaceSetCompatID` + `SLSSetWindowListWorkspace` (yabai's SIP-on workaround) | error codes, the window stays |
| `SLSMoveWindowsToManagedSpace` | the window stays |
| Synthetic mouse-down on the title bar, then Ctrl+→ | the Desktop changes, the window stays |
| Dock menu › Options › Assign To › "Desktop on Display N", then › None | every window of the app moves to the Desktop Display N shows; after None it stays there |

The last one works because the Dock moves the windows itself. It works per app, not per window, which is why ADR-0001 rejected app bindings for two Chrome windows on two Desktops.

## Decision

- **Apply moves a Misplaced Window when its app has exactly one window on the desk.** Plan marks such a Placement `movable`. Apply switches the Display to the target Desktop (as for opening), assigns the app to that Display's current Desktop through the Dock menu, waits until the window is there, and sets the assignment back to None. The Placement becomes `moved`.
- **Apps with more windows, or with their own Dock assignment, are left alone.** Assigning would carry every window of the app, and clearing it would erase the person's own setting (for example "All Desktops"). Their Placements stay `misplaced`, as before.
- **The Dock menu is found by position, not by its words**, so it works in any system language: the Dock item whose `AXURL` is the app's path; its last menu item with a submenu (Options; an app's own Dock items, such as ChatGPT's "More" lists, come before it); in that submenu, the section after the last separator is the header, All Desktops, one item per Display ("This Desktop" with one Display) and None. "Display N" is the N-th Display in `CGSCopyManagedDisplaySpaces` order, which is the order desk-read reports. A None item without its check mark means the app already has an assignment. A section of another shape is an error.
- **A move that does not land is reported, not retried.** The assignment is cleared in every case; the Placement stays `misplaced` with an `error`, and Apply's exit code does not change.

## Consequences

- The invariant "Apply never moves a window" becomes "Apply moves only a Misplaced Window of a single-window app, only through the Dock, and always clears the assignment again".
- Apply opens each app's Dock menu for about a second; it shows on screen.
- The "Display N" order was checked on one setup with the built-in Display as main; with another main Display the numbering is assumed, not measured. A wrong number moves the window to another Display's current Desktop; Apply then reports the move as failed.
- An app without a Dock icon (an accessory or menu bar app) cannot be moved and stays `misplaced`.

## Revisit when

macOS gives a per-window way to move windows between Desktops (then use it and drop the single-window rule), or the Dock menu changes shape.

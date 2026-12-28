# ADR 0008: Count windows by what WindowServer says about them, not by geometry

Date: 2026-12-28 · Status: accepted · Amends the reading rule in `docs/verification/2026-10-08-spike.md`

## Context

`CGWindowListCopyWindowInfo` lists popups, attached panels and closed windows next to normal ones. desk-read told them apart by geometry: a window lying 80% or more inside a larger window of the same app was a popup, everything else counted. On a real desk this was wrong both ways (`docs/verification/2026-12-28-window-facts.md`):

- Two of four normal Chrome windows on one Desktop were dropped, because they lay inside a full-size one.
- A hidden address-bar popup and the closed windows of three apps counted. Two Placements read `ok` with no window there, so Apply opened nothing for them.

A phantom window also stops an app's only real window from being `movable`, and a dropped one can make an app with two windows look like it has one, which ADR-0002's Dock fallback relies on.

## Decision

- **desk-read reports facts, `core/desk-windows.ts` decides.** Per window: frame, ordered in, parent window, WindowServer's document tag, and whether it is put away (minimized, or its app hidden). The facts come from one `SLSWindowQueryWindows` call for all windows.
- A window does not count when it is attached to a window on the same Desktop that is itself shown or put away, or when it is neither shown nor put away. Of the rest, one with the document tag counts.
- **Geometry decides only what the facts leave open:** a shown, unattached window without the document tag, and every window when the query is not available. Only a window that stays can rule out one inside it, so a Desktop with a shown window never looks empty to Apply, which removes empty Desktops.
- The SkyLight functions are looked up at run time. Without them desk-read still works, with the geometry rule.
- Minimized windows and those of a hidden app keep counting: the person put them away, they did not close them.

## Consequences

- Placements that were `ok` because of a closed window or a popup are now `open`, and Apply opens them. A Snapshot no longer records apps whose windows are all closed.
- A Desktop with only closed windows is empty, so Apply may remove it when it is past the Layout's.
- A window an app closed and shows again is new to Apply: it is moved to its Desktop and, alone there, filled to the screen.
- An unattached borderless popup can have the document tag and then counts while it is shown. That can satisfy a Placement for that moment; dropping it could make a Desktop in use look empty.
- `status --json` and the Panel keep their shape.

## Considered and not done

- Asking WindowServer per Desktop instead of listing all windows returned the same windows and saved about 3 ms per read, but changed their front-to-back order and needs another private function.
- Reading the window list and `NSScreen` at the same time made no measurable difference.

## Revisit when

A macOS update changes the tag bits, or Stage Manager (not tested) turns out to order windows out. Run the comparison in the verification note again: on the Desktops shown now, the counted windows must equal the unattached standard windows Accessibility lists.

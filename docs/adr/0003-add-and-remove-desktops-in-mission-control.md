# ADR 0003: Add missing Desktops and remove empty extra ones through Mission Control

Date: 2026-10-08 · Status: accepted · Amends ADR-0001 ("Desktops are not created"); amended by ADR-0006 (batched per-Display Mission Control session)

## Context

ADR-0001 said nothing creates or removes a Desktop on macOS 27, because Hammerspoon's `hs.spaces.addSpaceToScreen` and `removeSpace` read Mission Control from the Dock's Accessibility tree, which macOS 27 moved to `WindowManager`. Doctor then told the person to add Desktops by hand, and extra Desktops were reported as "ok". After the WindowServer crash of 2026-10-08 the built-in Display came back with a fifth, empty Desktop the layout does not have, and nothing in deskset could take it away.

Measured on macOS 27.0.1 (26A434), two Displays: while Mission Control is open, WindowManager's tree has one `AXGroup` per Display (its `AXFrame` equals the Display's full frame) holding a Spaces Bar (`AXIdentifier` `mc.spaces`) with an `mc.spaces.add` button. The list of Desktop buttons (`mc.spaces.list`) only appears while the mouse is over the top of the Display; each button has the actions `AXPress` and `AXRemoveDesktop`. Pressing `AXRemoveDesktop` on Desktop 5 of the built-in Display removed it (5 → 4 Desktops).

## Decision

- **Apply makes each connected Display's Desktop count match the Layout, before Plan.** It adds missing Desktops with the + button, so Placements on them open in the same run. It removes Desktops past the Layout's from the last one back while they are empty and not the Desktop shown now; the first one with windows stops the removal and the rest are kept and reported. Removing a Desktop with windows would push them onto another Desktop, which is not Apply's call.
- **Removal refuses when Mission Control lists another number of Spaces than desk-read reports** (a full-screen app has a Space of its own in the bar), instead of guessing which button is which Desktop.
- **Mission Control is opened with `open -a "Mission Control"` and closed with Escape** only while WindowManager shows it, so Escape never reaches another app. The mouse goes to the top of the Display to show the Desktop list and back afterwards.
- **A failure stops that Display's Desktop changes only**; it is reported (`desktopsError`) and the Placements on missing Desktops stay `desktop-missing`.
- Doctor warns about too few and too many Desktops and points at `deskset apply`.

## Consequences

- The invariant "Apply never removes or creates a Desktop" becomes "Apply adds missing Desktops and removes only empty Desktops past the Layout's, never the one shown now".
- Apply opens Mission Control once per Desktop it adds or removes; it shows on screen for about two seconds each.
- A Layout with fewer Desktops than the desk now shrinks the desk on Apply, as long as the extra Desktops are empty. `deskset snapshot` keeps a deliberate extra Desktop in the Layout.

## Revisit when

Mission Control's Accessibility tree changes again, or Hammerspoon's `hs.spaces` works on macOS 27 (Hammerspoon #3897).

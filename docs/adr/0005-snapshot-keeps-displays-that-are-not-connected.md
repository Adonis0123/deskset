# ADR 0005: Snapshot keeps Displays that are not connected, and adds New Displays one at a time

Date: 2026-10-24 · Status: accepted

## Context

A Snapshot wrote the Layout from the connected Displays only. A person who uses a laptop with two external monitors at different desks (here Studio Monitor at one, Office Monitor at the other) lost the Layout of the monitor that was not plugged in every time they snapshotted, including hand-written `path` and `url` fields. A connected Display that the Layout did not name was also invisible: `status` and `doctor` iterated the Layout only, so the new monitor looked "not connected" while macOS, Hammerspoon and desk-read all saw it.

## Decision

- **A Snapshot rewrites connected Displays only and keeps every other Display's Layout entry as it is.** Changed Displays keep their place; added ones go at the end.
- **A New Display** (connected, not in the Layout) is listed by Plan (`newDisplays`) and Doctor (`display.<uuid>.new`, warn), and is added with `deskset snapshot --display` (all New Displays) or `--display <name|uuid>` (that one). It is known by the name macOS gives it; a name two Displays share is refused and their UUIDs are listed.
- **Removing a Display from the Layout is its own command**, `deskset forget --display <name|uuid>`, previewed and confirmed with `--yes` like Snapshot.
- Apply and the login run never write the Layout; the Panel offers *Add to layout* and *Remove from layout*, each with a preview.

## Consequences

- A Layout can only shrink by `forget`; a monitor that is gone for good stays in the Layout until the person forgets it. Doctor reports a Display that is not connected as `ok`, not `warn`: being unplugged is the normal state for a laptop that moves between desks, and a warning there would ask for a fix that is not needed. The Panel greys its card out and offers *Remove from layout*.
- `snapshot` and `snapshot --display <x>` may now change only part of the file; the diff shows exactly which Displays.

## Revisit when

macOS gives one physical monitor a different UUID per port or dock, so the same monitor shows up as a New Display again.

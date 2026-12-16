# deskset

deskset rebuilds one person's macOS desk: how many Desktops each Display has, and which apps open on which Desktop.

## Desk

**Display**:
One physical screen attached to the Mac, such as the built-in screen or an external monitor.
_Avoid_: screen, monitor

**New Display**:
A Display that is connected now but not yet in the Layout. It is known by the name macOS gives it, such as "External Display".
_Avoid_: unknown display, extra display

**Desktop**:
One Mission Control desktop (a macOS Space) on one Display, numbered from 1 per Display in Mission Control order.
_Avoid_: space, workspace, virtual desktop

**Layout**:
The full description of the desk: each Display, its number of Desktops, and the Placements on each Desktop.
_Avoid_: profile, preset, arrangement

**Placement**:
One window that belongs on one Desktop: an app, optionally narrowed to a specific window of it (for example one Chrome window showing a given URL).
_Avoid_: rule, binding, assignment

## Runs

**Apply**:
Bringing the desk in line with the Layout: adding missing apps and Desktops, moving Misplaced Windows it can move, and removing empty Desktops past the Layout's; it never closes apps.
_Avoid_: restore, sync, reset

**Snapshot**:
Reading the current desk and writing it out as a Layout.
_Avoid_: capture, export, save

**Misplaced Window**:
A window that matches a Placement but sits on another Desktop. Apply moves it when its app has only this one window (ADR-0002); otherwise it reports it and leaves it where it is.
_Avoid_: stray window, wrong window

## Plugins

**Plugin**
An optional built-in capability selected by ID. Its effective state combines its own preference
with the parent plugin's state. Preferences live in the current user's configuration directory.
Disabling a plugin never changes a saved Layout (ADR-0007).

## Panel

**AI Task**:
A task the Panel hands to the Local Tools Portal, which starts the person's own AI coding CLI on it with the deskset Skill. The Panel offers one, *Let AI fix it*, next to each Doctor Finding that Fix settings cannot fix, and only inside a Portal that asked for it while the portal-ai plugin is enabled (ADR-0004, ADR-0007).
_Avoid_: Ask AI, AI chat, assistant

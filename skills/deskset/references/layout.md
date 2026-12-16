# Layout, status, apply and snapshot

## Reading `status --json`

`plan.displays[]` (`result.displays[]` for `apply`) lists each Display of the layout with `connected` and `desktopsFound`; `desktops[]` (1-based `index`) list `placements[]` with a `status`:

| status | Meaning | What to tell the user |
|---|---|---|
| `ok` | a window of the app is on that Desktop | nothing |
| `open` | `apply` will open it there | run `deskset apply` |
| `misplaced` | the app has a window on another Desktop (`foundOn`). With `movable: true` (the app has only that window) `apply` can move it directly or through the Dock. Otherwise it stays | `movable`: run `deskset apply`. Otherwise drag the window there in Mission Control, or quit the app and run `apply` |
| `needs-new-window` | the app has windows, but other Placements already count all of them, and `apply` cannot make an extra window of a plain app; `apply` leaves it and it is not a failure | go to that Desktop and open another window of the app by hand (for example ⌘N) |
| `display-missing` | that Display is not connected | connect it, or ignore |
| `desktop-missing` | the Display has fewer Desktops than the layout | run `deskset apply`; it adds them in Mission Control first |

A Desktop's `others` lists apps open there that none of its Placements names (not counting `ignore`); use it to tell the user what differs from the real desk.

After `apply`, `open` becomes `opened`, `timeout` (no window within 15 s: the app may be slow or showing a dialog) or `failed` (with `error`); a `movable` `misplaced` becomes `moved`, or stays `misplaced` with an `error` saying why (for example the app has its own Desktop assignment in its Dock menu). The other statuses stay as they were. Each Display also reports `desktopsAdded`, `desktopsRemoved`, `desktopsKept` (extra Desktops left because they have windows or are shown now) and `desktopsError`.

Only one Apply runs at a time (CLI, Panel, hotkey and login item alike). A second one fails at once with code `apply-running`: tell the user an Apply is already running and to wait for it to finish; do not retry in a loop.

## Rules Apply follows

These rules describe the defaults. Check `deskset plugins --json` first. When `automation` is off,
use only previews. With `desktop-sync` off the Desktop count stays unchanged, so missing Desktops
must be added manually. `direct-move`, `window-fit`, `browser-profiles` and `notifications`
independently control direct moves, filling new windows, profile lookup and the summary notification.

- A Placement is satisfied by any window of the same app (bundle id) on that Desktop; several Placements of one app on one Desktop match by count.
- Browsers (Chrome, Safari, Edge) and Placements with `url` always get a new window, so one browser can sit on several Desktops. Arc is treated as a plain app.
- A newly opened window fills the screen only when its Desktop has a single Placement.
- Before anything else Apply makes each Display's Desktop count match the layout: it adds missing Desktops and removes empty ones past the layout's from the end (never the one shown now, none while a full-screen app is on that Display). To keep an extra Desktop, run `snapshot`.
- Apply moves a Misplaced Window only when its app has that one window. The Dock fallback respects existing assignments. Apply never closes apps.
- Apply returns every Display to the Desktop it started on and posts a notification.

## Editing the layout

```json
{ "app": "com.microsoft.VSCode", "name": "Code", "path": "~/work/project" }
{ "app": "com.google.Chrome", "name": "Chrome", "url": "https://github.com" }
```

`app` is the bundle id (`osascript -e 'id of app "Name"'`). `ignore` lists bundle ids that `snapshot` leaves out (helpers such as Activity Monitor). `snapshot` rewrites only connected Displays and keeps the others as they are; `snapshot --display` adds only the New Displays (connected, not in the layout), `--display <name|uuid>` rewrites one; `forget --display <name|uuid>` removes one. A name two Displays share is refused; use the UUID. `snapshot` keeps `ignore` but rewrites Placements of the Displays it touches, so a hand-written `url` or `path` is lost: tell the user before they confirm a snapshot.

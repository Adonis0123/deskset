# Layout, status, apply and snapshot

## Reading `status --json`

`plan.displays[]` (`result.displays[]` for `apply`) lists each Display of the layout with `connected` and `desktopsFound`; `desktops[]` (1-based `index`) list `placements[]` with a `status`:

| status | Meaning | What to tell the user |
|---|---|---|
| `ok` | a window of the app is on that Desktop | nothing |
| `open` | `apply` will open it there | run `deskset apply` |
| `misplaced` | the app has a window on another Desktop (`foundOn`) and deskset will not move it | drag the window there in Mission Control, or quit the app and run `apply` |
| `display-missing` | that Display is not connected | connect it, or ignore |
| `desktop-missing` | the Display has fewer Desktops than the layout | add Desktops in Mission Control (Ctrl+↑, then +); deskset cannot create them |

A Desktop's `others` lists apps open there that none of its Placements names (not counting `ignore`); use it to tell the user what differs from the real desk.

After `apply`, `open` becomes `opened`, `timeout` (no window within 15 s: the app may be slow or showing a dialog) or `failed` (with `error`).

## Rules Apply follows

- A Placement is satisfied by any window of the same app (bundle id) on that Desktop; several Placements of one app on one Desktop match by count.
- Browsers (Chrome, Safari, Arc, Edge) and Placements with `url` always get a new window, so one browser can sit on several Desktops.
- A newly opened window fills the screen only when its Desktop has a single Placement.
- Apply returns every Display to the Desktop it started on and posts a notification.

## Editing the layout

```json
{ "app": "com.microsoft.VSCode", "name": "Code", "path": "~/work/project" }
{ "app": "com.google.Chrome", "name": "Chrome", "url": "https://github.com" }
```

`app` is the bundle id (`osascript -e 'id of app "Name"'`). `ignore` lists bundle ids that `snapshot` leaves out (helpers such as Activity Monitor). `snapshot` keeps `ignore` but rewrites Placements, so a hand-written `url` or `path` is lost: tell the user before they confirm a snapshot.

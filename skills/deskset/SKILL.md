---
name: deskset
description: "Check or rebuild macOS Mission Control Desktops and app placements via deskset CLI --json. Triggers: 排列桌面、打开常用窗口到对应屏幕."
metadata:
  version: "0.1.0"
disable-model-invocation: true
---

# deskset

`deskset` keeps a Layout in `~/.config/deskset/layout.json`: each Display (by UUID), its Desktops in Mission Control order, and the apps (Placements) on each. `apply` adds missing Desktops, removes empty extra ones, opens what is missing on its Desktop and moves a misplaced window when its app has only that one; it never closes apps. macOS only, Node 22.18+, Hammerspoon.

## Hard rules

- **Apply takes over the screen** for a few seconds: it switches Desktops, opens Mission Control and Dock menus, and moves the mouse. Tell the user before running `deskset apply`, and do not run it while they are typing.
- **Show before you change.** Read-only commands first: `status`, `doctor`, `snapshot` without `--yes`.
- Exit code `10` means a change was shown and waits for confirmation (`snapshot` over an existing layout, `forget`, `doctor --fix`, `install`). Show the user what it printed, ask, and only after a clear yes run the same command with `--yes`. Never add `--yes` on your own.
- Edit `layout.json` only for what the CLI cannot do (a Placement's `url` or `path`, or the `ignore` list), keep `schemaVersion: 1`, and run `deskset status` afterwards to validate it.
- Do not change Mission Control settings, Hammerspoon config or LaunchAgents by hand; `doctor --fix` and `install` do it.

## Output and exit codes

Every `--json` output has `schemaVersion: 1`; an error is `{ "schemaVersion": 1, "error": "<what to do next>", "code": "<reason>" }`. Exit codes: `0` done, `1` failed (Apply: a window did not appear; Doctor: a `fail` Finding), `2` malformed command line, `10` waits for `--yes`.

## What do you want to do

| The user wants to | Run | Then read |
|---|---|---|
| See whether the desk matches the layout | `deskset status --json` | `references/layout.md` |
| Open what is missing | `deskset apply --json` (tell them first) | `references/layout.md` |
| Save the current desk as the layout | `deskset snapshot --json` (exits 10 over an existing file; Displays not connected are kept) | `references/layout.md` |
| Add a new monitor (Doctor `display.<uuid>.new`) | `deskset snapshot --display --json` (all new ones) or `--display "<name>"` | `references/layout.md` |
| Drop a monitor from the layout | `deskset forget --display "<name>" --json` (exits 10) | `references/layout.md` |
| Check or repair the setup | `deskset doctor --json`, then `--fix` after they agree | `references/setup.md` |
| Install or remove the hotkey (Ctrl+Opt+Cmd+D) and login item | `deskset install` / `deskset uninstall` | `references/setup.md` |
| See it in a browser | `deskset ui` (127.0.0.1:43121) | — |

Read only the reference the task needs.

# deskset

[简体中文](README.zh-CN.md)

Restore apps to their macOS displays and Mission Control Desktops. Save your desk once, then check what moved after a restart or a monitor change. A layout records which app belongs on which Desktop. It does not record window coordinates, sizes, browser tabs or document contents.

## Run from this checkout

Use macOS, Node.js 22.18 or newer and the Xcode Command Line Tools. The native helpers compile on first use. The CLI has no runtime package dependencies. No other repository or account is needed.

```sh
node src/cli/main.ts plugins
node src/cli/main.ts doctor
node src/cli/main.ts snapshot
node src/cli/main.ts status
node src/cli/main.ts apply --dry-run
node src/cli/main.ts ui
```

Arrange your windows before `snapshot`. The first snapshot writes a local file. Subsequent changes show a preview and wait for `--yes`. Saving keeps disconnected displays and the ignore list. It replaces manual paths and URLs for the displays you capture. The panel prints a local URL and runs until you stop it with Ctrl+C.

### Restore a layout

For automation, open [Hammerspoon](https://www.hammerspoon.org/), grant it Accessibility permission and follow `doctor`. Preview `node src/cli/main.ts install` before adding `--yes`. The default installation loads Hammerspoon IPC, binds Ctrl+Opt+Cmd+D and schedules a restore at login. It refuses to overwrite files it does not manage. Hammerspoon may need a config reload.

Run `node src/cli/main.ts apply` when you can leave the mouse and keyboard alone. It can open apps, switch Desktops, add missing Desktops and remove empty, inactive trailing ones. It never closes an app or resizes an existing window. It moves a misplaced existing window only if it is the app's only window. Check `status` afterwards for windows that still need attention.

Direct moves rely on macOS private interfaces and may stop working after a system update. Disable `direct-move` to use Desktop switching and Dock assignment. Only a confirmed `doctor --fix --yes` changes automatic Desktop reordering and restarts the Dock.

## Choose built-in plugins

```sh
node src/cli/main.ts plugins disable at-login notifications
node src/cli/main.ts plugins disable automation
node src/cli/main.ts plugins enable automation
node src/cli/main.ts plugins --json
```

All 12 plugins default to enabled. Turning one on grants no permissions and starts no automation. Disabling a parent suspends its children, preserving each choice. In the example, login restore and the summary notification stay off after automation returns.

| Plugin | Effect when disabled |
| --- | --- |
| `automation` | Block Apply and install. Keep status, dry runs, snapshots and uninstall. |
| ↳ `direct-move` | Skip the native mover. |
| ↳ `desktop-sync` | Leave the Desktop count unchanged. |
| ↳ `window-fit` | Keep the app's initial size for new windows. |
| ↳ `browser-profiles` | Skip Chrome and Edge profile lookup. |
| ↳ `notifications` | Skip the Apply summary notification. |
| ↳ `hotkey` | Skip the shortcut binding on install and refuse new shortcut invocations. |
| ↳ `at-login` | Skip login item installation, leave Hammerspoon auto-launch unchanged and refuse login restores. |
| ↳ `dock-settings` | Skip the Desktop reordering check and fix. |
| `panel` | Block standalone startup and access to desk data and actions in embedded panels. |
| ↳ `app-icons` | Show initials without extracting local icons. |
| ↳ `portal-ai` | Hide AI handoff even when an embedding host requests it. |

Changes affect subsequent operations. They do not remove installed files. After upgrading an old shortcut or changing its binding or XDG directories, preview `install` again, confirm and reload Hammerspoon. `uninstall` removes both managed files. It leaves Hammerspoon's own launch-at-login preference unchanged.

## Keep personal data private

- The default files are `~/.config/deskset/layout.json` and `~/.config/deskset/config.json`. An absolute `XDG_CONFIG_HOME` replaces `~/.config`. `DESKSET_LAYOUT` overrides only the layout. Keep both files outside the checkout.
- `plugins enable` and `plugins disable` write the preferences. A valid example is `{"schemaVersion":1,"plugins":{"notifications":false}}`. Only known boolean choices and an optional integer `panelPort` from 1 through 65535 are accepted. New files use mode `0600`. Keep a manually created config owner-only, with no links.
- `ui --port` takes priority over `panelPort`. Otherwise the OS selects a loopback port. A standalone panel has no AI bridge. In an embedded panel, a click on **Let AI fix it** shares the selected check with the same-origin host after rechecking permission.
- Review layouts before applying them. They can open apps, files and URLs. Redact display IDs, app names, paths, logs and diagnostic output before sharing. Preferences cannot supply executable code.

## Develop

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

Register optional behavior in `src/plugins/registry.ts` and test it with the plugin off. Keep planning, matching and safety checks in the core. Tests use fake desktops and temporary homes. See [the layout guide](skills/deskset/references/layout.md), [setup](skills/deskset/references/setup.md), [license](LICENSE) and [notices](NOTICE.md).

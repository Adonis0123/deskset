# Setup: doctor, fix, install

`deskset doctor --json` returns `findings[]` with `level` (`ok`, `warn`, `fail`), `id`, `message`, `fix` and `fixable`.

| id | When it is not ok | Fix |
|---|---|---|
| `hammerspoon` | Hammerspoon missing, not running, `hs` cannot connect, or no Accessibility permission | install from hammerspoon.org; open it; `deskset install`; the user grants Accessibility in System Settings > Privacy & Security (you cannot) |
| `layout` | no layout yet, or invalid | `deskset snapshot`; for invalid, the message names the field |
| `display.<uuid>` | too few or too many Desktops (`warn`); a Display that is not connected is `ok` | `deskset apply` adds missing Desktops and removes empty extra ones; `deskset forget --display` drops a monitor that is gone for good |
| `settings.mru-spaces` | "Automatically rearrange Spaces based on most recent use" is on, so Desktop numbers drift | `deskset doctor --fix` (exits 10), then `--yes` after the user agrees; it restarts the Dock for a second |
| `install.init-lua`, `install.launch-agent` | hotkey or login item missing or outdated | `deskset install` (exits 10), then `--yes` |

`deskset install` writes `~/.hammerspoon/init.lua` (loads `hs.ipc`, binds Ctrl+Opt+Cmd+D to `deskset apply`) and a LaunchAgent that runs `deskset apply --at-login` at the next login (it waits up to 60 s for Hammerspoon and 20 s for external Displays). Once Hammerspoon loads that init.lua it turns on Hammerspoon's own "Launch Hammerspoon at login" setting; `deskset uninstall` removes both files but leaves that setting as it is (the user can turn it off in Hammerspoon's Preferences). Both files carry a `deskset:managed` marker; if a file without it is there, install refuses: tell the user to move theirs aside. After upgrading Node or moving the deskset checkout, `doctor` reports them outdated; run `install` again.

Install and uninstall then ask Hammerspoon to reload its config, so the hotkey appears or goes away at once. `--json` reports this as `reloaded` (absent when init.lua did not change). It is `false` on a first install, because `hs` can only connect once init.lua has loaded `hs.ipc`, and whenever Hammerspoon is not running: tell the user to open Hammerspoon, or if it is open to choose Reload Config in its menu bar menu. Until then the hotkey is missing (after install) or still there (after uninstall).

deskset leaves "When switching to an application, switch to a Space with open windows" alone: Apply works with it on, and people use it to bring an app forward from the menu bar.

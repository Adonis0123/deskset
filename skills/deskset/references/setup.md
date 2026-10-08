# Setup: doctor, fix, install

`deskset doctor --json` returns `findings[]` with `level` (`ok`, `warn`, `fail`), `id`, `message`, `fix` and `fixable`.

| id | When it is not ok | Fix |
|---|---|---|
| `hammerspoon` | Hammerspoon missing, not running, `hs` cannot connect, or no Accessibility permission | install from hammerspoon.org; open it; `deskset install`; the user grants Accessibility in System Settings > Privacy & Security (you cannot) |
| `layout` | no layout yet, or invalid | `deskset snapshot`; for invalid, the message names the field |
| `display.<uuid>` | Display not connected, or too few Desktops | connect it; add Desktops in Mission Control |
| `settings.mru-spaces` | "Automatically rearrange Spaces based on most recent use" is on, so Desktop numbers drift | `deskset doctor --fix` (exits 10), then `--yes` after the user agrees; it restarts the Dock for a second |
| `install.init-lua`, `install.launch-agent` | hotkey or login item missing or outdated | `deskset install` (exits 10), then `--yes` |

`deskset install` writes `~/.hammerspoon/init.lua` (loads `hs.ipc`, binds Ctrl+Opt+Cmd+D to `deskset apply`, turns on Hammerspoon's launch at login) and a LaunchAgent that runs `deskset apply --at-login` at the next login (it waits up to 60 s for Hammerspoon and 20 s for external Displays). Both files carry a `deskset:managed` marker; if a file without it is there, install refuses: tell the user to move theirs aside. After upgrading Node or moving the deskset checkout, `doctor` reports them outdated; run `install` again.

deskset leaves "When switching to an application, switch to a Space with open windows" alone: Apply works with it on, and people use it to bring an app forward from the menu bar.

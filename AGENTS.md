# AGENTS.md

Rules for AI agents maintaining deskset. Terms are defined in `GLOSSARY.md`; decisions in `docs/adr/`; the current design in `docs/specs/`. Specs are in Chinese, everything public is in English.

## Commands

| Task | Command |
|---|---|
| Install | `pnpm install --frozen-lockfile` |
| Full gate (typecheck, biome, tests, leak-check) | `pnpm check` |
| All tests | `pnpm test` |
| One test file | `node --test src/core/plan.test.ts` |
| Format and auto-fix | `pnpm format` |
| Build `dist/` | `pnpm build` |
| Run the CLI from source | `node src/cli/main.ts status` |

Tests run the `.ts` sources directly with Node 22.18+; no build is needed. Run `pnpm check` before you hand work back.

## Map

```
src/
├── core/         pure logic, no macOS calls
│                 types.ts (Layout, DeskState, DeskDriver, probes, Plan and Apply results, Finding)
│                 layout.ts parse/validate/read/write · paths.ts layout path · plan.ts Layout × DeskState → statuses
│                 snapshot.ts DeskState → Layout, merge per Display (ADR-0005) and diff · apply.ts orchestration over DeskDriver
│                 at-login.ts waits for Hammerspoon and Displays · doctor.ts Findings · settings.ts Mission Control settings
│                 browsers.ts which Placements always get a new window
│                 desk-windows.ts which windows desk-read lists count as windows of a Desktop (ADR-0008)
│                 exec.ts the real CommandRunner · fs-safe.ts atomic writes · errors.ts UserError
│                 lock.ts one Apply at a time across processes (`apply-running`)
├── macos/        real DeskDriver: desk-read.ts (runs native/desk-read.swift, supports --daemon), desk-move.ts
│                 (runs native/desk-move.m for bridged moves), worker.ts (persistent line-oriented native daemons),
│                 hammerspoon.ts (`hs -c`), driver.ts, install.ts (marked init.lua + LaunchAgent),
│                 app-icon.ts (Panel icons), native.ts (builds native/)
├── panel/        createPanelHandler and the standalone server for `deskset ui`
├── cli/          argument parsing and output only; main.ts takes `{ io, deps }` so tests inject fakes
├── testing/      fake desk, clock, probes and `defaults` runner for tests (not built)
└── runtime.ts    createRuntime(deps): the service layer the CLI and the Panel share
hammerspoon/      deskset.lua: atomic operations only (one Ctrl+fn+←/→, point at a Display, fill screen, Dock Assign To,
                  Mission Control batch add/remove Desktop, notify, hotkey)
native/           desk-read.swift: prints every Display, Desktop and window with raw facts as JSON (--daemon supported);
                  desk-move.m: moves a window directly to a Space via SkyLight bridged operation (--daemon supported);
                  app-icon.swift: an app's icon as PNG (--daemon supported); each compiled on first use
skills/deskset/   Agent Skill shipped in the package
```

## Invariants

Breaking any of these is a bug, even if tests pass.

**Apply** (ADR-0001, ADR-0002, ADR-0003, ADR-0006)

- Apply only adds what is missing. It never closes an app and never resizes an existing window. It adds missing Desktops and removes only empty Desktops past the Layout's (batched per Display when multiple change), never the one shown now, and none when Mission Control lists another number of Spaces (ADR-0003, ADR-0006). It moves an existing window only when Plan marks it `movable` (a Misplaced Window whose app has exactly one window on the desk): preferentially directly via SkyLight bridged move (`DeskDriver.moveWindowToSpace`, ADR-0006), falling back to the Dock's Assign To menu while clearing the assignment again in every case (ADR-0002). Only a window Apply itself just opened may be filled to the screen, and only on a Desktop with exactly one Placement.
- Any other Misplaced Window is reported and left where it is; a move that does not land stays `misplaced` with an `error` and is not a failure.
- A Placement whose app has windows that all serve other Placements is `needs-new-window`: reported, never opened (`open` would only bring the app forward), not a failure.
- One Apply at a time across processes (lock file in the cache directory; `apply-running`).
- When direct bridged moves are available, Apply opens distinct missing apps in parallel and routes each new window to its target Space without switching Desktops (fitting single-Placement windows while visible first), falling back to Desktop switching when direct move is unavailable or unsupported. When Desktops must be switched, Apply uses only Ctrl+←/→ (`DeskDriver.step`): shortest direction when both current and target are known Desktops, falling back to left to Desktop 1 then right (for full-screen Spaces or when direct stepping does not land), checked by `currentSpaceId`, capped at desktops+1 steps per direction (2×(desktops+1) when a full-screen Space is involved). On the switch-and-open path, before each Placement Apply checks the Display is still on the target Desktop. At the end every Display whose active Desktop changed goes back to the Desktop it started on, also after errors.
- `core/` depends on `DeskDriver`, `HammerspoonProbe`, `InstallProbe` and `CommandRunner` only; macOS calls live in `src/macos`.

**System settings**

- deskset changes one setting, `com.apple.dock mru-spaces` → false, and only through `doctor --fix --yes`. It never touches `workspaces-auto-swoosh` (ADR-0001).
- `install`/`uninstall` write or remove only files carrying deskset's marker; an unmarked `~/.hammerspoon/init.lua` or LaunchAgent is refused, never overwritten.

**Panel**

- The Panel's CSP (`frame-ancestors 'self'` included) and its Host, Origin and token checks are never loosened, also not to suit a Portal.

**Output contract**

- Every `--json` output has `schemaVersion: 1`. A `--json` error is `{ schemaVersion, error, code }`; `error` stays a string. Adding a field keeps the version; removing, renaming or changing meaning bumps it and needs an ADR.
- Every user-facing error says what to do next.
- Exit codes: 0 done, 1 failed (Doctor: only for `fail` Findings; Apply: a Placement `timeout` or `failed`), 2 usage error, 10 a change was shown and waits for `--yes` (`snapshot` over an existing file, `forget`, `doctor --fix`, `install`).
- The layout file is written atomically (temp file in the same directory, then rename); Snapshot keeps the old `ignore`.

## Tests

- Tests use the fakes in `src/testing/` and temp directories. A test must never drive the real desk, read or write real `defaults`, or touch the real HOME: inject `driver`, `hammerspoon`, `install`, `run` and `clock` through `RuntimeDeps`.
- Do not run `deskset apply`, `doctor --fix --yes`, `install` or `uninstall` against the real desk while developing. Real-desk checks are read-only: `status`, `doctor`, `snapshot` without `--yes` (with `DESKSET_LAYOUT` pointing at a scratch file).
- leak-check rejects home paths and credentials in anything git would publish; use placeholders such as `/h` or `<home>`.

## Change process

1. Behaviour or contract change: update the spec in `docs/specs/` first. A new decision, or reversing one, gets an ADR in `docs/adr/`. Then change code and tests.
2. Run `pnpm check` and `pnpm build`.
3. Commit messages: emoji + Conventional Commits. Do not commit, push, tag or publish unless the maintainer asks.

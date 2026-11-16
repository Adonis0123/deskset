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
│                 exec.ts the real CommandRunner · fs-safe.ts atomic writes · errors.ts UserError
│                 lock.ts one Apply at a time across processes (`apply-running`)
├── macos/        real DeskDriver: desk-read.ts (runs native/desk-read.swift), hammerspoon.ts (`hs -c`), driver.ts,
│                 install.ts (marked init.lua + LaunchAgent), app-icon.ts (Panel icons), native.ts (builds native/)
├── panel/        createPanelHandler and the standalone server for `deskset ui`
├── cli/          argument parsing and output only; main.ts takes `{ io, deps }` so tests inject fakes
├── testing/      fake desk, clock, probes and `defaults` runner for tests (not built)
└── runtime.ts    createRuntime(deps): the service layer the CLI and the Panel share
hammerspoon/      deskset.lua: atomic operations only (one Ctrl+fn+←/→, point at a Display, fill screen, Dock Assign To,
                  Mission Control add/remove Desktop, notify, hotkey)
native/           desk-read.swift: prints every Display, Desktop and window as JSON; app-icon.swift: an app's icon as
                  PNG; each compiled on first use
skills/deskset/   Agent Skill shipped in the package
```

## Invariants

Breaking any of these is a bug, even if tests pass.

**Apply** (ADR-0001)

- Apply only adds what is missing. It never closes an app and never resizes an existing window. It adds missing Desktops and removes only empty Desktops past the Layout's, never the one shown now, and none when Mission Control lists another number of Spaces (ADR-0003). It moves an existing window only as ADR-0002 allows: a Misplaced Window whose app has exactly one window on the desk and no Dock assignment of its own, through the Dock's Assign To menu, clearing the assignment again in every case. Only a window Apply itself just opened may be filled to the screen, and only on a Desktop with exactly one Placement.
- Any other Misplaced Window is reported and left where it is; a move that does not land stays `misplaced` with an `error` and is not a failure.
- A Placement whose app has windows that all serve other Placements is `needs-new-window`: reported, never opened (`open` would only bring the app forward), not a failure.
- One Apply at a time across processes (lock file in the cache directory; `apply-running`).
- Desktops are switched only with Ctrl+←/→ (`DeskDriver.step`): left to Desktop 1, then right, checked by `currentSpaceId`, capped at desktops+1 steps per direction (2×(desktops+1) when a full-screen Space is involved). Before each Placement Apply checks the Display is still on the target Desktop. At the end every Display Apply touched goes back to the Desktop it started on, also after errors.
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

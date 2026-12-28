# ADR 0009: Look up a window through the app that owns it

Date: 2026-12-28 · Status: accepted

## Context

Filling the screen and moving a window to another Display go through Hammerspoon, which found the window with `hs.window.get(id)`. That asks every running app (170 on the measured Mac) for its windows. A real log of login runs has six `no-window` and four Hammerspoon timeouts for windows Apply had just opened, also after ADR-0006's retries.

Reproduced with a test app whose main thread is busy, as apps are while they start: the lookup took up to 1.9 s instead of about 50 ms and answered `no-window` for a window that was on screen. It blocks Hammerspoon meanwhile, so other `hs` calls time out.

## Decision

`deskset.lua` reads the owner's pid from the window list and asks only that app. `maximize`, `fit`, `position` and `toScreen` share this lookup. The retries for `no-window` stay as they are: the app that owns the window can itself be too busy to answer.

## Consequences

- About 5 ms per lookup, whatever other apps do (`docs/verification/2026-12-28-window-facts.md`).
- Hammerspoon reloads `deskset.lua` by its version (5) at the next call; no reinstall is needed.

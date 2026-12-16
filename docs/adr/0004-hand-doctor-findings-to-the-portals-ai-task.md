# ADR 0004: Hand Doctor Findings that Fix settings cannot fix to the Portal's AI Task

Date: 2026-10-18 · Status: accepted

## Context

The Local Tools Portal now offers AI Tasks: a button opens a dialog, and the person's own AI coding CLI starts in their terminal with a prompt built from the page's facts, following that Tool's Skill. The contract lives in skills-manager `docs/ai-tasks.md` (§2 the `ai-tasks.json` declaration, §5 limits, §6 page API, §8 which buttons go where). For deskset §8 asks for one button: next to each Doctor Finding that "Fix settings" cannot fix.

The Panel runs inside a same-origin iframe in the Portal and never loads the Portal's `ask.js`; §6 says such a Panel posts a message to its parent instead, and only when the Portal created it with `ask: { bridge: "postMessage" }`. Run on its own (`deskset ui`) the Panel has no AI Task to hand anything to.

## Decision

- **deskset ships `ai-tasks.json` at the package root** (and in `package.json` `files`): page id `deskset`, Skill `deskset`, no install command, a local checkout as the original working directory (superseded by ADR-0007), `contribute: null`. One preset, `fix`, whose pointers say: read `deskset doctor --json` first, show a fix as a dry run (`doctor --fix` without `--yes`, `install` without `--yes`, `snapshot` without `--yes`, `apply --dry-run`) before making it, and run `deskset doctor --json` again afterwards.
- **`createPanelHandler` takes `ask?: { bridge: 'postMessage' }`**, checked when the handler is created like `theme` and `lang`: any other shape throws a TypeError. The value goes into the page's boot data.
- **The button shows only when the option is set and the page is framed** (`window.parent !== window`), and only on Findings that are not `ok` and not `fixable`. Fixable ones already have "Fix settings".
- **A click posts `{ type: 'local-tools:ask', version: 1, preset: 'fix', facts }` to `window.parent` with `targetOrigin` set to the page's own origin.** The facts are the Finding's id, level, message and, when there is one, its suggested fix: one line each, whitespace runs collapsed, values cut to 2,000 characters and labels to 80 (contract §5). Messages already show HOME as `~`. Labels follow the page language.
- **Nothing on the server changes.** No route, header, CSP, Host, Origin or token check is added or loosened: a postMessage to the parent needs none of them.

## Consequences

- Standalone deskset looks exactly as before; a Portal that does not pass the option sees no button either.
- The Portal, not deskset, decides the Skill, the working folder and the prompt; the page only says which preset and which facts.
- A Portal on another origin than the Panel gets no message: the browser drops it, because the target origin is the Panel's own.

## Revisit when

The AI Task contract moves past version 1, deskset becomes public (then `cwd` points at a state directory and `contribute` at the repository), or the Panel gains other places worth a button.

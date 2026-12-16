#!/usr/bin/env node
// Entry point: parse, dispatch, map errors to exit codes and the --json error envelope.
import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { RuntimeDeps } from '../runtime.ts'
import type { Ctx, Io } from './commands.ts'

const MIN_NODE = [22, 18]

const HELP = `deskset — rebuild your macOS desk: Desktops per Display and the apps on each

Usage:
  deskset status                      compare the desk with the layout; changes nothing
  deskset apply [--dry-run] [--at-login]
                                      add missing Desktops, open missing apps and move misplaced
                                      single-window apps. Only unused trailing Desktops may be
                                      removed. Never closes apps. --dry-run is the same as status
  deskset snapshot [--display [<name|uuid>]] [--yes]
                                      write the connected Displays to the layout file, keeping
                                      the ones not connected (shows the changes first when the
                                      file exists); --display alone adds only the new Displays,
                                      --display <name|uuid> only that one
  deskset forget --display <name|uuid> [--yes]
                                      remove a Display from the layout file
  deskset doctor [--fix] [--yes]      check Hammerspoon, permissions, the layout, Displays,
                                      Desktops, the Mission Control setting and the install
  deskset install [--yes]             add the hotkey (Ctrl+Opt+Cmd+D) and the login item
  deskset uninstall                   remove them
  deskset plugins [list]               list built-in plugins and effective settings
  deskset plugins enable|disable <id>...
                                      change preferences only for this user
  deskset ui [--port <n>]             run the panel on its own

Options:
  --json        machine-readable output (status, apply, snapshot, forget, doctor,
                install, uninstall, plugins)
  -h, --help    show this help
  -v, --version show the version

Layout file: $DESKSET_LAYOUT, else $XDG_CONFIG_HOME/deskset/layout.json, else ~/.config/deskset/layout.json.
Plugins: $XDG_CONFIG_HOME/deskset/config.json, else ~/.config/deskset/config.json.
Exit codes: 0 done, 1 failed, 2 usage error, 10 a change was shown and waits for --yes.`

const COMMANDS: Record<string, { flags: string[]; valued?: string[]; optional?: string[] }> = {
  status: { flags: ['json'] },
  apply: { flags: ['dry-run', 'at-login', 'hotkey', 'json'] },
  snapshot: { flags: ['yes', 'json'], valued: ['display'], optional: ['display'] },
  forget: { flags: ['yes', 'json'], valued: ['display'] },
  doctor: { flags: ['fix', 'yes', 'json'] },
  install: { flags: ['yes', 'json'] },
  uninstall: { flags: ['json'] },
  plugins: { flags: ['json'] },
  ui: { flags: [], valued: ['port'] },
}

export interface MainOptions {
  io?: Io
  /** Fakes for tests; the CLI itself passes none. */
  deps?: RuntimeDeps
}

function nodeTooOld(): boolean {
  const [maj = 0, min = 0] = process.versions.node.split('.').map(Number)
  return maj < MIN_NODE[0]! || (maj === MIN_NODE[0] && min < MIN_NODE[1]!)
}

async function packageVersion(): Promise<string> {
  try {
    const { packageFile } = await import('../macos/package-root.ts')
    return (
      (JSON.parse(readFileSync(packageFile('package.json'), 'utf8')) as { version?: string }).version ??
      'unknown'
    )
  } catch {
    return 'unknown'
  }
}

export async function main(argv: readonly string[], opts: MainOptions = {}): Promise<number> {
  const io = opts.io ?? { out: (s: string) => console.log(s), err: (s: string) => console.error(s) }
  const [first, ...rest] = argv
  if (first === '-v' || first === '--version' || first === 'version') {
    io.out(await packageVersion())
    return 0
  }
  if (first === undefined || first === '-h' || first === '--help' || first === 'help') {
    io.out(HELP)
    return 0
  }
  if (nodeTooOld()) {
    io.err(
      `deskset needs Node ${MIN_NODE.join('.')} or newer (you have ${process.versions.node}). Upgrade: https://nodejs.org`,
    )
    return 1
  }
  const spec = Object.hasOwn(COMMANDS, first) ? COMMANDS[first] : undefined
  const wantsJson = (!spec || spec.flags.includes('json')) && rest.includes('--json')
  const { parseArgs, UsageError } = await import('./args.ts')
  try {
    if (!spec) throw new UsageError(`unknown command "${first}"; run \`deskset --help\``)
    const parsed = parseArgs(rest, [...spec.flags, 'help'], spec.valued ?? [], spec.optional ?? [])
    if (parsed.rest.length) throw new UsageError(`unexpected arguments after --; run \`deskset --help\``)
    if (parsed.flags.has('help')) {
      io.out(HELP)
      return 0
    }
    const cmds = await import('./commands.ts')
    const { createRuntime } = await import('../runtime.ts')
    const ctx: Ctx = { io, runtime: () => createRuntime(opts.deps) }
    switch (first) {
      case 'status':
        return await cmds.cmdStatus(parsed, ctx)
      case 'apply':
        return await cmds.cmdApply(parsed, ctx)
      case 'snapshot':
        return await cmds.cmdSnapshot(parsed, ctx)
      case 'forget':
        return await cmds.cmdForget(parsed, ctx)
      case 'doctor':
        return await cmds.cmdDoctor(parsed, ctx)
      case 'install':
        return await cmds.cmdInstall(parsed, ctx)
      case 'uninstall':
        return await cmds.cmdUninstall(parsed, ctx)
      case 'plugins':
        return await cmds.cmdPlugins(parsed, ctx)
      case 'ui':
        return await cmds.cmdUi(parsed, ctx)
    }
    return 2
  } catch (err) {
    const usage = err instanceof UsageError
    const message = err instanceof Error ? err.message : String(err)
    if (wantsJson) {
      const { UserError } = await import('../core/errors.ts')
      const code = usage ? 'usage' : err instanceof UserError && err.code ? err.code : 'error'
      io.out(JSON.stringify({ schemaVersion: 1, error: message, code }, null, 2))
    } else io.err(`deskset: ${message}`)
    if (!usage && process.env.DESKSET_DEBUG && err instanceof Error) io.err(err.stack ?? '')
    return usage ? 2 : 1
  }
}

// Run when executed directly, also through symlinks (npm's bin shim).
function isEntry(): boolean {
  const arg = process.argv[1]
  if (!arg) return false
  try {
    return (
      pathToFileURL(realpathSync(arg)).href ===
      pathToFileURL(realpathSync(fileURLToPath(import.meta.url))).href
    )
  } catch {
    return false
  }
}
if (isEntry()) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code
    },
    (err: unknown) => {
      console.error(`deskset: ${err instanceof Error ? err.message : String(err)}`)
      process.exitCode = 1
    },
  )
}

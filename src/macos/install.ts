// `deskset install|uninstall` (spec §2): the Hammerspoon init.lua (IPC + hotkey) and the login LaunchAgent.
// Both files carry MARKER; a file at either path without it belongs to someone else and is never touched.
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { UserError } from '../core/errors.ts'
import { writeFileAtomic } from '../core/fs-safe.ts'
import { type Env, tildify } from '../core/paths.ts'
import type { InstallChange, InstallProbe, InstallResult, InstallState } from '../core/types.ts'
import { createHammerspoonProbe, hsEval, luaString } from './hammerspoon.ts'
import { packageFile } from './package-root.ts'

export const MARKER = 'deskset:managed'
export const LABEL = 'dev.deskset.at-login'
export const HOTKEY = { mods: ['ctrl', 'alt', 'cmd'], key: 'd' } as const

interface Target {
  path: string
  content: string
}

/**
 * The CLI entry to record. It must not depend on who asks (the CLI, or a Portal checking install state), so it is
 * the sources in a checkout and dist/ in a published package, which ships no sources.
 */
function cliEntry(): string {
  const source = packageFile('src', 'cli', 'main.ts')
  return existsSync(source) ? source : packageFile('dist', 'src', 'cli', 'main.js')
}

/**
 * The Node binary an installed file records, so a check run under another Node does not call it outdated. The text
 * is unescaped (Lua string in init.lua, XML in the plist) before it is used as a path.
 */
function recordedNode(text: string): string | undefined {
  const lua = /^ {2}node = "(.*)",$/m.exec(text)?.[1]
  if (lua !== undefined)
    return lua.replace(/\\(.)/g, (_, ch: string) => (ch === 'n' ? '\n' : ch === 'r' ? '\r' : ch))
  const xml = /<array>\s*<string>([^<]+)<\/string>/.exec(text)?.[1]
  return xml?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

interface Bindings {
  hotkey?: boolean
  atLogin?: boolean
}

function targets(
  env: Env,
  node = process.execPath,
  { hotkey = true, atLogin = true }: Bindings = {},
): { initLua: Target; launchAgent: Target; logDir: string } {
  const home = env.HOME || homedir()
  const cli = cliEntry()
  const logDir = join(home, 'Library', 'Logs', 'deskset')
  const mods = HOTKEY.mods.map((m) => luaString(m)).join(', ')
  // The two GUI entry points do not inherit the calling shell's XDG directories.
  // Never persist the whole environment or a one-off DESKSET_LAYOUT override.
  const directories = ['XDG_CONFIG_HOME', 'XDG_CACHE_HOME'].flatMap((key) => {
    const value = env[key]
    return value && isAbsolute(value) ? [{ key, value }] : []
  })
  const initLua = [
    `-- ${MARKER}: written by \`deskset install\` and removed by \`deskset uninstall\`; edits are overwritten.`,
    ...(hotkey
      ? [
          `-- It loads Hammerspoon's command line support (deskset talks to Hammerspoon through \`hs\`) and binds`,
          '-- Ctrl+Opt+Cmd+D to `deskset apply`.',
        ]
      : ['-- Load Hammerspoon IPC without binding a hotkey.']),
    'require("hs.ipc")',
    `deskset = dofile(${luaString(packageFile('hammerspoon', 'deskset.lua'))})`,
    'deskset.start({',
    `  node = ${luaString(node)},`,
    `  cli = ${luaString(cli)},`,
    ...(hotkey ? [`  hotkey = { mods = { ${mods} }, key = ${luaString(HOTKEY.key)} },`] : []),
    ...(!atLogin ? ['  atLogin = false,'] : []),
    ...(directories.length
      ? ['  env = {', ...directories.map(({ key, value }) => `    ${key} = ${luaString(value)},`), '  },']
      : []),
    '})',
    '',
  ].join('\n')
  const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const environment = directories.length
    ? [
        '  <key>EnvironmentVariables</key>',
        '  <dict>',
        ...directories.map(({ key, value }) => `    <key>${key}</key><string>${xml(value)}</string>`),
        '  </dict>',
        '',
      ].join('\n')
    : ''
  const launchAgent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- ${MARKER}: written by \`deskset install\` and removed by \`deskset uninstall\`; edits are overwritten. -->
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(node)}</string>
    <string>${xml(cli)}</string>
    <string>apply</string>
    <string>--at-login</string>
  </array>
${environment}  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${xml(join(logDir, 'at-login.log'))}</string>
  <key>StandardErrorPath</key>
  <string>${xml(join(logDir, 'at-login.log'))}</string>
</dict>
</plist>
`
  return {
    initLua: { path: join(home, '.hammerspoon', 'init.lua'), content: initLua },
    launchAgent: { path: join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`), content: launchAgent },
    logDir,
  }
}

type Which = 'initLua' | 'launchAgent'

/** Compares the file with what install would write, using the Node it records while that Node still exists. */
async function stateOf(env: Env, which: Which, node?: string, bindings?: Bindings): Promise<InstallState> {
  const path = targets(env)[which].path
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch {
    return 'missing'
  }
  if (!text.includes(MARKER)) return 'unmarked'
  const recorded = recordedNode(text)
  const expected = targets(
    env,
    node ?? (recorded && existsSync(recorded) ? recorded : process.execPath),
    bindings,
  )[which]
  return text === expected.content ? 'installed' : 'outdated'
}

export function createInstallProbe(env: Env, bindings?: Bindings): InstallProbe {
  return {
    initLua: () => stateOf(env, 'initLua', undefined, bindings),
    launchAgent: () => stateOf(env, 'launchAgent'),
  }
}

function refuse(path: string, home: string, verb: string): UserError {
  return new UserError(
    `${tildify(path, home)} exists and was not written by deskset, so deskset will not ${verb} it; move it aside (for example to ${tildify(path, home)}.mine) and run the command again`,
    { code: 'install-unmarked' },
  )
}

export interface InstallOptions extends Bindings {
  yes: boolean
  env: Env
  /** Reloads Hammerspoon's config; rejects when it could not. Tests pass a fake. */
  reload?: () => Promise<unknown>
}

/**
 * Asks Hammerspoon to reload its config, so the hotkey appears or goes away without restarting it. Reports false
 * when it could not: before the first install init.lua does not load `hs.ipc`, so `hs` cannot connect. When
 * Hammerspoon is not running, `hs` is not called (it would ask whether to launch Hammerspoon).
 */
async function reloadHammerspoon(env: Env, reload?: () => Promise<unknown>): Promise<boolean> {
  const run =
    reload ??
    (async () => {
      if (!createHammerspoonProbe(env).running()) throw new Error('Hammerspoon is not running')
      return hsEval(env, 'hs.timer.doAfter(0.2, hs.reload) return "ok"')
    })
  return run().then(
    () => true,
    () => false,
  )
}

export async function install(opts: InstallOptions): Promise<InstallResult> {
  const home = opts.env.HOME || homedir()
  const t = targets(opts.env, process.execPath, opts)
  const changes: InstallChange[] = []
  const selected: Which[] = opts.atLogin === false ? ['initLua'] : ['initLua', 'launchAgent']
  for (const which of selected) {
    const target = t[which]
    const state = await stateOf(opts.env, which, process.execPath, opts)
    if (state === 'unmarked') throw refuse(target.path, home, 'replace')
    changes.push({
      path: tildify(target.path, home),
      action: state === 'installed' ? 'unchanged' : state === 'missing' ? 'create' : 'update',
    })
  }
  const todo = changes.some((c) => c.action !== 'unchanged')
  if (!opts.yes || !todo) return { applied: false, changes }
  if (opts.atLogin !== false) await mkdir(t.logDir, { recursive: true, mode: 0o700 })
  for (const which of selected) {
    const target = t[which]
    await mkdir(join(target.path, '..'), { recursive: true, mode: 0o700 })
    await writeFileAtomic(target.path, target.content, 0o600)
  }
  // Load the new init.lua now so the hotkey works without restarting Hammerspoon. The LaunchAgent is not loaded:
  // that would run Apply right away; launchd picks it up at the next login.
  if (changes[0]!.action === 'unchanged') return { applied: true, changes }
  return { applied: true, changes, reloaded: await reloadHammerspoon(opts.env, opts.reload) }
}

export async function uninstall(opts: {
  env: Env
  /** Reloads Hammerspoon's config; rejects when it could not. Tests pass a fake. */
  reload?: () => Promise<unknown>
}): Promise<InstallResult> {
  const home = opts.env.HOME || homedir()
  const t = targets(opts.env)
  const changes: InstallChange[] = []
  const states = new Map<Which, InstallState>()
  for (const which of ['initLua', 'launchAgent'] as const) {
    const target = t[which]
    const state = await stateOf(opts.env, which)
    if (state === 'unmarked') throw refuse(target.path, home, 'remove')
    states.set(which, state)
    changes.push({ path: tildify(target.path, home), action: state === 'missing' ? 'unchanged' : 'remove' })
  }
  for (const which of ['initLua', 'launchAgent'] as const)
    if (states.get(which) !== 'missing') await rm(t[which].path, { force: true })
  const applied = changes.some((c) => c.action === 'remove')
  // Without init.lua a reload drops the hotkey; the LaunchAgent is simply not started at the next login.
  if (states.get('initLua') === 'missing') return { applied, changes }
  return { applied, changes, reloaded: await reloadHammerspoon(opts.env, opts.reload) }
}

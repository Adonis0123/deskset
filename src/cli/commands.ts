// Subcommands: read flags, call the runtime, print. No business logic here.
import { fixableFindings } from '../core/doctor.ts'
import { tildify } from '../core/paths.ts'
import { countStatuses } from '../core/plan.ts'
import { settingsFixes } from '../core/settings.ts'
import type { InstallResult } from '../core/types.ts'
import { readPlugins, setPlugins } from '../plugins/config.ts'
import { isPluginId } from '../plugins/registry.ts'
import type { Runtime, SnapshotPlan } from '../runtime.ts'
import { type ParsedArgs, UsageError } from './args.ts'
import { c, cErr, deskLines, doctorLines, planSummary } from './format.ts'

export interface Io {
  out(s: string): void
  err(s: string): void
}

export interface Ctx {
  io: Io
  runtime(): Runtime
}

const json = (io: Io, data: object) => io.out(JSON.stringify({ schemaVersion: 1, ...data }, null, 2))

function noPositionals(a: ParsedArgs, usage: string) {
  if (a.positionals.length) throw new UsageError(`unexpected argument "${a.positionals[0]}"; usage: ${usage}`)
}

export async function cmdStatus(a: ParsedArgs, ctx: Ctx): Promise<number> {
  noPositionals(a, 'deskset status [--json]')
  const rt = ctx.runtime()
  const s = await rt.status()
  if (a.flags.has('json')) json(ctx.io, s)
  else {
    for (const line of deskLines(s.plan.displays)) ctx.io.out(line)
    ctx.io.out(`\n${planSummary(s.plan.displays)}`)
  }
  return 0
}

export async function cmdApply(a: ParsedArgs, ctx: Ctx): Promise<number> {
  noPositionals(a, 'deskset apply [--dry-run] [--at-login] [--json]')
  if (a.flags.has('hotkey') && (a.flags.has('at-login') || a.flags.has('dry-run')))
    throw new UsageError('use --hotkey only for the Hammerspoon shortcut')
  if (a.flags.has('dry-run')) {
    if (a.flags.has('at-login')) throw new UsageError('--dry-run and --at-login cannot be used together')
    return cmdStatus(a, ctx)
  }
  const rt = ctx.runtime()
  const run = await rt.apply({ atLogin: a.flags.has('at-login'), hotkey: a.flags.has('hotkey') })
  const n = countStatuses(run.result.displays)
  const failed = (n.timeout ?? 0) + (n.failed ?? 0)
  if (a.flags.has('json')) json(ctx.io, run)
  else {
    for (const line of deskLines(run.result.displays)) ctx.io.out(line)
    ctx.io.out(`\n${run.result.summary}`)
    if (!run.result.returnedToStart)
      ctx.io.err(cErr.yellow('Could not switch every Display back to the Desktop it started on.'))
    if (run.missingDisplays?.length)
      ctx.io.err(
        cErr.yellow(
          `Not connected after waiting: ${run.missingDisplays.join(', ')}; run \`deskset apply\` once they are.`,
        ),
      )
  }
  return failed ? 1 : 0
}

export async function cmdSnapshot(a: ParsedArgs, ctx: Ctx): Promise<number> {
  noPositionals(a, 'deskset snapshot [--display [<name|uuid>]] [--yes] [--json]')
  const display = a.flags.get('display')
  const rt = ctx.runtime()
  const p = await rt.planSnapshot(display === undefined ? {} : { display })
  const confirm =
    display === undefined ? '' : display === true ? ' --display' : ` --display ${quote(display)}`
  return writeLayoutPlan(a, ctx, rt, p, `deskset snapshot${confirm} --yes`)
}

export async function cmdForget(a: ParsedArgs, ctx: Ctx): Promise<number> {
  noPositionals(a, 'deskset forget --display <name|uuid> [--yes] [--json]')
  const display = a.flags.get('display')
  if (typeof display !== 'string') throw new UsageError('forget needs --display <name|uuid>')
  const rt = ctx.runtime()
  const p = await rt.planForget(display)
  return writeLayoutPlan(a, ctx, rt, p, `deskset forget --display ${quote(display)} --yes`)
}

const quote = (s: string) => (/^[\w.-]+$/.test(s) ? s : `"${s.replace(/"/g, '\\"')}"`)

async function writeLayoutPlan(
  a: ParsedArgs,
  ctx: Ctx,
  rt: Runtime,
  p: SnapshotPlan,
  confirm: string,
): Promise<number> {
  const where = tildify(p.path, rt.paths.home)
  const write = p.previous === 'missing' || (p.needsConfirm && a.flags.has('yes'))
  if (write) await rt.writeSnapshot(p)
  const pending = p.needsConfirm && !write
  if (a.flags.has('json'))
    json(ctx.io, { path: p.path, written: write, changes: p.changes, layout: p.layout })
  else if (p.previous === 'missing') {
    const desktops = p.layout.displays.reduce((sum, d) => sum + d.desktops.length, 0)
    ctx.io.out(
      `${c.green('✓')} wrote ${where}: ${p.layout.displays.length} Display(s), ${desktops} Desktop(s). Check it with \`deskset status\`.`,
    )
  } else if (p.changes.length === 0) ctx.io.out(`${where} already matches the desk; nothing to write.`)
  else {
    ctx.io.out(`${write ? 'Wrote these changes to' : 'Changes to'} ${where}:`)
    for (const line of p.changes) ctx.io.out(`  ${line}`)
    if (pending) ctx.io.out(c.cyan(`\nWrite them with \`${confirm}\`.`))
  }
  // 10: the change is shown and waits for --yes; agents ask the user before adding it.
  return pending ? 10 : 0
}

export async function cmdDoctor(a: ParsedArgs, ctx: Ctx): Promise<number> {
  noPositionals(a, 'deskset doctor [--fix] [--yes] [--json]')
  if (a.flags.has('yes') && !a.flags.has('fix')) throw new UsageError('--yes only goes with --fix')
  const rt = ctx.runtime()
  let report = await rt.doctor()
  const fixes = a.flags.has('fix') ? fixableFindings(report) : []
  const { ids, change } = settingsFixes(fixes)
  const applied = fixes.length > 0 && a.flags.has('yes')
  if (applied) {
    await rt.fixSettings(ids)
    report = await rt.doctor()
  }
  const pending = fixes.length > 0 && !applied
  const fixList = fixes.map((f) => ({ id: f.id, change, applied }))
  if (a.flags.has('json')) json(ctx.io, { status: report.status, findings: report.findings, fixes: fixList })
  else {
    for (const line of doctorLines(report)) ctx.io.out(tildify(line, rt.paths.home))
    if (applied) ctx.io.out(`\n${c.green('✓')} ran \`${change}\``)
    else if (pending)
      ctx.io.out(`\n--fix would run:\n  ${change}\n${c.cyan('Run it with `deskset doctor --fix --yes`.')}`)
    else if (a.flags.has('fix')) ctx.io.out('\nNothing here can be fixed automatically.')
  }
  if (pending) return 10
  return report.status === 'fail' ? 1 : 0
}

function printInstall(ctx: Ctx, a: ParsedArgs, r: InstallResult, verb: 'install' | 'uninstall') {
  if (a.flags.has('json')) {
    json(ctx.io, r)
    return
  }
  const todo = r.changes.filter((ch) => ch.action !== 'unchanged')
  if (todo.length === 0) {
    ctx.io.out(verb === 'install' ? 'Already installed; nothing to change.' : 'Nothing to remove.')
    return
  }
  ctx.io.out(r.applied ? 'Done:' : `\`deskset ${verb}\` would:`)
  for (const ch of todo) ctx.io.out(`  ${ch.action} ${ch.path}`)
  if (!r.applied) ctx.io.out(c.cyan(`\nRun \`deskset ${verb} --yes\` to do it.`))
  else if (r.reloaded === false)
    ctx.io.out(
      c.cyan(
        verb === 'install'
          ? '\nHammerspoon has not loaded the new config yet, so the hotkey does not work: open Hammerspoon, or if it is open choose Reload Config in its menu bar menu.'
          : '\nHammerspoon still has the hotkey until it reloads its config: choose Reload Config in its menu bar menu, or quit Hammerspoon.',
      ),
    )
}

export async function cmdInstall(a: ParsedArgs, ctx: Ctx): Promise<number> {
  noPositionals(a, 'deskset install [--yes] [--json]')
  const r = await ctx.runtime().install({ yes: a.flags.has('yes') })
  printInstall(ctx, a, r, 'install')
  return !r.applied && r.changes.some((ch) => ch.action !== 'unchanged') ? 10 : 0
}

export async function cmdUninstall(a: ParsedArgs, ctx: Ctx): Promise<number> {
  noPositionals(a, 'deskset uninstall [--json]')
  printInstall(ctx, a, await ctx.runtime().uninstall(), 'uninstall')
  return 0
}

export async function cmdPlugins(a: ParsedArgs, ctx: Ctx): Promise<number> {
  const [action = 'list', ...ids] = a.positionals
  if (
    !['list', 'enable', 'disable'].includes(action) ||
    (action === 'list') !== (ids.length === 0) ||
    !ids.every(isPluginId)
  )
    throw new UsageError(
      'usage: deskset plugins [list | enable <id>... | disable <id>...]; run `deskset plugins` to see the IDs',
    )
  const { paths } = ctx.runtime()
  const host =
    action === 'list' ? await readPlugins(paths) : await setPlugins(paths, ids, action === 'enable')
  const plugins = host.list()
  if (a.flags.has('json')) json(ctx.io, { plugins })
  else {
    for (const p of plugins) {
      const status = p.enabled ? 'on' : p.configured ? `off (requires ${p.parent})` : 'off'
      ctx.io.out(`${p.id}  ${status}  ${p.description}`)
    }
    if (ids.includes('hotkey') || ids.includes('at-login'))
      ctx.io.out('Run `deskset install` to preview changes to the installed shortcut or login item.')
  }
  return 0
}

export async function cmdUi(a: ParsedArgs, ctx: Ctx): Promise<number> {
  noPositionals(a, 'deskset ui [--port <n>]')
  const raw = a.flags.get('port')
  let port: number | undefined
  if (raw !== undefined) {
    port = Number(raw)
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new UsageError(`--port must be a number from 1 to 65535, not "${String(raw)}"`)
  }
  const plugins = await readPlugins(ctx.runtime().paths)
  const { startPanelServer } = await plugins.load('panel')
  const server = await startPanelServer({
    runtime: ctx.runtime,
    log: (s) => ctx.io.err(s),
    port: port ?? plugins.panelPort,
  })
  if (server.reused) {
    ctx.io.out(`deskset panel is already running at ${server.url}`)
    return 0
  }
  ctx.io.out(`deskset panel: ${server.url}  (Ctrl+C to stop)`)
  await new Promise<void>((resolve) => {
    process.once('SIGINT', resolve)
    process.once('SIGTERM', resolve)
  })
  await server.close()
  return 0
}

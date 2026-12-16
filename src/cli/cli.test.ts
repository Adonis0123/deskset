// CLI tests: in-process with a fake desk and fake probes, plus one real child process for the entry point.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmod, link, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { DisplayResult, InstallResult, Layout, PlacementStatus } from '../core/types.ts'
import type { Runtime, RuntimeDeps } from '../runtime.ts'
import {
  FakeDesk,
  type FakeDisplay,
  fakeClock,
  fakeDefaults,
  fakeHammerspoon,
  fakeInstall,
  win,
} from '../testing/fake-desk.ts'
import { parseArgs } from './args.ts'
import { cmdInstall, cmdUninstall } from './commands.ts'
import { deskLines, planSummary } from './format.ts'
import { main } from './main.ts'

const MAIN = fileURLToPath(new URL('./main.ts', import.meta.url))
const SLACK = 'com.tinyspeck.slackmacgap'
const NOTION = 'notion.id'

interface Out {
  code: number
  out: string
  err: string
  /** stdout parsed as JSON. */
  json: Record<string, unknown>
}

async function withHome(fn: (home: string, layoutPath: string) => Promise<void>) {
  const home = await mkdtemp(join(tmpdir(), 'deskset-cli-'))
  try {
    await fn(home, join(home, '.config', 'deskset', 'layout.json'))
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}

async function deskset(home: string, args: string[], deps: RuntimeDeps = {}): Promise<Out> {
  let out = ''
  let err = ''
  const code = await main(args, {
    io: { out: (s) => (out += `${s}\n`), err: (s) => (err += `${s}\n`) },
    deps: {
      env: { HOME: home },
      hammerspoon: fakeHammerspoon(),
      install: fakeInstall(),
      run: fakeDefaults(false),
      clock: fakeClock(),
      ...deps,
    },
  })
  let json: Record<string, unknown> = {}
  try {
    json = JSON.parse(out)
  } catch {}
  return { code, out, err, json }
}

const displays = (): FakeDisplay[] => [
  {
    uuid: 'A',
    name: 'Built-in',
    current: 1,
    desktops: [
      { spaceId: 1, windows: [win(1, SLACK, { appName: 'Slack' })] },
      { spaceId: 2, windows: [] },
    ],
  },
]

const layout: Layout = {
  schemaVersion: 1,
  displays: [
    {
      uuid: 'A',
      name: 'Built-in',
      desktops: [
        { placements: [{ app: SLACK, name: 'Slack' }] },
        { placements: [{ app: NOTION, name: 'Notion' }] },
      ],
    },
    { uuid: 'GONE', name: 'Studio', desktops: [{ placements: [{ app: SLACK }] }] },
  ],
  ignore: ['com.apple.ActivityMonitor'],
}

async function writeJson(p: string, data: unknown) {
  await mkdir(join(p, '..'), { recursive: true })
  await writeFile(p, JSON.stringify(data), { mode: 0o600 })
}

describe('status', () => {
  it('prints the plan in a --json envelope and one line per Desktop for people', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const desk = new FakeDesk(displays())
      const r = await deskset(home, ['status', '--json'], { driver: desk })
      assert.equal(r.code, 0)
      assert.equal(r.json.schemaVersion, 1)
      assert.equal(r.json.layoutPath, path)
      const plan = r.json.plan as { displays: { desktops: { placements: { status: string }[] }[] }[] }
      assert.deepEqual(
        plan.displays.map((d) => d.desktops.map((x) => x.placements.map((p) => p.status))),
        [[['ok'], ['open']], [['display-missing']]],
      )
      assert.deepEqual(desk.calls, [], 'status changes nothing')

      const human = await deskset(home, ['status'], { driver: desk })
      assert.match(human.out, /Desktop 1: Slack ✓/)
      assert.match(human.out, /Desktop 2: Notion to open/)
      assert.match(human.out, /Studio not connected/)
      assert.match(human.out, /1 to open, .*Run `deskset apply`/)
    })
  })

  it('answers a missing layout with an error envelope that says what to do', async () => {
    await withHome(async (home) => {
      const r = await deskset(home, ['status', '--json'], { driver: new FakeDesk(displays()) })
      assert.equal(r.code, 1)
      assert.equal(r.json.schemaVersion, 1)
      assert.equal(r.json.code, 'layout-missing')
      assert.match(r.json.error as string, /run `deskset snapshot`/)
      const human = await deskset(home, ['status'], { driver: new FakeDesk(displays()) })
      assert.match(human.err, /^deskset: no layout at /)
    })
  })

  it('rejects unknown options as usage errors (exit 2)', async () => {
    await withHome(async (home) => {
      const r = await deskset(home, ['status', '--json', '--bogus'])
      assert.equal(r.code, 2)
      assert.deepEqual(r.json, { schemaVersion: 1, error: 'unknown option --bogus', code: 'usage' })
      assert.equal((await deskset(home, ['frobnicate'])).code, 2)
    })
  })

  it('returns usage JSON for unknown commands, including inherited property names', async () => {
    await withHome(async (home) => {
      for (const command of ['constructor', '__proto__', 'toString', 'frobnicate']) {
        const result = await deskset(home, [command, '--json'])
        assert.equal(result.code, 2)
        assert.equal(result.json.code, 'usage')
        assert.equal(result.json.schemaVersion, 1)
        assert.match(String(result.json.error), /unknown command.*--help/)
        assert.equal(result.err, '')
      }
    })
  })
})

describe('apply', () => {
  it('opens what is missing and reports per Placement', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const desk = new FakeDesk(displays())
      const r = await deskset(home, ['apply', '--json'], { driver: desk })
      assert.equal(r.code, 0)
      const result = r.json.result as {
        returnedToStart: boolean
        summary: string
        displays: { desktops: { placements: { status: string }[] }[] }[]
      }
      assert.deepEqual(
        result.displays.map((d) => d.desktops.map((x) => x.placements.map((p) => p.status))),
        [[['ok'], ['opened']], [['display-missing']]],
      )
      assert.equal(result.returnedToStart, true)
      assert.ok(desk.calls.includes(`open ${NOTION}`))
      assert.equal(desk.notifications.length, 1)
    })
  })

  it('exits 1 when a window did not appear', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const r = await deskset(home, ['apply'], { driver: new FakeDesk(displays(), { onOpen: 'never' }) })
      assert.equal(r.code, 1)
      assert.match(r.out, /Notion timed out/)
      assert.match(r.out, /1 timed out/)
    })
  })

  // The hotkey runs `apply --json` and notifies only for the error envelope: Apply notifies its own result.
  it('--json tells the hotkey whether Apply ran (result) or stopped before it (error)', async () => {
    await withHome(async (home, path) => {
      const missing = await deskset(home, ['apply', '--json'], { driver: new FakeDesk(displays()) })
      assert.equal(missing.code, 1)
      assert.equal(typeof missing.json.error, 'string')
      assert.equal(missing.json.result, undefined)
      await writeJson(path, layout)
      const desk = new FakeDesk(displays(), { onOpen: 'never' })
      const timedOut = await deskset(home, ['apply', '--json'], { driver: desk })
      assert.equal(timedOut.code, 1)
      assert.equal(timedOut.json.error, undefined)
      assert.ok(timedOut.json.result)
      assert.equal(desk.notifications.length, 1)
    })
  })

  it('--dry-run is status: it reads and changes nothing', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const desk = new FakeDesk(displays())
      const r = await deskset(home, ['apply', '--dry-run', '--json'], { driver: desk })
      assert.equal(r.code, 0)
      assert.ok(r.json.plan)
      assert.deepEqual(desk.calls, [])
      assert.deepEqual(desk.notifications, [])
    })
  })

  it('--at-login waits for Hammerspoon and the Displays, then applies with what is connected', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const desk = new FakeDesk(displays())
      const clock = fakeClock()
      const r = await deskset(home, ['apply', '--at-login', '--json'], {
        driver: desk,
        clock,
        hammerspoon: { ...fakeHammerspoon(), ipc: async () => clock.now() >= 2000 },
      })
      assert.equal(r.code, 0)
      assert.deepEqual(r.json.missingDisplays, ['GONE'])
      assert.ok(clock.now() >= 22_000, 'waited for Hammerspoon, then 20 s for the Display')
      assert.ok(desk.calls.includes(`open ${NOTION}`))
    })
  })

  it('--at-login gives up with an error envelope when Hammerspoon never answers', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const desk = new FakeDesk(displays())
      const r = await deskset(home, ['apply', '--at-login', '--json'], {
        driver: desk,
        hammerspoon: fakeHammerspoon({ ipc: false }),
      })
      assert.equal(r.code, 1)
      assert.equal(r.json.code, 'hammerspoon-not-ready')
      assert.deepEqual(desk.calls, [])
    })
  })
})

describe('snapshot', () => {
  it('writes a new file at once, then shows changes and exits 10 until --yes, keeping ignore', async () => {
    await withHome(async (home, path) => {
      const desk = new FakeDesk(displays())
      const first = await deskset(home, ['snapshot', '--json'], { driver: desk })
      assert.equal(first.code, 0)
      assert.equal(first.json.written, true)
      const written = JSON.parse(await readFile(path, 'utf8')) as Layout
      assert.deepEqual(written.displays[0]!.desktops, [
        { placements: [{ app: SLACK, name: 'Slack' }] },
        { placements: [] },
      ])

      // Someone adds an ignore entry; then the desk changes.
      written.ignore = ['com.apple.ActivityMonitor']
      await writeFile(path, JSON.stringify(written))
      const before = await readFile(path, 'utf8')
      desk.displays[0]!.desktops[1]!.windows.push(win(5, NOTION, { appName: 'Notion' }))
      desk.displays[0]!.desktops[1]!.windows.push(win(6, 'com.apple.ActivityMonitor'))

      const pending = await deskset(home, ['snapshot'], { driver: desk })
      assert.equal(pending.code, 10)
      assert.match(pending.out, /\+ Built-in · Desktop 2: Notion/)
      assert.match(pending.out, /deskset snapshot --yes/)
      assert.equal(await readFile(path, 'utf8'), before, 'nothing written without --yes')

      const json = await deskset(home, ['snapshot', '--json'], { driver: desk })
      assert.equal(json.code, 10)
      assert.equal(json.json.written, false)
      assert.deepEqual(json.json.changes, ['+ Built-in · Desktop 2: Notion'])

      const yes = await deskset(home, ['snapshot', '--yes'], { driver: desk })
      assert.equal(yes.code, 0)
      const after = JSON.parse(await readFile(path, 'utf8')) as Layout
      assert.deepEqual(after.ignore, ['com.apple.ActivityMonitor'])
      assert.deepEqual(after.displays[0]!.desktops[1]!.placements, [{ app: NOTION, name: 'Notion' }])

      const same = await deskset(home, ['snapshot'], { driver: desk })
      assert.equal(same.code, 0)
      assert.match(same.out, /already matches/)
    })
  })
})

describe('snapshot --display and forget', () => {
  const withNew = (): FakeDisplay[] => [
    ...displays(),
    {
      uuid: 'NEW',
      name: 'Office Monitor',
      current: 9,
      desktops: [{ spaceId: 9, windows: [win(9, NOTION, { appName: 'Notion' })] }],
    },
  ]

  it('keeps a Display that is not connected when the whole desk is snapshotted', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const r = await deskset(home, ['snapshot', '--yes', '--json'], { driver: new FakeDesk(withNew()) })
      assert.equal(r.code, 0)
      const after = JSON.parse(await readFile(path, 'utf8')) as Layout
      assert.deepEqual(
        after.displays.map((d) => d.uuid),
        ['A', 'GONE', 'NEW'],
      )
    })
  })

  it('adds only the New Displays with --display alone, and one by name with --display <name>', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const desk = new FakeDesk(withNew())
      const all = await deskset(home, ['snapshot', '--display'], { driver: desk })
      assert.equal(all.code, 10)
      assert.deepEqual(all.out.match(/^ {2}.*$/gm), [
        '  + Display Office Monitor (NEW) with 1 Desktop',
        '  + Office Monitor · Desktop 1: Notion',
      ])
      assert.match(all.out, /deskset snapshot --display --yes/)

      const one = await deskset(home, ['snapshot', '--display', 'office monitor', '--yes', '--json'], {
        driver: desk,
      })
      assert.equal(one.code, 0)
      const after = JSON.parse(await readFile(path, 'utf8')) as Layout
      assert.deepEqual(
        after.displays.slice(0, 2),
        layout.displays,
        'the other Displays are left as they were',
      )
      assert.equal(after.displays[2]!.name, 'Office Monitor')
    })
  })

  it('says which Displays exist when --display matches none', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const r = await deskset(home, ['snapshot', '--display', 'Dell', '--json'], {
        driver: new FakeDesk(withNew()),
      })
      assert.equal(r.code, 1)
      assert.equal(r.json.code, 'display-not-found')
      assert.match(r.json.error as string, /use one of: Built-in \(A\), Office Monitor \(NEW\)/)
    })
  })

  it('forget shows the removal and exits 10, then removes the Display with --yes', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const desk = new FakeDesk(displays())
      const pending = await deskset(home, ['forget', '--display', 'Studio'], { driver: desk })
      assert.equal(pending.code, 10)
      assert.match(pending.out, /- Display Studio \(GONE\) with 1 Desktop/)
      assert.match(pending.out, /deskset forget --display Studio --yes/)
      const yes = await deskset(home, ['forget', '--display', 'Studio', '--yes'], { driver: desk })
      assert.equal(yes.code, 0)
      const after = JSON.parse(await readFile(path, 'utf8')) as Layout
      assert.deepEqual(
        after.displays.map((d) => d.uuid),
        ['A'],
      )
      const usage = await deskset(home, ['forget'], { driver: desk })
      assert.equal(usage.code, 2)
    })
  })
})

describe('doctor', () => {
  it('exits 1 only for fail Findings and lists them in --json', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const r = await deskset(home, ['doctor', '--json'], { driver: new FakeDesk(displays()) })
      assert.equal(r.code, 0)
      assert.equal(r.json.status, 'ok', 'a Display that is not connected is not a problem (ADR-0005)')
      assert.deepEqual(r.json.fixes, [])
      const bad = await deskset(home, ['doctor', '--json'], {
        driver: new FakeDesk(displays()),
        hammerspoon: fakeHammerspoon({ running: false }),
      })
      assert.equal(bad.code, 1)
      assert.equal(bad.json.status, 'fail')
    })
  })

  it('--fix shows the change and exits 10; --fix --yes turns the Mission Control setting off and restarts the Dock once', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      const run = fakeDefaults(undefined)
      const deps = { driver: new FakeDesk(displays()), run }

      const plain = await deskset(home, ['doctor'], deps)
      assert.equal(plain.code, 1)
      assert.match(plain.out, /✗ "Automatically rearrange Spaces/)

      const shown = await deskset(home, ['doctor', '--fix'], deps)
      assert.equal(shown.code, 10)
      assert.match(shown.out, /defaults write com\.apple\.dock mru-spaces -bool false && killall Dock/)
      assert.match(shown.out, /deskset doctor --fix --yes/)
      assert.equal(
        run.calls.some((c) => c.startsWith('defaults write') || c.startsWith('killall')),
        false,
      )

      const json = await deskset(home, ['doctor', '--fix', '--json'], deps)
      assert.equal(json.code, 10)
      const change = 'defaults write com.apple.dock mru-spaces -bool false && killall Dock'
      assert.deepEqual(json.json.fixes, [{ id: 'settings.mru-spaces', change, applied: false }])

      const yes = await deskset(home, ['doctor', '--fix', '--yes', '--json'], deps)
      assert.equal(yes.code, 0)
      assert.equal(run.value('mru-spaces'), false)
      assert.equal(run.calls.filter((c) => c === 'killall Dock').length, 1)
      assert.equal((yes.json.fixes as { applied: boolean }[])[0]!.applied, true)
      const settings = (yes.json.findings as { id: string; level: string }[]).filter((f) =>
        f.id.startsWith('settings.'),
      )
      assert.deepEqual(
        settings.map((f) => f.level),
        ['ok'],
      )
    })
  })

  it('--yes without --fix is a usage error', async () => {
    await withHome(async (home) => {
      assert.equal((await deskset(home, ['doctor', '--yes'])).code, 2)
    })
  })
})

describe('install and ui', () => {
  it('install without --yes lists the files it would write and exits 10', async () => {
    await withHome(async (home) => {
      const r = await deskset(home, ['install', '--json'])
      assert.equal(r.code, 10)
      assert.equal(r.json.applied, false)
      assert.deepEqual(
        (r.json.changes as { path: string; action: string }[]).map((c) => `${c.action} ${c.path}`),
        ['create ~/.hammerspoon/init.lua', 'create ~/Library/LaunchAgents/dev.deskset.at-login.plist'],
      )
    })
  })

  it('ui validates --port before starting', async () => {
    await withHome(async (home) => {
      const r = await deskset(home, ['ui', '--port', 'abc'])
      assert.equal(r.code, 2)
      assert.match(r.err, /--port must be a number/)
    })
  })
})

describe('entry point', () => {
  function spawnDeskset(args: string[], env: Record<string, string>) {
    return new Promise<{ code: number | null; out: string; err: string }>((resolve) => {
      const child = spawn(process.execPath, [MAIN, ...args], {
        env: { PATH: process.env.PATH ?? '', ...env },
      })
      let out = ''
      let err = ''
      child.stdout.on('data', (d: Buffer) => (out += d))
      child.stderr.on('data', (d: Buffer) => (err += d))
      child.on('exit', (code) => resolve({ code, out, err }))
    })
  }

  it('runs as a program: help, version and a --json error without touching the desk', async () => {
    await withHome(async (home) => {
      const env = { HOME: home, DESKSET_LAYOUT: join(home, 'none.json') }
      const help = await spawnDeskset(['--help'], env)
      assert.equal(help.code, 0)
      assert.match(help.out, /deskset status/)
      const version = await spawnDeskset(['--version'], env)
      assert.match(version.out.trim(), /^\d+\.\d+\.\d+$/)
      const r = await spawnDeskset(['status', '--json'], env)
      assert.equal(r.code, 1)
      const body = JSON.parse(r.out) as Record<string, unknown>
      assert.deepEqual(Object.keys(body), ['schemaVersion', 'error', 'code'])
      assert.equal(body.code, 'layout-missing')
    })
  })
})

describe('install output', () => {
  const run = async (cmd: typeof cmdInstall, argv: string[], r: InstallResult) => {
    let out = ''
    const runtime = { install: async () => r, uninstall: async () => r } as unknown as Runtime
    const code = await cmd(parseArgs(argv, ['yes', 'json']), {
      io: { out: (s) => (out += `${s}\n`), err: (s) => (out += `${s}\n`) },
      runtime: () => runtime,
    })
    return { code, out }
  }
  const changes = (action: 'create' | 'remove') => [{ path: '~/.hammerspoon/init.lua', action }]

  it('says how to load the hotkey when Hammerspoon could not reload after install', async () => {
    const r = await run(cmdInstall, ['--yes'], { applied: true, changes: changes('create'), reloaded: false })
    assert.equal(r.code, 0)
    assert.match(r.out, /Done:\n {2}create ~\/\.hammerspoon\/init\.lua/)
    assert.match(r.out, /open Hammerspoon, or if it is open choose Reload Config/)
    const ok = await run(cmdInstall, ['--yes'], { applied: true, changes: changes('create'), reloaded: true })
    assert.doesNotMatch(ok.out, /Reload Config/)
  })

  it('says the hotkey stays until Hammerspoon reloads after uninstall, and keeps reloaded in --json', async () => {
    const r = await run(cmdUninstall, [], { applied: true, changes: changes('remove'), reloaded: false })
    assert.match(r.out, /still has the hotkey.*Reload Config/)
    const j = await run(cmdUninstall, ['--json'], {
      applied: true,
      changes: changes('remove'),
      reloaded: false,
    })
    assert.equal((JSON.parse(j.out) as InstallResult).reloaded, false)
  })
})

describe('format', () => {
  it('names needs-new-window and says what to do about it', () => {
    const displays: DisplayResult<PlacementStatus>[] = [
      {
        uuid: 'A',
        name: 'Built-in',
        connected: true,
        desktopsFound: 1,
        desktops: [
          {
            index: 1,
            spaceId: 1,
            placements: [{ placement: { app: SLACK, name: 'Slack' }, status: 'needs-new-window' }],
          },
        ],
      },
    ]
    assert.match(deskLines(displays).join('\n'), /Slack open another window by hand/)
    assert.match(planSummary(displays), /1 to open by hand .*⌘N/)
  })
})

describe('private plugins', () => {
  it('lists effective plugins without creating files, keeps preferences across parent changes', async () => {
    await withHome(async (home) => {
      const config = join(home, '.config', 'deskset', 'config.json')
      const list = await deskset(home, ['plugins', '--json'])
      assert.equal(list.code, 0)
      assert.equal(list.json.schemaVersion, 1)
      assert.ok(!list.out.includes(home))
      await assert.rejects(readFile(config), { code: 'ENOENT' })
      const off = await deskset(home, ['plugins', 'disable', 'automation', 'window-fit', '--json'])
      assert.equal(off.code, 0)
      assert.equal((await stat(config)).mode & 0o777, 0o600)
      assert.equal((await stat(join(config, '..'))).mode & 0o777, 0o700)
      const plugins = off.json.plugins as { id: string; enabled: boolean; configured: boolean }[]
      assert.deepEqual(
        plugins.filter((p) => p.id === 'direct-move').map((p) => [p.enabled, p.configured]),
        [[false, true]],
      )
      assert.equal((await deskset(home, ['plugins', 'enable', 'automation'])).code, 0)
      assert.deepEqual(JSON.parse(await readFile(config, 'utf8')), {
        schemaVersion: 1,
        plugins: { 'window-fit': false },
      })
      const before = await readFile(config, 'utf8')
      for (const id of ['__proto__', 'toString', 'constructor', './some-file']) {
        const bad = await deskset(home, ['plugins', 'disable', 'notifications', id, '--json'])
        assert.equal(bad.code, 2)
        assert.equal(bad.json.code, 'usage')
        assert.equal(await readFile(config, 'utf8'), before)
      }
    })
  })

  it('allows status and dry runs while automation is off and refuses real operations before calling the driver', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, layout)
      await writeJson(join(home, '.config', 'deskset', 'config.json'), {
        schemaVersion: 1,
        plugins: { automation: false },
      })
      const desk = new FakeDesk(displays())
      const defaults = fakeDefaults(true)
      const deps = { driver: desk, run: defaults }
      for (const args of [['apply'], ['apply', '--at-login'], ['install']]) {
        const out = await deskset(home, [...args, '--json'], deps)
        assert.equal(out.json.code, 'plugin-disabled')
        assert.equal(out.code, 1)
      }
      const dry = await deskset(home, ['apply', '--dry-run', '--json'], deps)
      assert.equal(dry.code, 0)
      const check = await deskset(home, ['doctor', '--fix', '--yes', '--json'], deps)
      assert.equal(check.code, 0)
      assert.ok(
        !(check.json.findings as { id: string }[]).some((f) => /^(install|hammerspoon|settings)/.test(f.id)),
      )
      assert.deepEqual(defaults.calls, [])
      assert.deepEqual(desk.calls, [])
    })
  })

  it('does not read or replace linked preferences', async () => {
    await withHome(async (home, path) => {
      await writeJson(path, { schemaVersion: 1, plugins: { panel: false } })
      const cfg = join(home, '.config', 'deskset', 'config.json')
      await symlink(path, cfg)
      for (const args of [['plugins'], ['plugins', 'enable', 'panel']]) {
        const r = await deskset(home, [...args, '--json'])
        assert.equal(r.json.code, 'config-invalid')
      }
      assert.deepEqual(JSON.parse(await readFile(path, 'utf8')).plugins, { panel: false })
    })
  })

  it('refuses shared or multiply linked preferences even when their JSON is valid', async () => {
    await withHome(async (home) => {
      const cfg = join(home, '.config', 'deskset', 'config.json')
      await writeJson(cfg, { schemaVersion: 1, plugins: {} })
      await chmod(cfg, 0o644)
      assert.equal((await deskset(home, ['plugins', '--json'])).json.code, 'config-invalid')
      await chmod(cfg, 0o600)
      await link(cfg, join(home, 'copy.json'))
      assert.equal(
        (await deskset(home, ['plugins', 'disable', 'panel', '--json'])).json.code,
        'config-invalid',
      )
      assert.deepEqual(JSON.parse(await readFile(cfg, 'utf8')).plugins, {})
    })
  })

  it('rejects invalid preferences without exposing them or applying a layout', async () => {
    await withHome(async (home, path) => {
      const cfg = join(home, '.config', 'deskset', 'config.json')
      await writeJson(path, layout)
      const desk = new FakeDesk(displays())
      for (const value of [
        { schemaVersion: 2, plugins: {} },
        { schemaVersion: 1, plugins: { notifications: 'PRIVATE_VALUE' } },
        { schemaVersion: 1, plugins: { PRIVATE_VALUE: true } },
        { schemaVersion: 1, plugins: {}, module: 'PRIVATE_VALUE' },
      ]) {
        await writeJson(cfg, value)
        const result = await deskset(home, ['apply', '--json'], { driver: desk })
        assert.equal(result.json.code, 'config-invalid')
        assert.ok(!result.out.includes('PRIVATE_VALUE'))
        assert.deepEqual(desk.calls, [])
      }
    })
  })
})

describe('plugin integration', () => {
  it('skips disabled launch sources and still restores on demand, without disabled providers', async () => {
    await withHome(async (home, path) => {
      const desk = new FakeDesk(
        displays().map((d) => ({ ...d, current: 0 })),
        { directMove: true },
      )
      let probes = 0
      desk.canMoveDirectly = async () => {
        probes++
        return true
      }
      await writeJson(path, layout)
      const choice = await deskset(home, [
        'plugins',
        'disable',
        'at-login',
        'hotkey',
        'direct-move',
        'window-fit',
        'notifications',
      ])
      assert.equal(choice.code, 0)
      for (const origin of ['--hotkey', '--at-login']) {
        const blocked = await deskset(home, ['apply', origin, '--json'], { driver: desk })
        assert.equal(blocked.json.code, 'plugin-disabled')
      }
      assert.equal(desk.reads, 0)
      const applied = await deskset(home, ['apply', '--json'], { driver: desk })
      assert.equal(applied.code, 0)
      assert.equal(probes, 0)
      assert.ok(desk.calls.includes(`open ${NOTION}`))
      assert.ok(desk.calls.some((call) => call.startsWith('step ')))
      assert.ok(!desk.calls.some((call) => /^(fit |maximize |direct-move )/.test(call)))
      assert.equal(desk.notifications.length, 0)
    })
  })

  it('keeps missing Desktops missing and does not remove extras when syncing is disabled', async () => {
    await withHome(async (home, path) => {
      const desk = new FakeDesk([
        { uuid: 'A', desktops: [{ spaceId: 1, windows: [win(1, SLACK)] }] },
        {
          uuid: 'GONE',
          desktops: [
            { spaceId: 2, windows: [win(2, SLACK)] },
            { spaceId: 3, windows: [] },
          ],
        },
      ])
      await writeJson(path, layout)
      await deskset(home, ['plugins', 'disable', 'desktop-sync'])
      const applied = await deskset(home, ['apply', '--json'], { driver: desk })
      assert.equal(applied.code, 0)
      assert.match(applied.out, /desktop-missing/)
      assert.deepEqual(desk.calls, [])
      assert.equal(desk.displays[1]?.desktops.length, 2)
    })
  })

  it('never loads a preference from the layout folder and refuses colliding paths', async () => {
    await withHome(async (home, path) => {
      const env = { HOME: home, XDG_CONFIG_HOME: join(home, 'settings'), DESKSET_LAYOUT: path }
      const other = join(home, '.config', 'deskset', 'config.json')
      await writeJson(other, { schemaVersion: 1, plugins: { panel: false } })
      const r = await deskset(home, ['plugins', 'disable', 'notifications', '--json'], { env })
      assert.equal(r.code, 0)
      const privateFile = join(env.XDG_CONFIG_HOME, 'deskset', 'config.json')
      const saved = await readFile(privateFile, 'utf8')
      assert.deepEqual(JSON.parse(saved), { schemaVersion: 1, plugins: { notifications: false } })
      assert.deepEqual(JSON.parse(await readFile(other, 'utf8')).plugins, { panel: false })
      const bad = { ...env, DESKSET_LAYOUT: privateFile }
      const desk = new FakeDesk(displays())
      for (const args of [
        ['plugins', 'enable', 'notifications'],
        ['snapshot', '--yes'],
      ]) {
        const got = await deskset(home, [...args, '--json'], { env: bad, driver: desk })
        assert.equal(got.json.code, 'config-invalid')
      }
      assert.equal(desk.reads, 0)
      assert.equal(await readFile(privateFile, 'utf8'), saved)
    })
  })

  it('preserves private port preferences and rejects malformed configurations before binding', async () => {
    await withHome(async (home) => {
      const file = join(home, '.config', 'deskset', 'config.json')
      await writeJson(file, { schemaVersion: 1, plugins: { panel: false }, panelPort: 48123 })
      const r = await deskset(home, ['plugins', 'disable', 'hotkey', '--json'])
      assert.ok(!r.out.includes('48123'))
      assert.equal(JSON.parse(await readFile(file, 'utf8')).panelPort, 48123)
      assert.equal((await deskset(home, ['ui'])).code, 1)
      for (const panelPort of [0, 65536, 1.5, '48123', null]) {
        await writeJson(file, { schemaVersion: 1, plugins: {}, panelPort })
        assert.equal((await deskset(home, ['plugins', '--json'])).json.code, 'config-invalid')
      }
    })
  })
})

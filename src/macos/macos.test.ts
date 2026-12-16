import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { UserError } from '../core/errors.ts'
import type { DeskState } from '../core/types.ts'
import { createPlugins } from '../plugins/registry.ts'
import { fakeClock, win } from '../testing/fake-desk.ts'
import { lastProfile } from './browser-profiles.ts'
import { createDeskMover } from './desk-move.ts'
import { readDesk } from './desk-read.ts'
import { createDriver, openArgs, safari } from './driver.ts'
import { hsError, luaString } from './hammerspoon.ts'
import { createInstallProbe, install, LABEL, MARKER, uninstall } from './install.ts'
import { nativeBinary, runFile } from './native.ts'
import { LineWorker } from './worker.ts'

async function withTemp(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'deskset-macos-'))
  try {
    await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** An executable shell script standing in for a real tool. */
async function stub(dir: string, name: string, body: string): Promise<string> {
  const path = join(dir, name)
  await writeFile(path, `#!/bin/sh\n${body}\n`)
  await chmod(path, 0o755)
  return path
}

describe('openArgs', () => {
  it('opens a new Chrome window, with or without a URL', () => {
    assert.deepEqual(openArgs({ app: 'com.google.Chrome', url: 'https://x.example/' }, '/h'), [
      '-n',
      '-b',
      'com.google.Chrome',
      '--args',
      '--new-window',
      'https://x.example/',
    ])
    assert.deepEqual(openArgs({ app: 'com.google.Chrome' }, '/h'), [
      '-n',
      '-b',
      'com.google.Chrome',
      '--args',
      '--new-window',
    ])
  })

  it('opens other apps by bundle id and expands ~ in a path', () => {
    assert.deepEqual(openArgs({ app: 'com.microsoft.VSCode', path: '~/work/p' }, '/h'), [
      '-b',
      'com.microsoft.VSCode',
      '/h/work/p',
    ])
    assert.deepEqual(openArgs({ app: 'com.tencent.ugit' }, '/h'), ['-b', 'com.tencent.ugit'])
  })

  it('names the profile for a Chromium browser, so the profile picker does not swallow the window', () => {
    assert.deepEqual(openArgs({ app: 'com.google.Chrome', url: 'https://x.example/' }, '/h', 'Default'), [
      '-n',
      '-b',
      'com.google.Chrome',
      '--args',
      '--new-window',
      '--profile-directory=Default',
      'https://x.example/',
    ])
  })
})

describe('lastProfile', () => {
  const state = (json: string) => (file: string) => {
    assert.equal(file, '/h/Library/Application Support/Google/Chrome/Local State')
    return json
  }
  it("reads the browser's last used profile", () => {
    assert.equal(
      lastProfile('com.google.Chrome', '/h', state('{"profile":{"last_used":"Profile 2"}}')),
      'Profile 2',
    )
  })
  it('gives nothing for another app, a missing file or an odd name', () => {
    assert.equal(
      lastProfile('com.tencent.ugit', '/h', () => '{}'),
      undefined,
    )
    assert.equal(
      lastProfile('com.google.Chrome', '/h', () => {
        throw new Error('ENOENT')
      }),
      undefined,
    )
    assert.equal(lastProfile('com.google.Chrome', '/h', state('{"profile":{"last_used":"../x"}}')), undefined)
  })
})

describe('window availability', () => {
  it('waits only for the requested window when Accessibility lags behind the native reader', async () => {
    for (const cmd of ['fit', 'maximize', 'toScreen']) {
      const clock = fakeClock()
      const calls: string[] = []
      const driver = createDriver(
        { HOME: '/h' },
        {
          clock,
          hs: async (lua) => {
            calls.push(lua)
            return calls.length === 3 ? 'ok' : 'no-window'
          },
        },
      )
      if (cmd === 'fit') await driver.fitWindow!(36, 'B')
      else if (cmd === 'maximize') await driver.maximize(36)
      else await driver.bringToDisplay(36, 'B')
      assert.equal(clock.slept, 150)
      assert.equal(calls.length, 3)
      assert.ok(calls.every((c) => c === calls[0] && c.startsWith(`return deskset.${cmd}(36`)))
    }
  })

  it('bounds the window wait and never retries a missing Display', async () => {
    for (const reply of ['no-window', 'no-display']) {
      const clock = fakeClock()
      let calls = 0
      const driver = createDriver(
        { HOME: '/h' },
        {
          clock,
          hs: async () => {
            calls++
            return reply
          },
        },
      )
      await assert.rejects(driver.fitWindow!(42, 'B'), new RegExp(reply))
      assert.equal(calls, reply === 'no-window' ? 5 : 1)
      assert.equal(clock.slept, reply === 'no-window' ? 750 : 0)
    }
  })
})

describe('moveWindow', () => {
  const NOTION = 'notion.id'

  it('leaves Dock assignments alone if the active Desktop changed before the move', async () => {
    const { driver, calls } = setup('A')
    await assert.rejects(driver.moveWindow(2, NOTION, 'B', 99), /target Desktop/)
    assert.deepEqual(calls, [])
  })

  it('does not follow a change of focus when checking where a Dock move landed', async () => {
    let assigned = false
    const calls: string[] = []
    const driver = createDriver(
      { HOME: '/h' },
      {
        clock: fakeClock(),
        read: async () => ({
          displays: [
            {
              uuid: 'A',
              name: 'A',
              builtIn: true,
              currentSpaceId: assigned ? 12 : 11,
              desktops: [
                { spaceId: 11, windows: [] },
                { spaceId: 12, windows: [win(2, NOTION)] },
              ],
            },
          ],
        }),
        hs: async (lua) => {
          assigned = true
          calls.push(lua)
          return 'ok'
        },
      },
    )
    await assert.rejects(driver.moveWindow(2, NOTION, 'A', 11), /did not arrive/)
    assert.equal(calls.length, 2)
    assert.match(calls[1]!, /, 0, 1\)/)
  })

  it('never assigns the whole app if the planned window vanished, changed app or gained a sibling', async () => {
    for (const windows of [[], [win(2, 'other.app')], [win(3, NOTION)], [win(2, NOTION), win(3, NOTION)]]) {
      const calls: string[] = []
      const driver = createDriver(
        { HOME: '/h' },
        {
          clock: fakeClock(),
          read: async () => ({
            displays: [
              { uuid: 'A', name: 'A', builtIn: true, currentSpaceId: 1, desktops: [{ spaceId: 1, windows }] },
            ],
          }),
          hs: async (lua) => {
            calls.push(lua)
            return 'ok'
          },
        },
      )
      await assert.rejects(driver.moveWindow(2, NOTION, 'A'), /only window/)
      assert.deepEqual(calls, [])
    }
  })

  /**
   * A driver over two Displays, A and B (Mission Control numbers 1 and 2), with window 2 of Notion on `from`. `hs`
   * records each call as `assign <n>` or `position <uuid>`; the Dock moves the window when assigned unless it `stays`.
   */
  function setup(
    from: 'A' | 'B',
    o: { stays?: boolean; answer?: (call: string) => string | undefined } = {},
  ) {
    const calls: string[] = []
    let where = from
    const read = async (): Promise<DeskState> => ({
      displays: (['A', 'B'] as const).map((uuid, i) => ({
        uuid,
        name: uuid,
        builtIn: i === 0,
        currentSpaceId: i + 1,
        desktops: [{ spaceId: i + 1, windows: where === uuid ? [win(2, NOTION)] : [] }],
      })),
    })
    const hs = async (lua: string) => {
      const [, fn, args] = lua.match(/deskset\.(\w+)\((.*)\)/)!
      const call =
        fn === 'assign' ? `assign ${args!.split(', ')[1]}` : `${fn} ${JSON.parse(args!.split(', ')[1]!)}`
      calls.push(call)
      const answer = o.answer?.(call) ?? 'ok'
      const n = Number(call.split(' ')[1])
      if (fn === 'assign' && n > 0 && answer === 'ok' && !o.stays) where = n === 1 ? 'A' : 'B'
      return answer
    }
    return { calls, driver: createDriver({}, { hs, read, clock: fakeClock() }) }
  }

  it('assigns the app to the Display, waits for the window, clears the assignment and fits nothing on the same Display', async () => {
    const { calls, driver } = setup('A')
    assert.equal(await driver.moveWindow(2, NOTION, 'A'), undefined)
    assert.deepEqual(calls, ['assign 1', 'assign 0'])
  })

  it('only repositions an existing window after clearing the assignment, never fills the Display', async () => {
    const { calls, driver } = setup('A')
    assert.equal(await driver.moveWindow(2, NOTION, 'B'), undefined)
    assert.deepEqual(calls, ['assign 2', 'assign 0', 'position B'])
  })

  it('resolves with a note when the moved window could not be fitted', async () => {
    const { driver } = setup('A', { answer: (c) => (c.startsWith('position') ? 'no-window' : undefined) })
    assert.match(
      (await driver.moveWindow(2, NOTION, 'B'))!,
      /moved, but could not fit it to this Display \(no-window\)/,
    )
  })

  it('tries clearing again while the Dock menu did not open, and gives up after three tries', async () => {
    let misses = 1
    const once = setup('A', { answer: (c) => (c === 'assign 0' && misses-- > 0 ? 'no-menu' : undefined) })
    assert.equal(await once.driver.moveWindow(2, NOTION, 'B'), undefined)
    assert.deepEqual(once.calls, ['assign 2', 'assign 0', 'assign 0', 'position B'])
    const stuck = setup('A', { answer: (c) => (c === 'assign 0' ? 'no-menu' : undefined) })
    await assert.rejects(
      stuck.driver.moveWindow(2, NOTION, 'B'),
      /could not clear the Dock assignment \(no-menu\)/,
    )
    assert.deepEqual(stuck.calls, ['assign 2', 'assign 0', 'assign 0', 'assign 0'])
  })

  it('still clears the assignment when the window does not arrive, then throws', async () => {
    const { calls, driver } = setup('A', { stays: true })
    await assert.rejects(driver.moveWindow(2, NOTION, 'B'), /the window did not arrive/)
    assert.deepEqual(calls, ['assign 2', 'assign 0'])
  })

  it('retries a rejected clear and explains how to recover if the Dock keeps refusing', async () => {
    const { calls, driver } = setup('A', { answer: (c) => (c === 'assign 0' ? 'clear-failed' : undefined) })
    await assert.rejects(driver.moveWindow(2, NOTION, 'B'), /could not clear .*back to None/)
    assert.deepEqual(calls, ['assign 2', 'assign 0', 'assign 0', 'assign 0'])
  })

  it("leaves an assignment of the person's own alone", async () => {
    const { calls, driver } = setup('A', { answer: (c) => (c === 'assign 2' ? 'assigned' : undefined) })
    await assert.rejects(driver.moveWindow(2, NOTION, 'B'), /Desktop assignment of its own/)
    assert.deepEqual(calls, ['assign 2'])
  })
})

describe('luaString', () => {
  it('escapes quotes, backslashes and newlines', () => {
    assert.equal(luaString('a"b\\c\nd'), '"a\\"b\\\\c\\nd"')
  })
})

describe('install and uninstall', () => {
  const withHome = async (fn: (home: string) => Promise<void>) => {
    const home = await mkdtemp(join(tmpdir(), 'deskset-install-'))
    try {
      await fn(home)
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  }
  const noReload = async () => {}
  const lua = (home: string) => join(home, '.hammerspoon', 'init.lua')
  const agent = (home: string) => join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`)

  it('keeps IPC but skips hotkey and login installation when those plugins are off', async () => {
    await withHome(async (home) => {
      const env = { HOME: home }
      await mkdir(join(agent(home), '..'), { recursive: true })
      await writeFile(agent(home), 'unrelated login item')
      const opts = { yes: true, env, reload: noReload, hotkey: false, atLogin: false }
      const done = await install(opts)
      assert.equal(done.changes.length, 1)
      assert.equal(await readFile(agent(home), 'utf8'), 'unrelated login item')
      const init = await readFile(lua(home), 'utf8')
      assert.match(init, /hs[.]ipc/)
      assert.doesNotMatch(init, /hotkey =/)
      assert.match(init, /atLogin = false/)
      assert.equal(await createInstallProbe(env, opts).initLua(), 'installed')
      assert.equal(await createInstallProbe(env).initLua(), 'outdated')
      assert.equal((await install(opts)).applied, false)
    })
  })

  it('only passes absolute XDG directories to login and hotkey processes', async () => {
    await withHome(async (home) => {
      const env = {
        HOME: home,
        XDG_CONFIG_HOME: join(home, 'a & b'),
        XDG_CACHE_HOME: 'rel',
        DESKSET_LAYOUT: 'temporary.json',
        OTHER: 'PRIVATE_VALUE',
      }
      await install({ yes: true, env, reload: noReload })
      const init = await readFile(lua(home), 'utf8')
      const plist = await readFile(agent(home), 'utf8')
      assert.match(init, /XDG_CONFIG_HOME = ".*a & b"/)
      assert.match(plist, /<key>XDG_CONFIG_HOME<\/key><string>.*a &amp; b/)
      for (const text of [init, plist])
        assert.doesNotMatch(text, /PRIVATE_VALUE|XDG_CACHE_HOME|DESKSET_LAYOUT|temporary.json/)
      assert.equal(await createInstallProbe(env).launchAgent(), 'installed')
    })
  })

  it('shows the changes without --yes, writes marked files with it, and is then up to date', async () => {
    await withHome(async (home) => {
      const env = { HOME: home }
      const shown = await install({ yes: false, env, reload: noReload })
      assert.equal(shown.applied, false)
      assert.deepEqual(
        shown.changes.map((c) => c.action),
        ['create', 'create'],
      )
      assert.equal(await createInstallProbe(env).initLua(), 'missing')

      const done = await install({ yes: true, env, reload: noReload })
      assert.equal(done.applied, true)
      const text = await readFile(lua(home), 'utf8')
      assert.ok(text.includes(MARKER))
      assert.match(text, /require\("hs\.ipc"\)/)
      assert.match(text, /key = "d"/)
      assert.match(await readFile(agent(home), 'utf8'), /<string>--at-login<\/string>/)
      const probe = createInstallProbe(env)
      assert.equal(await probe.initLua(), 'installed')
      assert.equal(await probe.launchAgent(), 'installed')

      await writeFile(lua(home), `-- ${MARKER} old\n`)
      assert.equal(await probe.initLua(), 'outdated')
    })
  })

  it('refuses to replace or remove a file without the marker', async () => {
    await withHome(async (home) => {
      const env = { HOME: home }
      await mkdir(join(home, '.hammerspoon'), { recursive: true })
      await writeFile(lua(home), '-- my own config\n')
      assert.equal(await createInstallProbe(env).initLua(), 'unmarked')
      await assert.rejects(
        install({ yes: true, env, reload: noReload }),
        /not written by deskset.*move it aside/,
      )
      await assert.rejects(uninstall({ env, reload: noReload }), /not written by deskset/)
      assert.equal(await readFile(lua(home), 'utf8'), '-- my own config\n')
    })
  })

  it('uninstall removes only what install wrote', async () => {
    await withHome(async (home) => {
      const env = { HOME: home }
      await install({ yes: true, env, reload: noReload })
      const r = await uninstall({ env, reload: noReload })
      assert.deepEqual(
        r.changes.map((c) => c.action),
        ['remove', 'remove'],
      )
      assert.equal(await createInstallProbe(env).initLua(), 'missing')
      assert.equal(await createInstallProbe(env).launchAgent(), 'missing')
    })
  })

  it('reports whether Hammerspoon reloaded, and does not reload when init.lua did not change', async () => {
    await withHome(async (home) => {
      const env = { HOME: home }
      const first = await install({
        yes: true,
        env,
        reload: () => Promise.reject(new Error('no hs.ipc yet')),
      })
      assert.equal(first.reloaded, false)
      let reloads = 0
      const counted = async () => {
        reloads++
      }
      await writeFile(lua(home), `-- ${MARKER} old\n`)
      assert.equal((await install({ yes: true, env, reload: counted })).reloaded, true)
      const again = await install({ yes: true, env, reload: counted })
      assert.equal(again.applied, false)
      assert.equal(again.reloaded, undefined)
      assert.equal(reloads, 1)
    })
  })

  it('uninstall reads each file once, reloads Hammerspoon after removing init.lua and says whether it worked', async () => {
    await withHome(async (home) => {
      const env = { HOME: home }
      await install({ yes: true, env, reload: noReload })
      const gone = await uninstall({ env, reload: () => Promise.reject(new Error('not running')) })
      assert.equal(gone.applied, true)
      assert.equal(gone.reloaded, false)
      let reloads = 0
      const nothing = await uninstall({
        env,
        reload: async () => {
          reloads++
        },
      })
      assert.equal(nothing.applied, false)
      assert.equal(nothing.reloaded, undefined)
      assert.equal(reloads, 0)
    })
  })

  it('reads back a recorded Node path that needed escaping in Lua and XML', async () => {
    await withHome(async (home) => {
      const env = { HOME: home }
      await install({ yes: true, env, reload: noReload })
      // A Node binary whose path has characters both formats escape.
      const odd = join(home, 'n"o\\de & <x>')
      await writeFile(odd, '')
      const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      const initLua = await readFile(lua(home), 'utf8')
      await writeFile(lua(home), initLua.replace(/^ {2}node = ".*",$/m, `  node = ${luaString(odd)},`))
      const plist = await readFile(agent(home), 'utf8')
      await writeFile(
        agent(home),
        plist.replace(`<string>${xml(process.execPath)}</string>`, `<string>${xml(odd)}</string>`),
      )
      const probe = createInstallProbe(env)
      assert.equal(await probe.initLua(), 'installed')
      assert.equal(await probe.launchAgent(), 'installed')
    })
  })
})

describe('install state does not depend on the caller', () => {
  it('stays installed when checked from another entry script, and is outdated once its Node is gone', async () => {
    const home = await mkdtemp(join(tmpdir(), 'deskset-install-'))
    const argv1 = process.argv[1]
    try {
      const env = { HOME: home }
      await install({ yes: true, env, reload: async () => {} })
      process.argv[1] = '/elsewhere/portal/cli.ts'
      assert.equal(await createInstallProbe(env).initLua(), 'installed')
      assert.equal(await createInstallProbe(env).launchAgent(), 'installed')
      const path = join(home, '.hammerspoon', 'init.lua')
      const text = await readFile(path, 'utf8')
      await writeFile(path, text.replace(/node = ".*",/, 'node = "/gone/bin/node",'))
      assert.equal(await createInstallProbe(env).initLua(), 'outdated')
    } finally {
      if (argv1) process.argv[1] = argv1
      await rm(home, { recursive: true, force: true })
    }
  })
})

describe('native helpers', () => {
  it('builds a helper once for concurrent callers, in a temp file of its own', async () => {
    await withTemp(async (dir) => {
      const env = { HOME: dir, XDG_CACHE_HOME: join(dir, 'cache') }
      const outputs: string[] = []
      const compile = async (_source: string, output: string) => {
        outputs.push(output)
        await new Promise((r) => setTimeout(r, 30))
        await writeFile(output, 'binary')
      }
      const got = await Promise.all(Array.from({ length: 5 }, () => nativeBinary(env, 'desk-read', compile)))
      assert.equal(outputs.length, 1)
      assert.equal(new Set(got).size, 1)
      assert.match(outputs[0]!, /desk-read-[0-9a-f]{12}\.\d+-[0-9a-f]{8}\.tmp$/)
      assert.deepEqual(await readdir(join(dir, 'cache', 'deskset')), [got[0]!.split('/').pop()])
      assert.equal(await nativeBinary(env, 'desk-read', compile), got[0])
      assert.equal(outputs.length, 1)
    })
  })

  it('reports a failed build with what to do, leaves no temp file, and tries again next time', async () => {
    await withTemp(async (dir) => {
      const env = { HOME: dir, XDG_CACHE_HOME: join(dir, 'cache') }
      let calls = 0
      const broken = async (_source: string, output: string) => {
        calls++
        await writeFile(output, 'half')
        throw new Error('error: no such module')
      }
      await assert.rejects(nativeBinary(env, 'desk-read', broken), (err: unknown) => {
        assert.ok(err instanceof UserError)
        assert.equal(err.code, 'swiftc')
        assert.match(err.message, /xcode-select --install/)
        return true
      })
      assert.deepEqual(await readdir(join(dir, 'cache', 'deskset')), [])
      await assert.rejects(nativeBinary(env, 'desk-read', broken))
      assert.equal(calls, 2)
    })
  })

  it('runFile says when a program timed out', async () => {
    await assert.rejects(runFile('sleep', ['5'], 100), /sleep did not finish within 0\.1 s/)
  })
})

describe('readDesk', () => {
  const env = { HOME: '/h' }
  const isDeskRead = (err: unknown) =>
    err instanceof UserError && err.code === 'desk-read' && /run the command again/.test(err.message)

  it('turns a crash, a timeout or output that is not a desk into a desk-read error with a next step', async () => {
    await assert.rejects(
      readDesk(env, { run: () => Promise.reject(new Error('desk-read did not finish within 10 s')) }),
      isDeskRead,
    )
    await assert.rejects(readDesk(env, { run: async () => Buffer.from('Segmentation fault') }), isDeskRead)
    await assert.rejects(readDesk(env, { run: async () => Buffer.from('{"screens":[]}') }), isDeskRead)
  })

  it('passes a build error through unchanged and returns a valid desk', async () => {
    const swiftc = new UserError('could not build desk-read', { code: 'swiftc' })
    await assert.rejects(readDesk(env, { run: () => Promise.reject(swiftc) }), (err) => err === swiftc)
    assert.deepEqual(await readDesk(env, { run: async () => Buffer.from('{"displays":[]}') }), {
      displays: [],
    })
  })
})

describe('hsError', () => {
  it('tells a Lua error in deskset.lua apart from Hammerspoon not answering', () => {
    const lua = hsError(
      65,
      '...deskset.lua:42: attempt to index a nil value\nstack traceback:',
      'Command failed',
    )
    assert.equal(lua.code, 'hammerspoon-lua')
    assert.match(lua.message, /deskset\.lua:42: attempt to index a nil value\)/)
    assert.match(lua.message, /deskset install.*report/)
    const ipc = hsError(
      69,
      "error: can't access Hammerspoon message port Hammerspoon; is it running with the ipc module loaded?\n",
      'x',
    )
    assert.equal(ipc.code, 'hammerspoon-ipc')
    assert.match(ipc.message, /did not answer \(error: can't access/)
    assert.equal(hsError(null, '', 'Command failed: hs (timed out)').code, 'hammerspoon-ipc')
  })
})

describe('Safari', () => {
  it('times out with a pointer to the Automation permission instead of waiting for ever', async () => {
    await withTemp(async (dir) => {
      const osascript = await stub(dir, 'osascript', 'sleep 5')
      await assert.rejects(
        safari('make new document', 200, osascript),
        /did not answer within 0\.2 s.*Privacy & Security > Automation/,
      )
    })
  })

  it('points at the Automation permission when macOS refused, and passes other errors through', async () => {
    await withTemp(async (dir) => {
      const denied = await stub(
        dir,
        'denied',
        'echo "execution error: Not authorized to send Apple events to Safari. (-1743)" >&2; exit 1',
      )
      await assert.rejects(safari('make new document', 5000, denied), /-1743\).*Automation/)
      const other = await stub(dir, 'other', 'echo "syntax error" >&2; exit 1')
      await assert.rejects(safari('make new document', 5000, other), (err: Error) => {
        assert.equal(err.message, 'Safari: syntax error')
        return true
      })
    })
  })
})

describe('LineWorker, DeskMover and batched Mission Control', () => {
  it('refuses a single removal if the last Desktop changed, has windows or is current', async () => {
    for (const reason of ['last', 'occupied', 'current']) {
      const calls: string[] = []
      const driver = createDriver(
        { HOME: '/h' },
        {
          clock: fakeClock(),
          read: async () => ({
            displays: [
              {
                uuid: 'A',
                name: 'A',
                builtIn: true,
                currentSpaceId: reason === 'current' ? 12 : 11,
                desktops: [
                  { spaceId: 11, windows: [] },
                  { spaceId: 12, windows: reason === 'occupied' ? [win(7, 'app.example')] : [] },
                  ...(reason === 'last' ? [{ spaceId: 13, windows: [] }] : []),
                ],
              },
            ],
          }),
          openCmd: async () => {
            calls.push('open')
          },
          hs: async (lua) => {
            calls.push(lua)
            return 'ok'
          },
        },
      )
      await assert.rejects(driver.removeDesktop('A', 12), /no longer safe/)
      assert.deepEqual(calls, [])
    }
  })

  it('reuses one daemon process across requests, recovers after crash and honors timeouts', async () => {
    await withTemp(async (dir) => {
      const daemon = await stub(
        dir,
        'echo-daemon',
        [
          'while IFS= read -r line; do',
          '  if [ "$line" = "quit" ]; then exit 0; fi',
          '  if [ "$line" = "crash" ]; then exit 42; fi',
          '  if [ "$line" = "hang" ]; then sleep 5; fi',
          '  printf "%s:%s\\n" "$$" "$line"',
          'done',
        ].join('\n'),
      )
      const w = new LineWorker(daemon, [], 5_000)
      try {
        const a = await w.request('one', 2_000)
        const b = await w.request('two', 2_000)
        assert.equal(a.split(':')[0], b.split(':')[0], 'same daemon PID reused across requests')
        assert.equal(a.split(':')[1], 'one')
        assert.equal(b.split(':')[1], 'two')

        await assert.rejects(w.request('crash', 2_000), /exited \(42\)/)
        const c = await w.request('after-crash', 2_000)
        assert.equal(c.split(':')[1], 'after-crash')
        assert.notEqual(c.split(':')[0], a.split(':')[0], 'respawned fresh daemon after crash')

        await assert.rejects(w.request('hang', 120), /did not finish within 0\.12 s/)
        const d = await w.request('after-timeout', 2_000)
        assert.equal(d.split(':')[1], 'after-timeout')

        const inFlight = w.request('hang', 10_000)
        const queued = w.request('queued', 10_000)
        w.close()
        await assert.rejects(inFlight, /worker closed/)
        await assert.rejects(queued, /worker closed/)
      } finally {
        w.close()
      }
    })
  })

  it('probes and moves via DeskMover and caches unsupported hosts', async () => {
    const sent: string[] = []
    const okMover = createDeskMover(
      {},
      {
        request: async (line) => {
          sent.push(line)
          return line === 'probe' ? '{"supported":true}' : '{"ok":true}'
        },
      },
    )
    assert.equal(await okMover.probe(), true)
    assert.equal(await okMover.probe(), true)
    assert.deepEqual(await okMover.move(42, 7), { ok: true })
    assert.deepEqual(sent, ['probe', 'move 42 7 1000'])

    const unsupSent: string[] = []
    const unsupMover = createDeskMover(
      {},
      {
        request: async (line) => {
          unsupSent.push(line)
          return '{"ok":false,"reason":"unsupported"}'
        },
      },
    )
    assert.deepEqual(await unsupMover.move(42, 7), { ok: false, reason: 'unsupported' })
    assert.deepEqual(await unsupMover.move(43, 8), { ok: false, reason: 'unsupported' })
    assert.equal(unsupSent.length, 1, 'caches unsupported after first refusal')
  })

  it('batches addDesktops and removeDesktops in a single Mission Control open/close', async () => {
    const spaces = [11, 12]
    const opens: string[][] = []
    const luaCalls: string[] = []
    const driver = createDriver(
      {},
      {
        clock: fakeClock(),
        openCmd: async (args) => {
          opens.push(args)
        },
        read: async () => ({
          displays: [
            {
              uuid: 'A',
              name: 'A',
              builtIn: true,
              currentSpaceId: 11,
              desktops: spaces.map((spaceId) => ({ spaceId, windows: [] })),
            },
          ],
        }),
        hs: async (lua) => {
          luaCalls.push(lua)
          if (lua.includes('spacesBar("A", "add", 0, 2, 3)')) spaces.push(13, 14, 15)
          if (lua.includes('spacesBar("A", "remove", 5, 5, 2)')) spaces.splice(3, 2)
          return 'ok'
        },
      },
    )
    assert.equal(await driver.addDesktops!('A', 3), 3)
    assert.equal(await driver.removeDesktops!('A', [15, 14]), 2)
    assert.equal(opens.length, 2, 'one Mission Control open for add batch, one for remove batch')
    assert.deepEqual(spaces, [11, 12, 13])
    assert.ok(luaCalls.some((c) => c.includes('spacesBar("A", "add", 0, 2, 3)')))
    assert.ok(luaCalls.some((c) => c.includes('spacesBar("A", "remove", 5, 5, 2)')))
  })

  it('rechecks fresh state in removeDesktops and stops before a trailing Desktop that gained a window or is current', async () => {
    const spaces = [
      { spaceId: 11, windows: [] as ReturnType<typeof win>[] },
      { spaceId: 12, windows: [] as ReturnType<typeof win>[] },
      { spaceId: 13, windows: [win(7, 'com.example.app')] },
      { spaceId: 14, windows: [] as ReturnType<typeof win>[] },
    ]
    const luaCalls: string[] = []
    const driver = createDriver(
      {},
      {
        clock: fakeClock(),
        openCmd: async () => {},
        read: async () => ({
          displays: [{ uuid: 'A', name: 'A', builtIn: true, currentSpaceId: 11, desktops: spaces }],
        }),
        hs: async (lua) => {
          luaCalls.push(lua)
          if (lua.includes('spacesBar("A", "remove", 4, 4)')) spaces.splice(3, 1)
          return 'ok'
        },
      },
    )
    // Caller asks to remove [14, 13], but 13 now has a window: only 14 may be removed, never 13.
    assert.equal(await driver.removeDesktops!('A', [14, 13]), 1)
    assert.deepEqual(
      spaces.map((d) => d.spaceId),
      [11, 12, 13],
    )
    assert.ok(luaCalls.some((c) => c.includes('spacesBar("A", "remove", 4, 4)')))
  })
})

describe('optional driver providers', () => {
  it('opens Chromium without reading profile preferences and does not probe disabled direct moves', async () => {
    const home = await mkdtemp(join(tmpdir(), 'deskset-profile-'))
    try {
      const dir = join(home, 'Library', 'Application Support', 'Google', 'Chrome')
      await mkdir(dir, { recursive: true })
      await writeFile(join(dir, 'Local State'), JSON.stringify({ profile: { last_used: 'Profile 2' } }))
      const calls: string[][] = []
      let probes = 0
      const driver = createDriver(
        { HOME: home },
        {
          plugins: createPlugins({ 'browser-profiles': false, 'direct-move': false }),
          openCmd: async (args) => {
            calls.push(args)
          },
          mover: {
            probe: async () => {
              probes++
              return true
            },
            move: async () => ({ ok: true }),
          },
        },
      )
      await driver.open({ app: 'com.google.Chrome' })
      assert.equal(calls.length, 1)
      assert.ok(!calls[0]?.some((a) => a.startsWith('--profile-directory=')))
      assert.equal(await driver.canMoveDirectly!(), false)
      assert.equal(probes, 0)
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })
})

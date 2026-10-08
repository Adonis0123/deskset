import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { openArgs } from './driver.ts'
import { luaString } from './hammerspoon.ts'
import { createInstallProbe, install, LABEL, MARKER, uninstall } from './install.ts'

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
      await assert.rejects(uninstall({ env }), /not written by deskset/)
      assert.equal(await readFile(lua(home), 'utf8'), '-- my own config\n')
    })
  })

  it('uninstall removes only what install wrote', async () => {
    await withHome(async (home) => {
      const env = { HOME: home }
      await install({ yes: true, env, reload: noReload })
      const r = await uninstall({ env })
      assert.deepEqual(
        r.changes.map((c) => c.action),
        ['remove', 'remove'],
      )
      assert.equal(await createInstallProbe(env).initLua(), 'missing')
      assert.equal(await createInstallProbe(env).launchAgent(), 'missing')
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

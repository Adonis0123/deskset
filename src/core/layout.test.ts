import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { UserError } from './errors.ts'
import { parseLayout, readLayout, requireLayout, validateLayout, writeLayout } from './layout.ts'
import { resolvePaths } from './paths.ts'
import type { Layout } from './types.ts'

const good: Layout = {
  schemaVersion: 1,
  displays: [
    {
      uuid: 'UUID-1',
      name: 'Built-in',
      desktops: [
        { placements: [{ app: 'com.google.Chrome', name: 'Google Chrome', url: 'https://a.example/' }] },
        { placements: [{ app: 'com.microsoft.VSCode', path: '~/code/app' }] },
      ],
    },
  ],
  ignore: ['com.apple.ActivityMonitor'],
}

function errorsOf(data: unknown): string[] {
  const r = validateLayout(data)
  assert.ok('errors' in r, 'expected errors')
  return r.errors
}

describe('layout validation', () => {
  it('accepts a valid layout and defaults a missing ignore to []', () => {
    assert.deepEqual(parseLayout(JSON.stringify(good)), good)
    const { ignore: _ignore, ...noIgnore } = good
    assert.deepEqual(parseLayout(JSON.stringify(noIgnore)).ignore, [])
  })

  it('names each bad field and how to fix it', () => {
    const errors = errorsOf({
      schemaVersion: 2,
      displays: [
        {
          uuid: 'U',
          desktops: [
            {
              placements: [
                { app: 'Chrome' },
                { app: 'com.google.Chrome', url: 'not a url', extra: 1 },
                { app: 'com.x.y', path: 'relative/dir' },
              ],
            },
          ],
        },
        { uuid: 'U', name: 'Again', desktops: [] },
      ],
      ignore: 'nope',
      dispalys: [],
    })
    assert.deepEqual(errors, [
      'dispalys: unknown field; remove it (allowed: schemaVersion, displays, ignore)',
      'schemaVersion: must be 1 (found 2); this deskset reads version 1 only',
      'displays[0].name: missing; add a name for the Display (shown only, any text)',
      `displays[0].desktops[0].placements[0].app: "Chrome" is not a bundle id; use one such as "com.google.Chrome" (find it with: osascript -e 'id of app "Chrome"')`,
      'displays[0].desktops[0].placements[1].extra: unknown field; remove it (allowed: app, name, url, path)',
      'displays[0].desktops[0].placements[1].url: "not a url" is not a URL; write it in full, such as "https://example.com/"',
      'displays[0].desktops[0].placements[2].path: "relative/dir" must be absolute or start with "~/"',
      'displays[1].desktops: must be a list with at least one Desktop, such as [{ "placements": [] }]',
      'displays[1].uuid: same UUID as displays[0]; list each Display once',
      'ignore: must be a list of bundle ids; use [] for none',
    ])
  })

  it('explains a missing schemaVersion, a non-object file and a missing app', () => {
    assert.deepEqual(errorsOf([]), [
      'the file must hold a JSON object such as { "schemaVersion": 1, "displays": [], "ignore": [] }',
    ])
    assert.deepEqual(errorsOf({ displays: [{ uuid: 'U', name: 'N', desktops: [{ placements: [{}] }] }] }), [
      'schemaVersion: missing; add "schemaVersion": 1',
      `displays[0].desktops[0].placements[0].app: missing; set it to the app's bundle id, such as "com.google.Chrome"`,
    ])
  })

  it('throws a layout-invalid UserError that lists the problems and the next step', () => {
    assert.throws(
      () => parseLayout('{"schemaVersion": 1,', '/x/layout.json'),
      (err: unknown) =>
        err instanceof UserError &&
        err.code === 'layout-invalid' &&
        /\/x\/layout\.json is not valid JSON/.test(err.message) &&
        /deskset snapshot/.test(err.message),
    )
  })
})

describe('layout file', () => {
  it('reads missing, invalid and valid files, and writes atomically', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'deskset-layout-'))
    try {
      const path = join(dir, 'nested', 'layout.json')
      const missing = await readLayout(path)
      assert.equal(missing.status, 'missing')
      assert.throws(
        () => requireLayout(missing),
        (e: unknown) => e instanceof UserError && e.code === 'layout-missing',
      )
      await writeLayout(path, good)
      assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), good)
      assert.equal((await stat(path)).mode & 0o777, 0o600)
      assert.equal((await stat(join(dir, 'nested'))).mode & 0o777, 0o700)
      assert.deepEqual(await readdir(join(dir, 'nested')), ['layout.json'])
      const ok = await readLayout(path)
      assert.equal(ok.status, 'ok')
      assert.deepEqual(requireLayout(ok), good)
      await writeFile(path, '{"schemaVersion": 1, "displays": {}}')
      const invalid = await readLayout(path)
      assert.deepEqual(invalid, {
        status: 'invalid',
        path,
        errors: ['displays: must be a list of Displays; use [] for none'],
      })
      assert.throws(
        () => requireLayout(invalid),
        (e: unknown) => e instanceof UserError && e.code === 'layout-invalid',
      )
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('layout path', () => {
  it('prefers DESKSET_LAYOUT, then an absolute XDG_CONFIG_HOME, then ~/.config', () => {
    const home = '/h'
    assert.equal(resolvePaths({ HOME: home }).layoutFile, '/h/.config/deskset/layout.json')
    assert.equal(resolvePaths({ HOME: home, XDG_CONFIG_HOME: '/xdg' }).layoutFile, '/xdg/deskset/layout.json')
    assert.equal(
      resolvePaths({ HOME: home, XDG_CONFIG_HOME: 'rel' }).layoutFile,
      '/h/.config/deskset/layout.json',
    )
    assert.equal(
      resolvePaths({ HOME: home, XDG_CONFIG_HOME: '/xdg', DESKSET_LAYOUT: '~/desk.json' }).layoutFile,
      '/h/desk.json',
    )
    assert.equal(resolvePaths({ HOME: home, DESKSET_LAYOUT: '/abs/l.json' }).layoutFile, '/abs/l.json')
  })
})

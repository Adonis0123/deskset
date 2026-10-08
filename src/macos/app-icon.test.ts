// The icon cache: drawn once per app version, drawn again after the app changed, nothing for a missing app.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { createIconSource, ICON_SIZE } from './app-icon.ts'

const ID = 'com.example.app'

async function withApp(
  fn: (t: { home: string; app: string; calls: string[][]; icons: () => Promise<string[]> }) => Promise<void>,
) {
  const home = await mkdtemp(join(tmpdir(), 'deskset-icon-'))
  const app = join(home, 'Applications', 'Example.app')
  await mkdir(join(app, 'Contents'), { recursive: true })
  await writeFile(join(app, 'Contents', 'Info.plist'), '<plist/>')
  const calls: string[][] = []
  const icons = async () => (await readdir(join(home, 'cache', 'deskset', 'icons'))).sort()
  try {
    await fn({ home, app, calls, icons })
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}

function source(home: string, app: string, calls: string[][]) {
  let drawn = 0
  return createIconSource(
    { HOME: home, XDG_CACHE_HOME: join(home, 'cache') },
    {
      run: async (args) => {
        calls.push(args)
        if (args[0] !== ID) throw new Error('no such app')
        if (args[1] === 'path') return Buffer.from(`${app}\n`)
        drawn++
        return Buffer.from(`png ${drawn}`)
      },
    },
  )
}

describe('app icons', () => {
  it('draws an icon once and serves it from the cache while the app is unchanged', async () => {
    await withApp(async ({ home, app, calls, icons }) => {
      const icon = source(home, app, calls)
      assert.equal(Buffer.from((await icon(ID))!).toString(), 'png 1')
      assert.equal(Buffer.from((await icon(ID))!).toString(), 'png 1')
      assert.deepEqual(
        calls.map((c) => c[1]),
        ['path', String(ICON_SIZE)],
      )
      assert.equal((await icons()).length, 1)
    })
  })

  it('draws it again after the app was updated and removes the old icons', async () => {
    await withApp(async ({ home, app, calls, icons }) => {
      await mkdir(join(home, 'cache', 'deskset', 'icons'), { recursive: true })
      await writeFile(join(home, 'cache', 'deskset', 'icons', `${ID}-${ICON_SIZE}.png`), 'from before stamps')
      const icon = source(home, app, calls)
      await icon(ID)
      const plist = join(app, 'Contents', 'Info.plist')
      const later = new Date(Date.now() + 60_000)
      await utimes(plist, later, later)
      assert.equal(Buffer.from((await icon(ID))!).toString(), 'png 2')
      const left = await icons()
      assert.equal(left.length, 1)
      // The file system may keep a fraction of a millisecond; the cache name uses whole milliseconds.
      const stamp = Math.floor((await stat(plist)).mtimeMs)
      assert.ok(left[0]!.endsWith(`-${stamp}.png`), left[0])
    })
  })

  it('asks where the app is again after it moved, and answers nothing for an app that is not installed', async () => {
    await withApp(async ({ home, app, calls }) => {
      const icon = source(home, app, calls)
      await icon(ID)
      await rm(app, { recursive: true })
      assert.equal(await icon(ID), undefined)
      assert.equal(calls.filter((c) => c[1] === 'path').length, 2)
      assert.equal(await icon('com.example.missing'), undefined)
      assert.equal(await icon('../evil'), undefined)
    })
  })

  it('serves concurrent requests for one app, each writing its own temp file', async () => {
    await withApp(async ({ home, app, calls, icons }) => {
      const icon = source(home, app, calls)
      const got = await Promise.all(Array.from({ length: 6 }, () => icon(ID)))
      for (const png of got) assert.match(Buffer.from(png!).toString(), /^png \d$/)
      const left = await icons()
      assert.equal(left.length, 1, left.join(', '))
      assert.ok(left[0]!.endsWith('.png'), left[0])
    })
  })

  it('still answers with the icon when the cache cannot be written', async () => {
    await withApp(async ({ home, app, calls }) => {
      // A file where the icons directory should be, so mkdir fails.
      await mkdir(join(home, 'cache', 'deskset'), { recursive: true })
      await writeFile(join(home, 'cache', 'deskset', 'icons'), 'not a directory')
      const icon = source(home, app, calls)
      assert.equal(Buffer.from((await icon(ID))!).toString(), 'png 1')
      assert.equal(Buffer.from((await icon(ID))!).toString(), 'png 2')
    })
  })
})

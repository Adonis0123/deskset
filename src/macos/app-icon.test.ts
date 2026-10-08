// The icon cache: drawn once per app version, drawn again after the app changed, nothing for a missing app.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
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
      const later = new Date(Date.now() + 60_000)
      await utimes(join(app, 'Contents', 'Info.plist'), later, later)
      assert.equal(Buffer.from((await icon(ID))!).toString(), 'png 2')
      const left = await icons()
      assert.equal(left.length, 1)
      assert.ok(left[0]!.endsWith(`-${later.getTime()}.png`), left[0])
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
})

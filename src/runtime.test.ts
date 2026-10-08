import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import type { Layout } from './core/types.ts'
import { createRuntime } from './runtime.ts'
import { FakeDesk, fakeClock, fakeDefaults, fakeHammerspoon, fakeInstall } from './testing/fake-desk.ts'

const layout: Layout = {
  schemaVersion: 1,
  displays: [{ uuid: 'A', name: 'A', desktops: [{ placements: [{ app: 'notion.id' }] }] }],
  ignore: [],
}

describe('runtime.apply', () => {
  it('runs one Apply at a time with a lock in the cache directory', async () => {
    const home = await mkdtemp(join(tmpdir(), 'deskset-rt-'))
    try {
      const layoutFile = join(home, 'layout.json')
      await writeFile(layoutFile, JSON.stringify(layout))
      const desk = new FakeDesk([{ uuid: 'A', desktops: [{ spaceId: 1, windows: [] }] }])
      const cache = join(home, 'Library', 'Caches', 'deskset')
      let seen: string[] = []
      const open = desk.open.bind(desk)
      desk.open = async (p) => {
        seen = await readdir(cache)
        await assert.rejects(rt.apply(), { code: 'apply-running' })
        await open(p)
      }
      const rt = createRuntime({
        env: { HOME: home, DESKSET_LAYOUT: layoutFile },
        driver: desk,
        hammerspoon: fakeHammerspoon(),
        install: fakeInstall(),
        run: fakeDefaults(false),
        clock: fakeClock(),
      })
      const run = await rt.apply()
      assert.equal(run.result.summary, '1 opened.')
      assert.deepEqual(seen, ['apply.lock'])
      assert.deepEqual(await readdir(cache), [], 'the lock is gone afterwards')
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  it('keeps the lock under XDG_CACHE_HOME when it is set, else in ~/Library/Caches', () => {
    const fakes = { driver: new FakeDesk([]), hammerspoon: fakeHammerspoon(), install: fakeInstall() }
    assert.equal(
      createRuntime({ env: { HOME: '/h', XDG_CACHE_HOME: '/c' }, ...fakes }).paths.cacheDir,
      '/c/deskset',
    )
    assert.equal(createRuntime({ env: { HOME: '/h' }, ...fakes }).paths.cacheDir, '/h/Library/Caches/deskset')
  })
})

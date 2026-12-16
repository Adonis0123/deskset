import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { withApplyLock } from '../macos/apply-lock.ts'
import { UserError } from './errors.ts'
import { APPLY_LOCK } from './lock.ts'

describe('withApplyLock', () => {
  let dir = ''
  beforeEach(async () => {
    dir = join(await mkdtemp(join(tmpdir(), 'deskset-lock-')), 'cache', 'deskset')
  })
  afterEach(async () => {
    await rm(join(dir, '..', '..'), { recursive: true, force: true })
  })
  const lockFile = () => join(dir, APPLY_LOCK)
  const exists = (p: string) =>
    stat(p).then(
      () => true,
      () => false,
    )

  it('creates the directory and a lock holding the pid while it runs, and removes it afterwards', async () => {
    const inside = await withApplyLock(dir, () => readFile(lockFile(), 'utf8'), { pid: 4242 })
    assert.equal(inside, '4242\n')
    assert.equal(await exists(lockFile()), false)
  })

  it('refuses while another live process holds the lock and leaves its lock alone', async () => {
    await mkdir(dir, { recursive: true })
    await writeFile(lockFile(), '777\n')
    let ran = false
    await assert.rejects(
      withApplyLock(
        dir,
        async () => {
          ran = true
        },
        { pid: 1, alive: (p) => p === 777 },
      ),
      (err: unknown) =>
        err instanceof UserError &&
        err.code === 'apply-running' &&
        /already running .*wait for it to finish/.test(err.message),
    )
    assert.equal(ran, false)
    assert.equal(await readFile(lockFile(), 'utf8'), '777\n')
  })

  it('refuses a second Apply in the same process', async () => {
    await withApplyLock(
      dir,
      async () => {
        await assert.rejects(
          withApplyLock(dir, async () => {}, { pid: 5, alive: () => false }),
          {
            code: 'apply-running',
          },
        )
        assert.equal(await exists(lockFile()), true, 'the first Apply keeps its lock')
      },
      { pid: 5, alive: () => false },
    )
    assert.equal(await exists(lockFile()), false)
  })

  it('keeps exclusive ownership even when the pid file is empty or evicted', async () => {
    await withApplyLock(dir, async () => {
      await writeFile(lockFile(), '')
      await assert.rejects(
        withApplyLock(dir, async () => {}),
        { code: 'apply-running' },
      )
      await rm(lockFile())
      await assert.rejects(
        withApplyLock(dir, async () => {}),
        { code: 'apply-running' },
      )
    })
    assert.equal(await withApplyLock(dir, async () => 'next'), 'next')
  })

  it('replaces a lock left by a dead process or one it cannot read', async () => {
    for (const stale of ['777\n', 'garbage', '']) {
      await mkdir(dir, { recursive: true })
      await writeFile(lockFile(), stale)
      const inside = await withApplyLock(dir, () => readFile(lockFile(), 'utf8'), {
        pid: 1,
        alive: () => false,
      })
      assert.equal(inside, '1\n')
      assert.equal(await exists(lockFile()), false)
    }
  })

  it('removes the lock when the work throws', async () => {
    await assert.rejects(
      withApplyLock(dir, async () => {
        throw new Error('boom')
      }),
      /boom/,
    )
    assert.equal(await exists(lockFile()), false)
  })

  it('treats the current process as alive by default', async () => {
    await mkdir(dir, { recursive: true })
    await writeFile(lockFile(), `${process.pid}\n`)
    await assert.rejects(
      withApplyLock(dir, async () => {}, { pid: 2 }),
      { code: 'apply-running' },
    )
  })
})

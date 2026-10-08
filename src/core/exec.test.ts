import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createCommandRunner, DID_NOT_FINISH, NOT_FOUND } from './exec.ts'

// Runs only Node itself, never anything on the desk.
const node = process.execPath

describe('createCommandRunner', () => {
  const run = createCommandRunner(500)

  it('returns the exit code and output of a program that ran', async () => {
    assert.deepEqual(await run(node, ['-e', 'process.stdout.write("hi"); process.exit(3)']), {
      code: 3,
      stdout: 'hi',
      stderr: '',
    })
    assert.equal((await run(node, ['-e', '0'])).code, 0)
  })

  it('reports a missing program as 127', async () => {
    const r = await run('deskset-no-such-program', [])
    assert.equal(r.code, NOT_FOUND)
    assert.match(r.stderr, /ENOENT/)
  })

  it('reports a timeout as a run that did not finish, not as "not found"', async () => {
    const r = await run(node, ['-e', 'setTimeout(() => {}, 10_000)'])
    assert.equal(r.code, DID_NOT_FINISH)
    assert.match(r.stderr, /did not finish within 0.5 s/)
  })

  it('reports a program killed by a signal as a run that did not finish', async () => {
    const r = await run(node, ['-e', 'process.kill(process.pid, "SIGKILL")'])
    assert.equal(r.code, DID_NOT_FINISH)
    assert.match(r.stderr, /stopped by SIGKILL/)
  })
})

// One Apply at a time across processes (spec §2): the CLI, the Panel and the login run all take this lock.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { UserError } from './errors.ts'

export interface LockOptions {
  pid?: number
  alive?: (pid: number) => boolean
}

export const APPLY_LOCK = 'apply.lock'

type LockDirectory = (dir: string) => Promise<{ close(): Promise<void> }>

function busy(owner?: number) {
  const who = owner === undefined ? '' : ` (process ${owner})`
  return new UserError(
    `Apply is already running${who}; wait for it to finish, then run \`deskset apply\` again if needed`,
    { code: 'apply-running' },
  )
}

// The directory stays in place while apply.lock is being created, recovered or removed. Always acquire it
// before inspecting the pid, otherwise two stale-lock cleaners can each remove the other's new lock.
export function createApplyLock(lockDirectory: LockDirectory) {
  return async function withApplyLock<T>(
    dir: string,
    fn: () => Promise<T>,
    opts: LockOptions = {},
  ): Promise<T> {
    const { pid = process.pid, alive = isAlive } = opts
    const file = join(dir, APPLY_LOCK)
    await mkdir(dir, { recursive: true })
    const guard = await lockDirectory(dir).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'EAGAIN' || err.code === 'EWOULDBLOCK') throw busy()
      throw err
    })
    try {
      // Honor a running instance that uses only the pid file.
      const owner = await ownerOf(file)
      if (typeof owner === 'number' && (owner === pid || alive(owner))) throw busy(owner)
      if (owner !== undefined) await rm(file, { force: true })
      await writeFile(file, `${pid}\n`, { flag: 'wx' }).catch((err: NodeJS.ErrnoException) => {
        if (err.code === 'EEXIST') throw busy()
        throw err
      })
      try {
        return await fn()
      } finally {
        if ((await ownerOf(file)) === pid) await rm(file, { force: true })
      }
    } finally {
      await guard.close()
    }
  }
}

// Distinguish a corrupt lock (null) from an absent file (undefined). Never unlink an unobserved pid file.
async function ownerOf(file: string): Promise<number | null | undefined> {
  try {
    const pid = Number((await readFile(file, 'utf8')).trim())
    return Number.isSafeInteger(pid) && pid > 0 ? pid : null
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw err
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    // EPERM: the process exists but belongs to someone else.
    return (err as NodeJS.ErrnoException).code === 'EPERM'
  }
}

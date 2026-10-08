// One Apply at a time across processes (spec §2): the CLI, the Panel and the login run all take this lock.
import { mkdir, open, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { UserError } from './errors.ts'

export interface LockOptions {
  /** Defaults to this process. */
  pid?: number
  /** Whether a process with this pid exists; defaults to `process.kill(pid, 0)`. */
  alive?: (pid: number) => boolean
}

export const APPLY_LOCK = 'apply.lock'

/**
 * Runs `fn` while holding `<dir>/apply.lock`, a file created exclusively that holds the owner's pid. A lock whose
 * pid is still alive throws `apply-running`; a lock left by a dead process, or one that cannot be read, is
 * replaced. The lock is removed when `fn` ends, also when it throws.
 */
export async function withApplyLock<T>(
  dir: string,
  fn: () => Promise<T>,
  opts: LockOptions = {},
): Promise<T> {
  const pid = opts.pid ?? process.pid
  const alive = opts.alive ?? isAlive
  const file = join(dir, APPLY_LOCK)
  await mkdir(dir, { recursive: true })
  // A few tries: another process may replace a stale lock between our read and our create.
  for (let attempt = 0; ; attempt++) {
    try {
      const handle = await open(file, 'wx')
      try {
        await handle.writeFile(`${pid}\n`)
      } finally {
        await handle.close()
      }
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST' || attempt >= 3) throw err
    }
    const owner = await ownerOf(file)
    // Our own pid counts as alive too: a second Apply in this process (the Panel) must wait as well.
    if (owner !== undefined && (owner === pid || alive(owner)))
      throw new UserError(
        `Apply is already running (process ${owner}); wait for it to finish, then run \`deskset apply\` again if needed`,
        { code: 'apply-running' },
      )
    await rm(file, { force: true })
  }
  try {
    return await fn()
  } finally {
    // Only our own lock: never remove one another process took after a stale-lock race.
    if ((await ownerOf(file)) === pid) await rm(file, { force: true })
  }
}

async function ownerOf(file: string): Promise<number | undefined> {
  try {
    const pid = Number((await readFile(file, 'utf8')).trim())
    return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined
  } catch {
    return undefined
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

import { constants, open } from 'node:fs/promises'
import { createApplyLock } from '../core/lock.ts'

// Darwin's <sys/fcntl.h> defines O_EXLOCK but Node does not export it. The kernel releases the lock on
// close or process exit, including a crash before the pid is written.
const O_EXLOCK = 0x20

export function lockDirectory(dir: string) {
  return open(dir, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NONBLOCK | O_EXLOCK)
}

export const withApplyLock = createApplyLock(lockDirectory)

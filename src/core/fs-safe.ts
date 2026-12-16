import { randomBytes } from 'node:crypto'
import type { Stats } from 'node:fs'
import { lstat, mkdir, open, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

export async function lstatOrNull(p: string): Promise<Stats | null> {
  try {
    return await lstat(p)
  } catch {
    return null
  }
}

/**
 * Writes via a temp file in the same directory, fsyncs, then renames over `path`, creating the directory first.
 * Refuses to write when `path` is a symlink so a write can never pass through a link into another directory.
 */
export async function writeFileAtomic(path: string, data: string | Uint8Array, mode = 0o644): Promise<void> {
  const existing = await lstatOrNull(path)
  if (existing?.isSymbolicLink())
    throw new Error(`refusing to write through a symlink: ${path}; replace the link with a plain file first`)
  await mkdir(dirname(path), { recursive: true, mode: mode === 0o600 ? 0o700 : 0o755 })
  const tmp = join(dirname(path), `.${basename(path)}.deskset-${randomBytes(6).toString('hex')}.tmp`)
  const fh = await open(tmp, 'wx', mode)
  try {
    await fh.writeFile(data)
    // Set the final mode before the rename (open's mode is reduced by the umask).
    await fh.chmod(mode)
    await fh.sync()
  } catch (err) {
    await fh.close()
    await rm(tmp, { force: true })
    throw err
  }
  await fh.close()
  try {
    await rename(tmp, path)
  } catch (err) {
    await rm(tmp, { force: true })
    throw err
  }
}

/** JSON.parse whose error never quotes the input. */
export function parseJsonSafely(text: string, label: string): unknown {
  try {
    return JSON.parse(text)
  } catch (err) {
    const where = err instanceof SyntaxError ? /position (\d+)/.exec(err.message)?.[1] : undefined
    throw new Error(`${label} is not valid JSON${where ? ` (near character ${where})` : ''}`)
  }
}

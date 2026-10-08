// The Swift helpers in native/, each compiled once per source version into the cache directory.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { UserError } from '../core/errors.ts'
import type { Env } from '../core/paths.ts'
import { packageFile } from './package-root.ts'

export function runFile(cmd: string, args: string[], timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { timeout: timeoutMs, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) reject(Object.assign(new Error((stderr.toString() || err.message).trim()), { cause: err }))
        else resolve(stdout)
      },
    )
  })
}

/** deskset's cache directory: `$XDG_CACHE_HOME/deskset`, else `~/Library/Caches/deskset`. */
export function cacheDir(env: Env): string {
  return join(env.XDG_CACHE_HOME || join(env.HOME ?? '', 'Library', 'Caches'), 'deskset')
}

const built = new Map<string, string>()

/** The compiled binary of native/<name>.swift, building it with swiftc on first use. */
export async function nativeBinary(env: Env, name: string): Promise<string> {
  const known = built.get(name)
  if (known && existsSync(known)) return known
  const source = packageFile('native', `${name}.swift`)
  const hash = createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)
  const cache = cacheDir(env)
  const target = join(cache, `${name}-${hash}`)
  if (!existsSync(target)) {
    await mkdir(cache, { recursive: true })
    const tmp = `${target}.${process.pid}.tmp`
    try {
      await runFile('swiftc', ['-O', '-o', tmp, source], 180_000)
    } catch (err) {
      throw new UserError(
        `could not build ${name} with swiftc (${(err as Error).message.split('\n')[0]}); install the Xcode Command Line Tools with \`xcode-select --install\``,
        { code: 'swiftc' },
      )
    }
    await rename(tmp, target)
  }
  built.set(name, target)
  return target
}

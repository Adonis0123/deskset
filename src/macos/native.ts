// The native helpers in native/ (.swift or .m), each compiled once per source version into the cache directory.
import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { UserError } from '../core/errors.ts'
import { type Env, resolvePaths } from '../core/paths.ts'
import { packageFile } from './package-root.ts'

/** Runs a program and returns its stdout; the error says whether it timed out, else what it printed to stderr. */
export function runFile(cmd: string, args: string[], timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { timeout: timeoutMs, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (!err) return resolve(stdout)
        const message = (err as { killed?: boolean }).killed
          ? `${cmd} did not finish within ${timeoutMs / 1000} s`
          : (stderr.toString() || err.message).trim()
        reject(Object.assign(new Error(message), { cause: err }))
      },
    )
  })
}

/** deskset's cache directory: `$XDG_CACHE_HOME/deskset`, else `~/Library/Caches/deskset` (the Apply lock's too). */
export function cacheDir(env: Env): string {
  return resolvePaths(env).cacheDir
}

/** Compiles one native source into `output`; tests pass a fake. */
export type Compile = (source: string, output: string) => Promise<void>

const swiftc: Compile = async (source, output) => {
  await runFile('swiftc', ['-O', '-o', output, source], 180_000)
}

const clangObjC: Compile = async (source, output) => {
  await runFile('clang', ['-O2', '-fobjc-arc', '-framework', 'Cocoa', '-o', output, source], 180_000)
}

/** Resolves a helper's source file under native/ (.swift preferred, else .m). */
function resolveSource(name: string): { source: string; tool: 'swiftc' | 'clang'; defaultCompile: Compile } {
  const swift = packageFile('native', `${name}.swift`)
  if (existsSync(swift)) return { source: swift, tool: 'swiftc', defaultCompile: swiftc }
  const objc = packageFile('native', `${name}.m`)
  if (existsSync(objc)) return { source: objc, tool: 'clang', defaultCompile: clangObjC }
  return { source: swift, tool: 'swiftc', defaultCompile: swiftc }
}

/** Source hash per helper name, read once per process. */
const hashes = new Map<
  string,
  { source: string; hash: string; tool: 'swiftc' | 'clang'; defaultCompile: Compile }
>()
/** Builds in progress by target path, so concurrent callers in one process share one compiler run. */
const building = new Map<string, Promise<string>>()

/** The compiled binary of native/<name>.{swift,m}, building it on first use. */
export async function nativeBinary(env: Env, name: string, compile?: Compile): Promise<string> {
  let meta = hashes.get(name)
  if (!meta) {
    const resolved = resolveSource(name)
    const hash = createHash('sha256').update(readFileSync(resolved.source)).digest('hex').slice(0, 12)
    meta = { ...resolved, hash }
    hashes.set(name, meta)
  }
  const cache = cacheDir(env)
  const target = join(cache, `${name}-${meta.hash}`)
  if (existsSync(target)) return target
  // No await between this lookup and the set below, so two callers cannot both start a build.
  let pending = building.get(target)
  if (!pending) {
    pending = build(name, meta.source, meta.tool, cache, target, compile ?? meta.defaultCompile).finally(() =>
      building.delete(target),
    )
    building.set(target, pending)
  }
  return pending
}

async function build(
  name: string,
  source: string,
  tool: 'swiftc' | 'clang',
  cache: string,
  target: string,
  compile: Compile,
) {
  await mkdir(cache, { recursive: true })
  // Unique per build, so another deskset process building the same helper never writes the same file.
  const tmp = `${target}.${process.pid}-${randomBytes(4).toString('hex')}.tmp`
  try {
    await compile(source, tmp)
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => undefined)
    throw new UserError(
      `could not build ${name} with ${tool} (${(err as Error).message.split('\n')[0]}); install the Xcode Command Line Tools with \`xcode-select --install\``,
      { code: tool },
    )
  }
  await rename(tmp, target)
  return target
}

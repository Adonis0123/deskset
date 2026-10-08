// Reads the desk with native/desk-read.swift. Reading needs no permission, so it works the same from the CLI, the
// hotkey and a Portal.
import { UserError } from '../core/errors.ts'
import type { Env } from '../core/paths.ts'
import type { DeskState } from '../core/types.ts'
import { nativeBinary, runFile } from './native.ts'

export interface ReadDeskDeps {
  /** Runs the compiled desk-read and returns its stdout; tests pass a fake. */
  run?: () => Promise<Buffer>
}

function failed(reason: string): UserError {
  return new UserError(
    `could not read the desk: ${reason}; run the command again, and if it keeps failing run \`deskset doctor\` and report this message`,
    { code: 'desk-read' },
  )
}

export async function readDesk(env: Env, deps: ReadDeskDeps = {}): Promise<DeskState> {
  // Building the reader fails with its own UserError (`swiftc`); only running it is wrapped here.
  const run = deps.run ?? (async () => runFile(await nativeBinary(env, 'desk-read'), [], 10_000))
  let out: Buffer
  try {
    out = await run()
  } catch (err) {
    if (err instanceof UserError) throw err
    throw failed(`desk-read failed (${(err as Error).message.split('\n')[0]})`)
  }
  let state: unknown
  try {
    state = JSON.parse(out.toString('utf8'))
  } catch {
    throw failed('desk-read printed something that is not JSON')
  }
  if (!state || typeof state !== 'object' || !Array.isArray((state as DeskState).displays))
    throw failed('desk-read printed JSON without a `displays` list')
  return state as DeskState
}

// Reads the desk with native/desk-read.swift. Reading needs no permission, so it works the same from the CLI, the
// hotkey and a Portal.
import type { Env } from '../core/paths.ts'
import type { DeskState } from '../core/types.ts'
import { nativeBinary, runFile } from './native.ts'

export async function readDesk(env: Env): Promise<DeskState> {
  const out = await runFile(await nativeBinary(env, 'desk-read'), [], 10_000)
  return JSON.parse(out.toString('utf8')) as DeskState
}

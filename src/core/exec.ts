import { execFile } from 'node:child_process'
import type { CommandResult, CommandRunner } from './types.ts'

/** The real CommandRunner: no shell, 30 s timeout, a non-zero exit is a result rather than an error. */
export const execCommand: CommandRunner = (cmd, args) =>
  new Promise<CommandResult>((resolve) => {
    execFile(cmd, [...args], { timeout: 30_000, encoding: 'utf8' }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : 127) : 0
      resolve({
        code,
        stdout: String(stdout),
        stderr: String(stderr || (err && code === 127 ? err.message : '')),
      })
    })
  })

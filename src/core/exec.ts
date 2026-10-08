import { type ExecFileException, execFile } from 'node:child_process'
import type { CommandResult, CommandRunner } from './types.ts'

/** Exit code for a program that was not found. */
export const NOT_FOUND = 127
/** Exit code for a run that did not finish: timed out, killed by a signal, or too much output. */
export const DID_NOT_FINISH = -1

/** A CommandRunner without a shell: a non-zero exit is a result rather than an error. */
export function createCommandRunner(timeoutMs = 30_000): CommandRunner {
  return (cmd, args) =>
    new Promise<CommandResult>((resolve) => {
      execFile(cmd, [...args], { timeout: timeoutMs, encoding: 'utf8' }, (err, stdout, stderr) => {
        const out = { stdout: String(stdout), stderr: String(stderr) }
        if (!err) return resolve({ code: 0, ...out })
        const { code, why } = failure(err, cmd, timeoutMs)
        // A program that ran and exited has its own stderr; otherwise say what went wrong.
        resolve({ code, stdout: out.stdout, stderr: out.stderr || why })
      })
    })
}

function failure(err: ExecFileException, cmd: string, timeoutMs: number): { code: number; why: string } {
  if (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
    return { code: DID_NOT_FINISH, why: `${cmd} printed too much output` }
  if (err.killed) return { code: DID_NOT_FINISH, why: `${cmd} did not finish within ${timeoutMs / 1000} s` }
  if (err.signal) return { code: DID_NOT_FINISH, why: `${cmd} was stopped by ${err.signal}` }
  if (typeof err.code === 'number') return { code: err.code, why: '' }
  if (err.code === 'ENOENT') return { code: NOT_FOUND, why: err.message }
  return { code: DID_NOT_FINISH, why: err.message }
}

/** The real CommandRunner, 30 s timeout. */
export const execCommand: CommandRunner = createCommandRunner()

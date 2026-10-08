/**
 * An error caused by what the user asked for or has on disk (missing layout, invalid field), as opposed to a
 * bug. The CLI prints it without a stack and exits 1; `--json` puts `code` in the error envelope.
 * Command-line shape errors (`UsageError`, exit 2) are deliberately not UserErrors.
 */
export class UserError extends Error {
  /** Machine-readable reason, such as `layout-missing`. */
  readonly code?: string
  constructor(message: string, opts: { code?: string } = {}) {
    super(message)
    if (opts.code) this.code = opts.code
  }
}

/** Thrown by parts of deskset that this build does not have yet. */
export function notImplemented(what: string): UserError {
  return new UserError(
    `${what} is not implemented yet in this build of deskset; update deskset and try again`,
    { code: 'not-implemented' },
  )
}

/** Characters a bundle id may have; anything else is refused before it reaches a path or a command. */
export const BUNDLE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/

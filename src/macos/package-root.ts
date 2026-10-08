// Files that ship next to the code (hammerspoon/, native/) are found from the package root, which is the same
// whether deskset runs from its sources or from dist/.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let root: string | undefined

export function packageRoot(): string {
  if (root) return root
  let dir = dirname(fileURLToPath(import.meta.url))
  for (;;) {
    const pkg = join(dir, 'package.json')
    if (existsSync(pkg) && (JSON.parse(readFileSync(pkg, 'utf8')) as { name?: string }).name === 'deskset') {
      root = dir
      return dir
    }
    const up = dirname(dir)
    if (up === dir) throw new Error('cannot find the deskset package root; reinstall deskset')
    dir = up
  }
}

export function packageFile(...parts: string[]): string {
  return join(packageRoot(), ...parts)
}

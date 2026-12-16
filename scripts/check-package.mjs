import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

// npm and pnpm include special root documents even outside package.json#files.
// Refuse the pack before either tool can add a private README or license copy.
const documents = new Set(['README.md', 'README.zh-CN.md', 'LICENSE'])
for (const name of readdirSync('.')) {
  if (/^(readme|copying|licen[cs]e|changelog|changes|history)(\.|$)/i.test(name) && !documents.has(name))
    throw new Error(
      'Unexpected root documentation. Move private README, license or change files outside this checkout before packing.',
    )
}

const { files, bin } = JSON.parse(readFileSync('package.json', 'utf8'))
for (const name of [...documents, ...files.filter((file) => !file.includes('*')), bin.deskset]) {
  if (!existsSync(name) || !lstatSync(name).isFile())
    throw new Error(
      `Missing or linked package file ${name}. Check the checkout and run pnpm build before packing.`,
    )
}

for (const entry of readdirSync('dist/src', { recursive: true, withFileTypes: true })) {
  if (entry.isSymbolicLink()) throw new Error('Linked build output. Run pnpm build before packing.')
  if (!entry.isFile() || !/\.(js|d\.ts)$/i.test(entry.name)) continue
  const output = relative('dist', join(entry.parentPath, entry.name))
  const source = output.replace(/\.(js|d\.ts)$/, '.ts')
  if (
    !existsSync(source) ||
    !lstatSync(source).isFile() ||
    /\.test\.ts$|\.private\.|^src\/testing\//.test(source)
  )
    throw new Error(
      'Unexpected build output. Check for private or stale files, then run pnpm build before packing.',
    )
}

import { constants } from 'node:fs'
import { mkdir, open, realpath } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { UserError } from '../core/errors.ts'
import { parseJsonSafely, writeFileAtomic } from '../core/fs-safe.ts'
import type { Paths } from '../core/paths.ts'
import { lockDirectory } from '../macos/apply-lock.ts'
import { createPlugins, isPluginId, type PluginId, type Preferences } from './registry.ts'

const MAX_BYTES = 16 * 1024
const file = (paths: Paths) => join(paths.configDir, 'config.json')
const invalid = (reason: string) =>
  new UserError(
    `Invalid deskset config.json: ${reason}. Fix the file or move it aside to restore defaults.`,
    { code: 'config-invalid' },
  )

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

interface LocalConfig {
  plugins: Preferences
  panelPort?: number
}

function parse(text: string): LocalConfig {
  let value: unknown
  try {
    value = parseJsonSafely(text, 'config.json')
  } catch {
    throw invalid('expected valid JSON')
  }
  if (
    !record(value) ||
    value.schemaVersion !== 1 ||
    !record(value.plugins) ||
    Object.keys(value).some((k) => k !== 'schemaVersion' && k !== 'plugins' && k !== 'panelPort')
  ) {
    throw invalid('expected schemaVersion 1, a plugins object and optionally panelPort')
  }
  const prefs: Preferences = {}
  for (const [id, enabled] of Object.entries(value.plugins)) {
    if (!isPluginId(id) || typeof enabled !== 'boolean')
      throw invalid('use true or false for an ID from `deskset plugins`')
    prefs[id] = enabled
  }
  const port = value.panelPort
  if (port !== undefined && (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535))
    throw invalid('set panelPort to an integer from 1 to 65535')
  return { plugins: prefs, panelPort: port }
}

// DESKSET_LAYOUT may be relative or reach the same directory through an alias.
// A snapshot and the preference writer must never replace each other's file.
export async function checkLayoutTarget(paths: Paths, target = paths.layoutFile) {
  if (basename(target).toLowerCase() !== 'config.json') return
  const canonical = async (dir: string) => (await realpath(dir).catch(() => resolve(dir))).toLowerCase()
  if ((await canonical(dirname(target))) === (await canonical(paths.configDir)))
    throw invalid('point DESKSET_LAYOUT at a separate layout file')
}

async function readPreferences(paths: Paths): Promise<LocalConfig> {
  await checkLayoutTarget(paths)
  try {
    const handle = await open(file(paths), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const info = await handle.stat()
      if (
        !info.isFile() ||
        info.nlink !== 1 ||
        info.size > MAX_BYTES ||
        info.uid !== process.getuid?.() ||
        (info.mode & 0o077) !== 0
      )
        throw invalid('use a small regular file you own with no other links and chmod 600')
      const bytes = Buffer.alloc(MAX_BYTES + 1)
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0)
      if (bytesRead > MAX_BYTES) throw invalid('keep the file under 16 KiB')
      return parse(bytes.toString('utf8', 0, bytesRead))
    } finally {
      await handle.close()
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { plugins: {} }
    if (err instanceof UserError) throw err
    throw invalid('check that the file is readable and is not a symlink')
  }
}

export async function readPlugins(paths: Paths) {
  const { plugins, panelPort } = await readPreferences(paths)
  return createPlugins(plugins, panelPort)
}

export async function setPlugins(paths: Paths, ids: readonly PluginId[], enabled: boolean) {
  await checkLayoutTarget(paths)
  await mkdir(paths.configDir, { recursive: true, mode: 0o700 })
  const guard = await lockDirectory(paths.configDir).catch(() => {
    throw new UserError(
      'Cannot lock the deskset configuration directory. Check its permissions and try again.',
      { code: 'config-locked' },
    )
  })
  try {
    const { plugins, panelPort } = await readPreferences(paths)
    for (const id of ids) {
      if (enabled) delete plugins[id]
      else plugins[id] = false
    }
    await writeFileAtomic(
      file(paths),
      `${JSON.stringify({ schemaVersion: 1, plugins, panelPort }, null, 2)}\n`,
      0o600,
    )
    return createPlugins(plugins, panelPort)
  } finally {
    await guard.close()
  }
}

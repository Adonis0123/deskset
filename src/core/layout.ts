// Layout file: parse, validate with field-precise errors, read and write atomically (spec §2, §3).
import { readFile } from 'node:fs/promises'
import { UserError } from './errors.ts'
import { parseJsonSafely, writeFileAtomic } from './fs-safe.ts'
import type { DesktopSpec, DisplaySpec, Layout, Placement } from './types.ts'

export type LayoutRead =
  | { status: 'missing'; path: string }
  | { status: 'invalid'; path: string; errors: string[] }
  | { status: 'ok'; path: string; layout: Layout }

const BUNDLE_ID = /^[A-Za-z0-9-]+(\.[A-Za-z0-9_-]+)+$/
const ROOT_KEYS = ['schemaVersion', 'displays', 'ignore']
const DISPLAY_KEYS = ['uuid', 'name', 'desktops']
const DESKTOP_KEYS = ['placements']
const PLACEMENT_KEYS = ['app', 'name', 'url', 'path']

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function unknownKeys(obj: Record<string, unknown>, allowed: string[], at: string, errors: string[]) {
  for (const k of Object.keys(obj))
    if (!allowed.includes(k))
      errors.push(`${at}${at ? '.' : ''}${k}: unknown field; remove it (allowed: ${allowed.join(', ')})`)
}

function bundleIdError(at: string, v: unknown): string | undefined {
  if (typeof v !== 'string' || v === '')
    return `${at}: missing; set it to the app's bundle id, such as "com.google.Chrome"`
  if (!BUNDLE_ID.test(v))
    return `${at}: "${v}" is not a bundle id; use one such as "com.google.Chrome" (find it with: osascript -e 'id of app "${v}"')`
  return undefined
}

function validatePlacement(v: unknown, at: string, errors: string[]): Placement | undefined {
  if (!isObject(v)) {
    errors.push(`${at}: must be an object such as { "app": "com.google.Chrome" }`)
    return undefined
  }
  unknownKeys(v, PLACEMENT_KEYS, at, errors)
  const appErr = bundleIdError(`${at}.app`, v.app)
  if (appErr) errors.push(appErr)
  const p: Placement = { app: String(v.app) }
  for (const key of ['name', 'url', 'path'] as const) {
    const value = v[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value === '') {
      errors.push(`${at}.${key}: must be a non-empty string; remove the field if it is not needed`)
      continue
    }
    if (key === 'url' && !URL.canParse(value))
      errors.push(`${at}.url: "${value}" is not a URL; write it in full, such as "https://example.com/"`)
    if (key === 'path' && !value.startsWith('/') && !value.startsWith('~/'))
      errors.push(`${at}.path: "${value}" must be absolute or start with "~/"`)
    p[key] = value
  }
  return p
}

function validateDesktop(v: unknown, at: string, errors: string[]): DesktopSpec {
  if (!isObject(v)) {
    errors.push(`${at}: must be an object such as { "placements": [] }`)
    return { placements: [] }
  }
  unknownKeys(v, DESKTOP_KEYS, at, errors)
  if (!Array.isArray(v.placements)) {
    errors.push(`${at}.placements: must be a list; use [] for an empty Desktop`)
    return { placements: [] }
  }
  const placements: Placement[] = []
  v.placements.forEach((p, i) => {
    const placement = validatePlacement(p, `${at}.placements[${i}]`, errors)
    if (placement) placements.push(placement)
  })
  return { placements }
}

function validateDisplay(v: unknown, at: string, errors: string[]): DisplaySpec | undefined {
  if (!isObject(v)) {
    errors.push(`${at}: must be an object with uuid, name and desktops`)
    return undefined
  }
  unknownKeys(v, DISPLAY_KEYS, at, errors)
  if (typeof v.uuid !== 'string' || v.uuid === '')
    errors.push(`${at}.uuid: missing; set it to the Display's UUID (\`deskset status --json\` lists them)`)
  if (typeof v.name !== 'string')
    errors.push(`${at}.name: missing; add a name for the Display (shown only, any text)`)
  let desktops: DesktopSpec[] = []
  if (!Array.isArray(v.desktops) || v.desktops.length === 0)
    errors.push(`${at}.desktops: must be a list with at least one Desktop, such as [{ "placements": [] }]`)
  else desktops = v.desktops.map((d, i) => validateDesktop(d, `${at}.desktops[${i}]`, errors))
  // An invalid uuid or name has an error above, so the Layout is never returned; '' only keeps the types simple.
  return {
    uuid: typeof v.uuid === 'string' ? v.uuid : '',
    name: typeof v.name === 'string' ? v.name : '',
    desktops,
  }
}

/** Returns the Layout, or every problem found, each naming the field and how to fix it. */
export function validateLayout(data: unknown): { layout: Layout } | { errors: string[] } {
  const errors: string[] = []
  if (!isObject(data))
    return {
      errors: [
        'the file must hold a JSON object such as { "schemaVersion": 1, "displays": [], "ignore": [] }',
      ],
    }
  unknownKeys(data, ROOT_KEYS, '', errors)
  if (data.schemaVersion !== 1)
    errors.push(
      data.schemaVersion === undefined
        ? 'schemaVersion: missing; add "schemaVersion": 1'
        : `schemaVersion: must be 1 (found ${JSON.stringify(data.schemaVersion)}); this deskset reads version 1 only`,
    )
  const displays: DisplaySpec[] = []
  if (!Array.isArray(data.displays)) errors.push('displays: must be a list of Displays; use [] for none')
  else {
    const seen = new Map<string, number>()
    data.displays.forEach((d, i) => {
      const display = validateDisplay(d, `displays[${i}]`, errors)
      if (!display) return
      const first = seen.get(display.uuid)
      if (display.uuid && first !== undefined)
        errors.push(`displays[${i}].uuid: same UUID as displays[${first}]; list each Display once`)
      else if (display.uuid) seen.set(display.uuid, i)
      displays.push(display)
    })
  }
  const ignore: string[] = []
  if (data.ignore !== undefined) {
    if (!Array.isArray(data.ignore)) errors.push('ignore: must be a list of bundle ids; use [] for none')
    else
      data.ignore.forEach((id, i) => {
        const err = bundleIdError(`ignore[${i}]`, id)
        if (err) errors.push(err)
        else ignore.push(id as string)
      })
  }
  if (errors.length) return { errors }
  return { layout: { schemaVersion: 1, displays, ignore } }
}

/** `<path> is not a valid layout:` and one indented line per problem; the Doctor Finding adds its own fix. */
export function layoutProblems(path: string, errors: readonly string[]): string {
  return `${path} is not a valid layout:\n${errors.map((e) => `  ${e}`).join('\n')}`
}

/** The problems and what to do about them, for errors. */
export function layoutErrorMessage(path: string, errors: readonly string[]): string {
  return `${layoutProblems(path, errors)}\nFix the fields above, or run \`deskset snapshot\` to rewrite the file from the current desk.`
}

/** Parses layout text; throws a UserError (`layout-invalid`) that lists every bad field. */
export function parseLayout(text: string, path = 'layout.json'): Layout {
  const result = checkLayoutText(text, path)
  if ('errors' in result)
    throw new UserError(layoutErrorMessage(path, result.errors), { code: 'layout-invalid' })
  return result.layout
}

function checkLayoutText(text: string, path: string): { layout: Layout } | { errors: string[] } {
  let data: unknown
  try {
    data = parseJsonSafely(text, path)
  } catch (err) {
    return { errors: [(err as Error).message] }
  }
  return validateLayout(data)
}

export async function readLayout(path: string): Promise<LayoutRead> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { status: 'missing', path }
    throw new UserError(`cannot read ${path}: ${(err as Error).message}; check the file's permissions`, {
      code: 'layout-unreadable',
    })
  }
  const result = checkLayoutText(text, path)
  return 'errors' in result
    ? { status: 'invalid', path, errors: result.errors }
    : { status: 'ok', path, layout: result.layout }
}

/** The Layout, or a UserError telling the user how to get a valid one. */
export function requireLayout(read: LayoutRead): Layout {
  if (read.status === 'ok') return read.layout
  if (read.status === 'missing')
    throw new UserError(
      `no layout at ${read.path} yet; run \`deskset snapshot\` to write one from the current desk`,
      {
        code: 'layout-missing',
      },
    )
  throw new UserError(layoutErrorMessage(read.path, read.errors), { code: 'layout-invalid' })
}

export function formatLayout(layout: Layout): string {
  return `${JSON.stringify(layout, null, 2)}\n`
}

export async function writeLayout(path: string, layout: Layout): Promise<void> {
  await writeFileAtomic(path, formatLayout(layout), 0o600)
}

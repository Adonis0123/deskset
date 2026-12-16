// "Let AI fix it" (ADR-0004): the handler's `ask` option, the boot data, the buttons the real page script renders
// for Doctor Findings in a fake DOM, the message it posts to the parent page, and the shipped ai-tasks.json.
// Never touches the real desk, `defaults` or HOME.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import type { Finding } from '../core/types.ts'
import { createPanelHandler, type PanelHandlerOptions } from './handler.ts'
import { renderPage } from './page.ts'
import { askFacts, canAskAi, postAsk } from './page-logic.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const LABELS = { code: 'Check', level: 'Level', message: 'Problem', fix: 'Suggested fix' }

const make = (ask: unknown) => () =>
  createPanelHandler({
    runtime: () => {
      throw new Error('not used')
    },
    allowedHosts: ['127.0.0.1:1'],
    ask: ask as PanelHandlerOptions['ask'],
  })

function bootOf(html: string) {
  return JSON.parse(/<script type="application\/json" id="deskset-boot">(.*?)<\/script>/.exec(html)![1]!)
}

// ---------- a minimal DOM, enough for the page script to render the Checks section ----------

class FakeNode {}
class FakeEl extends FakeNode {
  tag: string
  className = ''
  textContent = ''
  hidden = false
  disabled = false
  attrs: Record<string, string> = {}
  kids: (FakeEl | string)[] = []
  listeners: Record<string, (() => void)[]> = {}
  style = { setProperty: () => {}, removeProperty: () => {} }
  classList = { toggle: () => {}, add: () => {}, remove: () => {}, contains: () => false }
  constructor(tag: string) {
    super()
    this.tag = tag
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = v
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null
  }
  removeAttribute(k: string) {
    delete this.attrs[k]
  }
  addEventListener(type: string, fn: () => void) {
    this.listeners[type] = [...(this.listeners[type] ?? []), fn]
  }
  append(...kids: (FakeEl | string)[]) {
    this.kids.push(...kids)
  }
  replaceChildren() {
    this.kids = []
  }
  getClientRects() {
    return []
  }
  focus() {}
  scrollIntoView() {}
  matches() {
    return false
  }
  /** Every element below this one, depth first. */
  all(): FakeEl[] {
    return this.kids.flatMap((k) => (k instanceof FakeEl ? [k, ...k.all()] : []))
  }
  text(): string {
    return this.kids.map((k) => (k instanceof FakeEl ? k.text() : k)).join('')
  }
}

/** Unknown properties of an element (dialog methods, popovers) answer with a no-op function. */
function el(tag: string): FakeEl {
  return new Proxy(new FakeEl(tag), {
    get: (t, k, r) => (k in t ? Reflect.get(t, k, r) : () => undefined),
  })
}

const finding = (f: Partial<Finding> & Pick<Finding, 'id' | 'level'>): Finding => ({
  message: `${f.id} message`,
  ...f,
})

const FINDINGS: Finding[] = [
  finding({
    level: 'fail',
    id: 'hammerspoon',
    message: 'Hammerspoon has no Accessibility permission\n\n  so deskset cannot switch Desktops',
    fix: 'grant it in System Settings',
  }),
  finding({ level: 'warn', id: 'settings.mru-spaces', fixable: true, fix: 'deskset doctor --fix' }),
  finding({ level: 'warn', id: 'install.init-lua', fix: 'deskset install' }),
  finding({ level: 'ok', id: 'layout' }),
]

/**
 * Renders the page with `ask`, runs its script against the fake DOM with `framed` deciding whether `window.parent`
 * is another window, answers /api/state with FINDINGS, and returns the "Let AI fix it" buttons and the messages
 * posted to the parent.
 */
async function runChecks(opts: {
  ask?: { bridge: 'postMessage' }
  framed: boolean
  lang?: 'en' | 'zh'
  portalAi?: () => boolean
}) {
  const html = renderPage({
    basePath: '',
    token: 't',
    nonce: 'n',
    lang: opts.lang ?? 'en',
    ...(opts.ask ? { ask: opts.ask } : {}),
  })
  const json = (id: string) =>
    new RegExp(`<script type="application/json" id="${id}">(.*?)</script>`).exec(html)![1]!
  const script = /<script nonce="n">([\s\S]*?)<\/script>/.exec(html)![1]!
  const els = new Map<string, FakeEl>()
  const byId = (id: string) => {
    if (!els.has(id)) els.set(id, el('div'))
    return els.get(id)!
  }
  byId('deskset-boot').textContent = json('deskset-boot')
  byId('deskset-i18n').textContent = json('deskset-i18n')
  const posted: { message: unknown; targetOrigin: string }[] = []
  const parent = {
    postMessage: (message: unknown, targetOrigin: string) => posted.push({ message, targetOrigin }),
  }
  const win: Record<string, unknown> = {
    location: { origin: 'https://portal.example.test' },
    addEventListener: () => {},
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  }
  win.parent = opts.framed ? parent : win
  const state = {
    schemaVersion: 1,
    app: 'deskset',
    version: '0',
    build: bootOf(html).build,
    readOnly: false,
    generatedAt: '2026-10-18T00:00:00.000Z',
    layoutPath: '~/.config/deskset/layout.json',
    layout: 'missing',
    doctor: { status: 'fail', findings: FINDINGS },
    fixable: true,
  }
  const document = {
    getElementById: byId,
    createElement: el,
    createElementNS: (_ns: string, tag: string) => el(tag),
    createTextNode: (s: string) => s,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    documentElement: el('html'),
    body: el('body'),
    activeElement: null,
    hidden: false,
  }
  runInNewContext(script, {
    document,
    window: win,
    Node: FakeNode,
    CSS: { escape: (s: string) => s },
    navigator: { language: 'en-US' },
    localStorage: { getItem: () => null, setItem: () => {} },
    location: { reload: () => {} },
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => (opts.portalAi ? { ...state, capabilities: { portalAi: opts.portalAi() } } : state),
    }),
    setInterval: () => 0,
    setTimeout: () => 0,
    clearTimeout: () => {},
  })
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r))
  const rows = byId('findings')
    .all()
    .filter((e) => e.tag === 'li')
  const buttons = byId('findings')
    .all()
    .filter((e) => e.className.includes('ask-btn'))
  return {
    rows,
    buttons,
    posted,
    click: async (b: FakeEl) => {
      for (const fn of b.listeners.click ?? []) await fn()
    },
  }
}

describe('panel ask option', () => {
  it('accepts only { bridge: "postMessage" } or nothing, throwing a TypeError otherwise', () => {
    for (const bad of [
      null,
      {},
      { bridge: 'iframe' },
      { bridge: 'postMessage', extra: 1 },
      'postMessage',
      [],
      true,
      1,
    ])
      assert.throws(
        make(bad),
        (e: unknown) => e instanceof TypeError && /bridge: "postMessage"/.test(e.message),
        JSON.stringify(bad),
      )
    for (const ok of [undefined, { bridge: 'postMessage' }]) assert.doesNotThrow(make(ok))
  })

  it('passes the bridge into the page boot data, null without the option', async () => {
    for (const [ask, want] of [
      [undefined, null],
      [{ bridge: 'postMessage' }, { bridge: 'postMessage' }],
    ] as const) {
      // The handler checks Host, so it is created once the port is known.
      const server = createServer()
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
      const host = `127.0.0.1:${(server.address() as AddressInfo).port}`
      const handler = createPanelHandler({
        runtime: () => {
          throw new Error('the page itself reads no runtime')
        },
        allowedHosts: [host],
        ...(ask ? { ask } : {}),
      })
      server.on('request', (req, res) => void handler(req, res))
      try {
        const html = await (await fetch(`http://${host}/`)).text()
        assert.deepEqual(bootOf(html).ask, want)
      } finally {
        server.close()
      }
    }
  })
})

describe('Let AI fix it buttons', () => {
  it('appear only with the bridge, inside a frame, and only on Findings Fix settings cannot fix', async () => {
    const page = await runChecks({ ask: { bridge: 'postMessage' }, framed: true })
    assert.equal(page.rows.length, 3, 'the three issues are listed; the passed check stays folded')
    assert.equal(page.buttons.length, 2)
    assert.deepEqual(
      page.buttons.map((b) => b.attrs['data-focus']),
      ['ask-hammerspoon', 'ask-install.init-lua'],
    )
    assert.equal(page.buttons[0]!.text(), 'Let AI fix it')

    assert.equal((await runChecks({ framed: true })).buttons.length, 0, 'no bridge, no button')
    const alone = await runChecks({ ask: { bridge: 'postMessage' }, framed: false })
    assert.equal(alone.buttons.length, 0, 'a page on its own shows no button')
    assert.equal(alone.rows.length, 3, 'and still lists the issues')
  })

  it('rechecks a stale AI button before disclosing a finding to the embedding page', async () => {
    let allowed = true
    const page = await runChecks({ ask: { bridge: 'postMessage' }, framed: true, portalAi: () => allowed })
    assert.equal(page.buttons.length, 2)
    allowed = false
    await page.click(page.buttons[0]!)
    assert.equal(page.posted.length, 0)
    const fresh = await runChecks({ ask: { bridge: 'postMessage' }, framed: true, portalAi: () => allowed })
    assert.equal(fresh.buttons.length, 0)
  })

  it('posts the exact message to the parent with the page origin as the target', async () => {
    const page = await runChecks({ ask: { bridge: 'postMessage' }, framed: true })
    await page.click(page.buttons[0]!)
    assert.equal(page.posted.length, 1)
    assert.equal(page.posted[0]!.targetOrigin, 'https://portal.example.test')
    assert.deepEqual(JSON.parse(JSON.stringify(page.posted[0]!.message)), {
      type: 'local-tools:ask',
      version: 1,
      preset: 'fix',
      facts: [
        { label: 'Check', value: 'hammerspoon' },
        { label: 'Level', value: 'fail' },
        {
          label: 'Problem',
          value: 'Hammerspoon has no Accessibility permission so deskset cannot switch Desktops',
        },
        { label: 'Suggested fix', value: 'grant it in System Settings' },
      ],
    })
  })

  it('labels the facts in the page language', async () => {
    const page = await runChecks({ ask: { bridge: 'postMessage' }, framed: true, lang: 'zh' })
    assert.equal(page.buttons[1]!.text(), '让 AI 修复')
    await page.click(page.buttons[1]!)
    const msg = page.posted[0]!.message as { facts: { label: string }[] }
    assert.deepEqual([...msg.facts.map((f) => f.label)], ['检查项', '级别', '问题', '建议的处理'])
  })
})

describe('ask helpers', () => {
  it('canAskAi: bridge, frame, not ok, not fixable', () => {
    const bridge = { bridge: 'postMessage' }
    assert.equal(canAskAi(bridge, true, { level: 'warn' }), true)
    assert.equal(canAskAi(bridge, true, { level: 'fail', fixable: false }), true)
    assert.equal(canAskAi(bridge, true, { level: 'warn', fixable: true }), false)
    assert.equal(canAskAi(bridge, true, { level: 'ok' }), false)
    assert.equal(canAskAi(bridge, false, { level: 'fail' }), false)
    assert.equal(canAskAi(null, true, { level: 'fail' }), false)
    assert.equal(canAskAi({ bridge: 'other' }, true, { level: 'fail' }), false)
  })

  it('askFacts flattens every value to one line within the contract limits and drops empty ones', () => {
    const long = `first line\r\nsecond\tline ${'x'.repeat(3000)}`
    const facts = askFacts(
      { level: 'warn', id: 'display.A', message: long, fix: ' \n ' },
      { ...LABELS, code: 'L'.repeat(100) },
    )
    assert.equal(facts.length, 3, 'a blank fix is left out')
    for (const f of facts) {
      assert.ok(!/[\r\n\t]/.test(f.label + f.value), 'one line each')
      assert.ok(f.label.length <= 80 && f.value.length <= 2000)
    }
    assert.equal(facts[0]!.label.length, 80)
    assert.ok(facts[0]!.label.endsWith('…'))
    const message = facts[2]!.value
    assert.equal(message.length, 2000)
    assert.ok(message.startsWith('first line second line x'))
    assert.ok(message.endsWith('…'))
    // A cut never leaves half of a surrogate pair.
    const emoji = askFacts({ level: 'warn', id: 'x', message: `${'a'.repeat(1998)}😀😀` }, LABELS)[2]!.value
    assert.ok(emoji.length <= 2000)
    assert.ok(!/[\uD800-\uDBFF]…$/.test(emoji))
  })

  it('postAsk posts nothing without the bridge or outside a frame', () => {
    const posted: unknown[] = []
    const parent = { postMessage: (m: unknown) => posted.push(m) }
    const framed = { parent, location: { origin: 'https://portal.example.test' } }
    const alone: { parent: unknown; location: { origin: string } } = {
      parent: null,
      location: framed.location,
    }
    alone.parent = alone
    assert.equal(postAsk(null, [], framed), false)
    assert.equal(postAsk({ bridge: 'postMessage' }, [], alone as Parameters<typeof postAsk>[2]), false)
    assert.equal(postAsk({ bridge: 'postMessage' }, [], { parent: null, location: framed.location }), false)
    assert.equal(posted.length, 0)
    assert.equal(postAsk({ bridge: 'postMessage' }, [{ label: 'a', value: 'b' }], framed), true)
    assert.deepEqual(posted, [
      { type: 'local-tools:ask', version: 1, preset: 'fix', facts: [{ label: 'a', value: 'b' }] },
    ])
  })
})

describe('ai-tasks.json', () => {
  const both = (v: unknown) =>
    Boolean(v) &&
    typeof v === 'object' &&
    typeof (v as { en?: unknown }).en === 'string' &&
    typeof (v as { zh?: unknown }).zh === 'string'

  it('follows the AI Task declaration (version 1) and ships in the package', () => {
    const decl = JSON.parse(readFileSync(join(ROOT, 'ai-tasks.json'), 'utf8'))
    assert.equal(decl.version, 1)
    assert.deepEqual(Object.keys(decl.tools), ['deskset'])
    const tool = decl.tools.deskset
    assert.equal(tool.skill, 'deskset')
    assert.ok(
      readFileSync(join(ROOT, 'skills', tool.skill, 'SKILL.md'), 'utf8').startsWith('---\nname: deskset\n'),
    )
    assert.equal(tool.skillInstall, null)
    assert.equal(tool.cwd, 'engine')
    assert.equal(tool.contribute, null)
    assert.equal(tool.presets.length, 1)
    const fix = tool.presets[0]
    assert.equal(fix.id, 'fix')
    assert.match(fix.id, /^[a-z][a-z0-9-]*$/)
    for (const key of ['title', 'what', 'placeholder', 'pointers']) assert.ok(both(fix[key]), key)
    assert.ok(Array.isArray(fix.examples) && fix.examples.length <= 3)
    assert.equal(fix.native, undefined)
    assert.match(fix.pointers.en, /deskset doctor --json/)
    assert.match(fix.pointers.zh, /deskset doctor --json/)

    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
    assert.ok(pkg.files.includes('ai-tasks.json'))
  })
})

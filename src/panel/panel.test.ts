// Panel: the handler's security rules (Host, Origin, token, CSP, basePath), the API shapes over a fake desk, the
// read-only mode, the standalone server and the theme. Never touches the real desk, `defaults` or HOME.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { runInNewContext } from 'node:vm'
import { tildify } from '../core/paths.ts'
import type { Layout } from '../core/types.ts'
import { createRuntime, type RuntimeDeps } from '../runtime.ts'
import {
  FakeDesk,
  type FakeDisplay,
  fakeClock,
  fakeDefaults,
  fakeHammerspoon,
  fakeInstall,
  win,
} from '../testing/fake-desk.ts'
import {
  type ApplyResponse,
  createPanelHandler,
  type FixResponse,
  MAX_BODY_BYTES,
  MAX_QUEUED_WRITES,
  type PanelHandler,
  type PanelHandlerOptions,
  type PanelState,
  type SnapshotResponse,
} from './handler.ts'
import { jsonForScript, renderPage } from './page.ts'
import { pageStyles } from './page-styles.ts'
import { startPanelServer } from './server.ts'
import { resolveTheme } from './theme.ts'

const SLACK = 'com.tinyspeck.slackmacgap'
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
const NOTION = 'notion.id'

const displays = (): FakeDisplay[] => [
  {
    uuid: 'A',
    name: 'Built-in',
    current: 1,
    desktops: [
      { spaceId: 1, windows: [win(1, SLACK, { appName: 'Slack' })] },
      { spaceId: 2, windows: [] },
    ],
  },
]

const layout: Layout = {
  schemaVersion: 1,
  displays: [
    {
      uuid: 'A',
      name: 'Built-in',
      desktops: [
        { placements: [{ app: SLACK, name: 'Slack' }] },
        { placements: [{ app: NOTION, name: 'Notion' }] },
      ],
    },
    { uuid: 'GONE', name: 'Studio', desktops: [{ placements: [{ app: SLACK }] }] },
  ],
  ignore: ['com.apple.ActivityMonitor'],
}

interface Desk {
  home: string
  layoutPath: string
  desk: FakeDesk
  defaults: ReturnType<typeof fakeDefaults>
  deps: RuntimeDeps
}

async function withDesk(
  fn: (d: Desk) => Promise<void>,
  opts: { layout?: Layout | string; settingOn?: boolean } = {},
) {
  const home = await mkdtemp(join(tmpdir(), 'deskset-panel-'))
  const layoutPath = join(home, '.config', 'deskset', 'layout.json')
  try {
    if (opts.layout !== undefined) {
      await mkdir(join(layoutPath, '..'), { recursive: true })
      await writeFile(layoutPath, typeof opts.layout === 'string' ? opts.layout : JSON.stringify(opts.layout))
    }
    const desk = new FakeDesk(displays())
    const defaults = fakeDefaults(opts.settingOn ?? false)
    const deps: RuntimeDeps = {
      env: { HOME: home },
      driver: desk,
      hammerspoon: fakeHammerspoon(),
      install: fakeInstall(),
      run: defaults,
      clock: fakeClock(),
      icons: async (id) => (id === SLACK ? PNG : undefined),
    }
    await fn({ home, layoutPath, desk, defaults, deps })
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}

/** Listens on a free port, then builds the handler for that port's Host. */
async function serve(make: (port: number) => PanelHandler) {
  let handler: PanelHandler | undefined
  const server = createServer((req, res) => {
    void handler!(req, res).then((handled) => {
      if (!handled) {
        res.writeHead(404)
        res.end('outer')
      }
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as AddressInfo).port
  handler = make(port)
  return { server, port, handler }
}

const close = (s: Server) =>
  new Promise<void>((r) => {
    s.close(() => r())
    s.closeAllConnections()
  })

/** Raw HTTP request: unlike fetch, node:http lets a test set the Host header (DNS rebinding, embedding). */
function request(
  port: number,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<{ status: number; text: string; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let text = ''
      res.on('data', (d: Buffer) => (text += d))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text, headers: res.headers }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

async function post<T = Record<string, unknown>>(
  port: number,
  path: string,
  body: unknown,
  headers: Record<string, string>,
): Promise<{ status: number; body: T }> {
  const r = await request(
    port,
    'POST',
    path,
    { 'content-type': 'application/json', ...headers },
    typeof body === 'string' ? body : JSON.stringify(body),
  )
  let parsed = {} as T
  try {
    parsed = JSON.parse(r.text) as T
  } catch {}
  return { status: r.status, body: parsed }
}

/** A handler on a free port with a runtime over the fake desk; `good` are the headers a real page sends. */
async function panel(d: Desk, extra: Partial<PanelHandlerOptions> = {}) {
  const s = await serve((port) =>
    createPanelHandler({
      runtime: () => createRuntime(d.deps),
      allowedHosts: [`127.0.0.1:${port}`],
      ...extra,
    }),
  )
  const good = { origin: `http://127.0.0.1:${s.port}`, 'x-deskset-token': s.handler.token }
  const state = async () => (await (await fetch(`http://127.0.0.1:${s.port}/api/state`)).json()) as PanelState
  return { ...s, good, state }
}

describe('panel build', () => {
  it('reports the same build in the page and in /api/state, so an unchanged page never reloads itself', async () => {
    await withDesk(async (d) => {
      const { server, port, state } = await panel(d)
      try {
        const html = await (await fetch(`http://127.0.0.1:${port}/`)).text()
        const boot = JSON.parse(
          /<script type="application\/json" id="deskset-boot">(.*?)<\/script>/.exec(html)![1]!,
        )
        assert.match(boot.build, /^[\w-]{12}$/)
        assert.equal((await state()).build, boot.build)
      } finally {
        server.close()
      }
    })
  })
})

describe('panel app icons', () => {
  it('serves its mark at icon.svg and favicon.svg, and the page links the favicon with the mark version', async () => {
    await withDesk(async (d) => {
      const { server, port } = await panel(d)
      try {
        for (const [path, viewBox] of [
          ['/icon.svg', '3 3 58 58'],
          ['/favicon.svg', '0 0 32 32'],
        ]) {
          const r = await fetch(`http://127.0.0.1:${port}${path}`)
          assert.equal(r.status, 200, path)
          assert.match(r.headers.get('content-type') ?? '', /^image\/svg\+xml/)
          const svg = await r.text()
          assert.match(svg, /^<svg xmlns=[\s\S]*aria-label="deskset"[\s\S]*#f2b35e/)
          assert.match(svg, new RegExp(`viewBox="${viewBox}"`), path)
        }
        const page = await (await fetch(`http://127.0.0.1:${port}/`)).text()
        assert.match(page, /<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg\?v=[0-9a-f]{10}">/)
      } finally {
        server.close()
      }
    })
  })

  it('serves an installed app icon with an ETag (304 when unchanged), 404 for an unknown app, 400 for a bad id', async () => {
    await withDesk(async (d) => {
      const { server, port } = await panel(d)
      try {
        const ok = await fetch(`http://127.0.0.1:${port}/api/icon/${SLACK}.png`)
        assert.equal(ok.status, 200)
        assert.equal(ok.headers.get('content-type'), 'image/png')
        assert.match(ok.headers.get('cache-control') ?? '', /no-cache/)
        assert.deepEqual(new Uint8Array(await ok.arrayBuffer()), PNG)
        const etag = ok.headers.get('etag') ?? ''
        assert.ok(etag)
        const again = await fetch(`http://127.0.0.1:${port}/api/icon/${SLACK}.png`, {
          headers: { 'if-none-match': etag },
        })
        assert.equal(again.status, 304, 'unchanged icon')
        assert.equal((await fetch(`http://127.0.0.1:${port}/api/icon/${NOTION}.png`)).status, 404)
        for (const bad of ['..%2Fetc.png', '.hidden.png', 'a%20b.png'])
          assert.equal((await fetch(`http://127.0.0.1:${port}/api/icon/${bad}`)).status, 400, bad)
      } finally {
        server.close()
      }
    })
  })
})

describe('panel handler security', () => {
  it('rejects a bad Host, a missing or foreign Origin, a bad token, big bodies and non-objects', async () => {
    await withDesk(
      async (d) => {
        const { server, port, handler, good } = await panel(d, { version: '9.9.9' })
        try {
          const health = await fetch(`http://127.0.0.1:${port}/api/health`)
          assert.deepEqual(await health.json(), { app: 'deskset', version: '9.9.9' })

          assert.equal((await request(port, 'GET', '/api/state', { host: 'evil.example:80' })).status, 403)
          assert.equal((await request(port, 'GET', '/', { host: 'evil.example:80' })).status, 403)

          const path = '/api/snapshot'
          assert.equal((await post(port, path, {}, { 'x-deskset-token': handler.token })).status, 403)
          assert.equal(
            (await post(port, path, {}, { ...good, origin: 'http://evil.example' })).status,
            403,
            'foreign Origin',
          )
          assert.equal(
            (await post(port, path, {}, { ...good, origin: `https://127.0.0.1:${port}` })).status,
            403,
            'https Origin is not http://<Host>',
          )
          assert.equal((await post(port, path, {}, { origin: good.origin })).status, 403, 'no token')
          const stale = await post<{ code?: string }>(port, path, {}, { ...good, 'x-deskset-token': 'nope' })
          assert.equal(stale.status, 403)
          assert.equal(stale.body.code, 'bad-token')
          // A page whose token went stale (the server restarted) gets the current one from api/session.
          const session = await request(port, 'GET', '/api/session')
          assert.deepEqual(JSON.parse(session.text), { token: handler.token })
          assert.equal(
            (await request(port, 'GET', '/api/session', { 'sec-fetch-site': 'cross-site' })).status,
            403,
          )
          assert.equal((await post(port, path, 'x'.repeat(MAX_BODY_BYTES + 10), good)).status, 413)
          assert.equal((await post(port, path, '[1]', good)).status, 400)
          assert.equal((await post(port, path, { confirm: 'yes' }, good)).status, 400)
          for (const [method, path, allow] of [
            ['GET', '/api/apply', 'POST'],
            ['DELETE', '/api/apply', 'POST'],
            ['POST', '/api/state', 'GET, HEAD'],
            ['PUT', '/', 'GET, HEAD'],
          ] as const) {
            const r = await request(port, method, path, good)
            assert.equal(r.status, 405, `${method} ${path}`)
            assert.equal(r.headers.allow, allow, `${method} ${path}`)
          }
          assert.equal((await post(port, '/api/nothing', {}, good)).status, 404)
          for (const method of ['GET', 'HEAD', 'DELETE', 'PUT'])
            assert.equal((await request(port, method, '/api/nothing')).status, 404, method)
          assert.deepEqual(d.desk.calls, [], 'no refused request reached the desk')
          assert.equal((await post(port, path, {}, good)).status, 200)
        } finally {
          await close(server)
        }
      },
      { layout },
    )
  })

  it('serves the page with a nonce CSP that only same-origin pages may frame', async () => {
    await withDesk(async (d) => {
      const { server, port, handler } = await panel(d)
      try {
        const r = await request(port, 'GET', '/')
        assert.equal(r.status, 200)
        const csp = String(r.headers['content-security-policy'])
        const nonce = /script-src 'nonce-([^']+)'/.exec(csp)?.[1]
        assert.ok(nonce)
        assert.match(csp, /default-src 'none'/)
        assert.match(csp, /frame-ancestors 'self'/)
        assert.match(csp, new RegExp(`style-src 'nonce-${nonce.replace(/[+/=]/g, '\\$&')}'`))
        assert.equal(r.text.match(/<script nonce="/g)?.length, 1)
        assert.ok(r.text.includes(`<style nonce="${nonce}">`))
        assert.ok(r.text.includes(handler.token), 'the page carries the token for its POSTs')
        assert.equal(r.headers['x-content-type-options'], 'nosniff')
        assert.equal(r.headers['cache-control'], 'no-store')
        const again = await request(port, 'GET', '/')
        assert.notEqual(/nonce-([^']+)'/.exec(String(again.headers['content-security-policy']))?.[1], nonce)
      } finally {
        await close(server)
      }
    })
  })

  it('answers false outside basePath and keeps its checks under it', async () => {
    await withDesk(
      async (d) => {
        let handler: PanelHandler | undefined
        const outer = createServer((req, res) => {
          void handler!(req, res).then((done) => {
            if (!done) {
              res.writeHead(200)
              res.end('outer app')
            }
          })
        })
        await new Promise<void>((r) => outer.listen(0, '127.0.0.1', r))
        const port = (outer.address() as AddressInfo).port
        const host = `deskset.localhost:${port}`
        handler = createPanelHandler({
          runtime: createRuntime(d.deps),
          basePath: '/desk/',
          allowedHosts: [host],
        })
        try {
          const get = (path: string, hostHeader = host) => request(port, 'GET', path, { host: hostHeader })
          assert.equal((await get('/other')).text, 'outer app')
          assert.equal((await get('/desktop')).text, 'outer app', 'a sibling path is not under /desk')
          const page = await get('/desk/')
          assert.equal(page.status, 200)
          assert.match(page.text, /"basePath":"\/desk"/)
          assert.equal((await get('/desk')).status, 200)
          assert.equal((await get('/desk/api/state', `127.0.0.1:${port}`)).status, 403)
          const state = JSON.parse((await get('/desk/api/state')).text) as PanelState
          assert.equal(state.layout, 'ok')
          const headers = { host, origin: `http://${host}`, 'x-deskset-token': handler.token }
          assert.equal((await post(port, '/desk/api/snapshot', {}, headers)).status, 200)
          const cross = await post(
            port,
            '/desk/api/snapshot',
            {},
            { ...headers, origin: `http://127.0.0.1:${port}` },
          )
          assert.equal(cross.status, 403)
        } finally {
          await close(outer)
        }
      },
      { layout },
    )
  })

  it('in read-only mode hides the write buttons and refuses every POST, previews included', async () => {
    await withDesk(
      async (d) => {
        const { server, port, good, state } = await panel(d, { readOnly: true })
        try {
          for (const [path, body] of [
            ['/api/apply', {}],
            ['/api/snapshot', { confirm: false }],
            ['/api/snapshot', { confirm: true }],
            ['/api/forget', { display: 'A', confirm: true }],
            ['/api/doctor/fix', { confirm: false }],
            ['/api/doctor/fix', { confirm: true }],
          ] as const) {
            const r = await post<{ code?: string }>(port, path, body, good)
            assert.equal(r.status, 403, path)
            assert.equal(r.body.code, 'read-only')
          }
          assert.deepEqual(d.desk.calls, [])
          assert.equal(d.defaults.value('mru-spaces'), true)
          assert.equal((await state()).readOnly, true)
          const page = (await request(port, 'GET', '/')).text
          assert.match(page, /"readOnly":true/)
        } finally {
          await close(server)
        }
      },
      { layout, settingOn: true },
    )
  })

  it('refuses an unsafe theme when the handler is created', () => {
    assert.throws(
      () =>
        createPanelHandler({
          runtime: createRuntime({ env: { HOME: '/h' } }),
          allowedHosts: [],
          theme: { light: { bg: 'red; } body { display: none' } },
        }),
      /light\.bg/,
    )
  })
})

describe('panel API', () => {
  it('state: the Plan per Display, Desktop and Placement, plus the Doctor Findings, with HOME as ~', async () => {
    await withDesk(
      async (d) => {
        const { server, state } = await panel(d)
        try {
          const s = await state()
          assert.equal(s.schemaVersion, 1)
          assert.equal(s.app, 'deskset')
          assert.equal(s.layout, 'ok')
          assert.equal(s.layoutPath, '~/.config/deskset/layout.json')
          assert.deepEqual(
            s.plan?.displays.map((x) => [x.uuid, x.connected, x.desktopsFound]),
            [
              ['A', true, 2],
              ['GONE', false, 0],
            ],
          )
          assert.deepEqual(
            s.plan?.displays.map((x) => x.desktops.map((k) => k.placements.map((p) => p.status))),
            [[['ok'], ['open']], [['display-missing']]],
          )
          assert.ok(s.doctor?.findings.some((f) => f.id === 'display.GONE' && f.level === 'ok'))
          assert.equal(s.fixable, false)
          assert.ok(!JSON.stringify(s).includes(d.home), 'no absolute HOME path reaches the page')
          assert.deepEqual(d.desk.calls, [], 'reading the state changes nothing')
        } finally {
          await close(server)
        }
      },
      { layout },
    )
  })

  it('state: no layout, an invalid one and an unreadable desk each come back as their own state', async () => {
    await withDesk(async (d) => {
      const { server, state } = await panel(d)
      try {
        const s = await state()
        assert.equal(s.layout, 'missing')
        assert.equal(s.plan, undefined)
        assert.ok(s.doctor?.findings.some((f) => f.id === 'layout' && /deskset snapshot/.test(f.fix ?? '')))
      } finally {
        await close(server)
      }
    })
    await withDesk(
      async (d) => {
        const { server, state } = await panel(d)
        try {
          const s = await state()
          assert.equal(s.layout, 'invalid')
          assert.ok(s.layoutErrors?.length)
        } finally {
          await close(server)
        }
      },
      { layout: '{"schemaVersion":1,"displays":"nope"}' },
    )
    await withDesk(
      async (d) => {
        d.desk.readState = async () => {
          throw new Error('Hammerspoon does not answer')
        }
        const { server, state } = await panel(d)
        try {
          const s = await state()
          assert.equal(s.layout, 'ok')
          assert.equal(s.plan, undefined)
          assert.match(s.planError ?? '', /Hammerspoon does not answer/)
          assert.ok(s.doctor, 'Doctor still reports')
        } finally {
          await close(server)
        }
      },
      { layout },
    )
  })

  it('apply: runs Apply over the runtime and returns the ApplyResult', async () => {
    await withDesk(
      async (d) => {
        const { server, port, good } = await panel(d)
        try {
          const r = await post<ApplyResponse>(port, '/api/apply', {}, good)
          assert.equal(r.status, 200)
          assert.equal(r.body.layoutPath, '~/.config/deskset/layout.json')
          assert.equal(r.body.result.returnedToStart, true)
          assert.deepEqual(
            r.body.result.displays.map((x) => x.desktops.map((k) => k.placements.map((p) => p.status))),
            [[['ok'], ['opened']], [['display-missing']]],
          )
          assert.ok(d.desk.calls.includes(`open ${NOTION}`))
        } finally {
          await close(server)
        }
      },
      { layout },
    )
  })

  it('apply without a layout answers 400 with the next step', async () => {
    await withDesk(async (d) => {
      const { server, port, good } = await panel(d)
      try {
        const r = await post<{ error: string; code: string }>(port, '/api/apply', {}, good)
        assert.equal(r.status, 400)
        assert.equal(r.body.code, 'layout-missing')
        assert.match(r.body.error, /run `deskset snapshot`/)
        assert.ok(r.body.error.includes('~/.config/deskset/layout.json'), r.body.error)
        assert.ok(!r.body.error.includes(d.home), 'the error shows ~, not HOME')
        assert.deepEqual(d.desk.calls, [])
      } finally {
        await close(server)
      }
    })
  })

  it('snapshot: a preview never writes, confirm writes, and a changed desk is shown again instead', async () => {
    await withDesk(async (d) => {
      const { server, port, good } = await panel(d)
      try {
        const preview = await post<SnapshotResponse>(port, '/api/snapshot', { confirm: false }, good)
        assert.equal(preview.status, 200)
        assert.equal(preview.body.previous, 'missing')
        assert.equal(preview.body.written, false)
        assert.deepEqual(preview.body.displays, [{ name: 'Built-in', desktops: 2, placements: 1 }])
        await assert.rejects(readFile(d.layoutPath), 'the preview wrote nothing')

        const wrote = await post<SnapshotResponse>(port, '/api/snapshot', { confirm: true }, good)
        assert.equal(wrote.body.written, true)
        assert.equal((JSON.parse(await readFile(d.layoutPath, 'utf8')) as Layout).displays.length, 1)

        const same = await post<SnapshotResponse>(port, '/api/snapshot', { confirm: false }, good)
        assert.equal(same.body.previous, 'ok')
        assert.deepEqual(same.body.changes, [])
        assert.equal(same.body.needsConfirm, false)

        // A new window appears: the preview lists it, a write confirmed for another list is refused with the new one.
        d.desk.displays[0]!.desktops[1]!.windows.push(win(7, NOTION, { appName: 'Notion' }))
        const diff = await post<SnapshotResponse>(port, '/api/snapshot', { confirm: false }, good)
        assert.equal(diff.body.needsConfirm, true)
        assert.deepEqual(diff.body.changes, ['+ Built-in · Desktop 2: Notion'])
        const before = await readFile(d.layoutPath, 'utf8')
        const stale = await post<{ code: string; data: SnapshotResponse }>(
          port,
          '/api/snapshot',
          { confirm: true, changes: ['- something else'] },
          good,
        )
        assert.equal(stale.status, 409)
        assert.equal(stale.body.code, 'changed')
        assert.deepEqual(stale.body.data.changes, diff.body.changes)
        assert.equal(await readFile(d.layoutPath, 'utf8'), before)

        const ok = await post<SnapshotResponse>(
          port,
          '/api/snapshot',
          { confirm: true, changes: diff.body.changes },
          good,
        )
        assert.equal(ok.body.written, true)
        assert.notEqual(await readFile(d.layoutPath, 'utf8'), before)
        assert.deepEqual(d.desk.calls, [], 'Snapshot only reads the desk')
      } finally {
        await close(server)
      }
    })
  })

  it('adds a New Display and forgets one that is not connected, each after a preview', async () => {
    const start: Layout = {
      schemaVersion: 1,
      displays: [
        { uuid: 'A', name: 'Built-in', desktops: [{ placements: [] }, { placements: [] }] },
        { uuid: 'GONE', name: 'Studio Monitor', desktops: [{ placements: [{ app: NOTION }] }] },
      ],
      ignore: [],
    }
    await withDesk(
      async (d) => {
        d.desk.displays.push({
          uuid: 'NEW',
          name: 'Office Monitor',
          builtIn: false,
          fullScreen: [],
          current: 0,
          desktops: [{ spaceId: 9, windows: [] }],
        })
        const { server, port, good } = await panel(d)
        try {
          const preview = await post<SnapshotResponse>(port, '/api/snapshot', { display: 'NEW' }, good)
          assert.deepEqual(preview.body.changes, ['+ Display Office Monitor (NEW) with 1 Desktop'])
          assert.equal(preview.body.written, false)
          const add = await post<SnapshotResponse>(
            port,
            '/api/snapshot',
            { display: 'NEW', confirm: true, changes: preview.body.changes },
            good,
          )
          assert.equal(add.body.written, true)
          const added = JSON.parse(await readFile(d.layoutPath, 'utf8')) as Layout
          assert.deepEqual(
            added.displays.map((x) => x.uuid),
            ['A', 'GONE', 'NEW'],
          )
          assert.deepEqual(added.displays[0], start.displays[0], 'the other Displays are left as they were')

          const forget = await post<SnapshotResponse>(port, '/api/forget', { display: 'GONE' }, good)
          assert.deepEqual(forget.body.changes, ['- Display Studio Monitor (GONE) with 1 Desktop'])
          await post(
            port,
            '/api/forget',
            { display: 'GONE', confirm: true, changes: forget.body.changes },
            good,
          )
          const left = JSON.parse(await readFile(d.layoutPath, 'utf8')) as Layout
          assert.deepEqual(
            left.displays.map((x) => x.uuid),
            ['A', 'NEW'],
          )
          const missing = await post<{ code: string }>(port, '/api/forget', {}, good)
          assert.equal(missing.status, 400)
        } finally {
          await close(server)
        }
      },
      { layout: start },
    )
  })

  it('doctor fix: the preview shows the command and changes nothing; confirm runs it like --fix --yes', async () => {
    await withDesk(
      async (d) => {
        const { server, port, good, state } = await panel(d)
        try {
          assert.equal((await state()).fixable, true)
          const preview = await post<FixResponse>(port, '/api/doctor/fix', { confirm: false }, good)
          assert.equal(preview.status, 200)
          assert.deepEqual(
            preview.body.fixes.map((f) => [f.id, f.applied]),
            [['settings.mru-spaces', false]],
          )
          assert.match(
            preview.body.fixes[0]!.change,
            /defaults write com\.apple\.dock mru-spaces -bool false/,
          )
          assert.equal(d.defaults.value('mru-spaces'), true)
          assert.ok(!d.defaults.calls.some((c) => c.startsWith('defaults write') || c.startsWith('killall')))

          const done = await post<FixResponse>(port, '/api/doctor/fix', { confirm: true }, good)
          assert.equal(done.body.fixes[0]!.applied, true)
          assert.equal(d.defaults.value('mru-spaces'), false)
          assert.ok(done.body.findings.some((f) => f.id === 'settings.mru-spaces' && f.level === 'ok'))
          assert.equal((await state()).fixable, false)
          const again = await post<FixResponse>(port, '/api/doctor/fix', { confirm: true }, good)
          assert.deepEqual(again.body.fixes, [])
        } finally {
          await close(server)
        }
      },
      { layout, settingOn: true },
    )
  })
})

describe('panel API checks', () => {
  it('snapshot: a first write is refused when the desk changed since the preview, though no changes are listed', async () => {
    await withDesk(async (d) => {
      const { server, port, good } = await panel(d)
      try {
        const preview = await post<SnapshotResponse>(port, '/api/snapshot', { confirm: false }, good)
        assert.equal(preview.body.previous, 'missing')
        assert.deepEqual(preview.body.changes, [])
        assert.match(preview.body.signature, /^[\w-]{22}$/)

        d.desk.displays[0]!.desktops[1]!.windows.push(win(7, NOTION, { appName: 'Notion' }))
        const stale = await post<{ code: string; data: SnapshotResponse }>(
          port,
          '/api/snapshot',
          { confirm: true, changes: preview.body.changes, signature: preview.body.signature },
          good,
        )
        assert.equal(stale.status, 409)
        assert.equal(stale.body.code, 'changed')
        assert.notEqual(stale.body.data.signature, preview.body.signature)
        assert.deepEqual(stale.body.data.displays, [{ name: 'Built-in', desktops: 2, placements: 2 }])
        await assert.rejects(readFile(d.layoutPath), 'nothing was written')

        const ok = await post<SnapshotResponse>(
          port,
          '/api/snapshot',
          { confirm: true, changes: [], signature: stale.body.data.signature },
          good,
        )
        assert.equal(ok.body.written, true)
        assert.equal(
          (await post(port, '/api/snapshot', { confirm: true, signature: 7 }, good)).status,
          400,
          'a signature that is not a string',
        )
      } finally {
        await close(server)
      }
    })
  })

  it('doctor fix: confirm applies only the change the preview showed, else 409 with the new preview', async () => {
    await withDesk(
      async (d) => {
        const { server, port, good } = await panel(d)
        try {
          const preview = await post<FixResponse>(port, '/api/doctor/fix', { confirm: false }, good)
          const shown = [preview.body.fixes[0]!.change]
          const stale = await post<{ code: string; data: FixResponse }>(
            port,
            '/api/doctor/fix',
            { confirm: true, expected: ['defaults write something else'] },
            good,
          )
          assert.equal(stale.status, 409)
          assert.equal(stale.body.code, 'changed')
          assert.deepEqual(stale.body.data.fixes, preview.body.fixes)
          assert.equal(d.defaults.value('mru-spaces'), true, 'nothing was changed')

          // The setting was fixed elsewhere in between: the preview's change is no longer the plan.
          d.defaults.values['mru-spaces'] = false
          const gone = await post<{ code: string; data: FixResponse }>(
            port,
            '/api/doctor/fix',
            { confirm: true, expected: shown },
            good,
          )
          assert.equal(gone.status, 409)
          assert.deepEqual(gone.body.data.fixes, [])
          assert.ok(!d.defaults.calls.some((c) => c.startsWith('killall')), 'the Dock was not restarted')

          d.defaults.values['mru-spaces'] = true
          const done = await post<FixResponse>(
            port,
            '/api/doctor/fix',
            { confirm: true, expected: shown },
            good,
          )
          assert.equal(done.status, 200)
          assert.equal(done.body.fixes[0]!.applied, true)
          assert.equal(d.defaults.value('mru-spaces'), false)
          // Nothing left to fix: confirming the empty plan applies nothing and says so.
          const nothing = await post<FixResponse>(
            port,
            '/api/doctor/fix',
            { confirm: true, expected: [] },
            good,
          )
          assert.equal(nothing.status, 200)
          assert.deepEqual(nothing.body.fixes, [])
        } finally {
          await close(server)
        }
      },
      { layout, settingOn: true },
    )
  })

  it('HEAD answers with headers only and does not read the desk', async () => {
    await withDesk(
      async (d) => {
        let reads = 0
        const real = d.desk.readState.bind(d.desk)
        d.desk.readState = async () => {
          reads++
          return real()
        }
        let iconCalls = 0
        d.deps.icons = async () => {
          iconCalls++
          return PNG
        }
        const { server, port } = await panel(d)
        try {
          const state = await request(port, 'HEAD', '/api/state')
          assert.equal(state.status, 200)
          assert.match(String(state.headers['content-type']), /application\/json/)
          assert.equal(state.text, '')
          const page = await request(port, 'HEAD', '/')
          assert.equal(page.status, 200)
          assert.match(String(page.headers['content-security-policy']), /frame-ancestors 'self'/)
          assert.equal(page.text, '')
          const icon = await request(port, 'HEAD', `/api/icon/${SLACK}.png`)
          assert.equal(icon.status, 200)
          assert.equal(icon.headers['content-type'], 'image/png')
          assert.equal((await request(port, 'HEAD', '/api/icon/..%2Fx.png')).status, 400)
          assert.equal(reads, 0, 'HEAD /api/state ran no Doctor or Plan')
          assert.equal(iconCalls, 0, 'HEAD on an icon extracted nothing')
        } finally {
          await close(server)
        }
      },
      { layout },
    )
  })

  it(`a write beyond ${MAX_QUEUED_WRITES} waiting ones gets 503 busy with the next step`, async () => {
    await withDesk(
      async (d) => {
        let release!: () => void
        const gate = new Promise<void>((r) => (release = r))
        const real = d.desk.readState.bind(d.desk)
        d.desk.readState = async () => {
          await gate
          return real()
        }
        const { server, port, good } = await panel(d)
        try {
          const pending = Array.from({ length: MAX_QUEUED_WRITES + 2 }, () =>
            post<{ error?: string; code?: string }>(port, '/api/snapshot', { confirm: false }, good),
          )
          const first = await Promise.race(pending.map((p) => p.then((r) => r)))
          release()
          const all = await Promise.all(pending)
          assert.equal(first.status, 503)
          assert.equal(first.body.code, 'busy')
          assert.match(first.body.error ?? '', /try again/)
          assert.deepEqual(all.map((r) => r.status).sort(), [...Array(MAX_QUEUED_WRITES + 1).fill(200), 503])
        } finally {
          await close(server)
        }
      },
      { layout },
    )
  })
})

describe('home paths', () => {
  it('shows HOME as ~ in whole paths and inside messages, and leaves other paths alone', () => {
    const home = '/h/a.b'
    assert.equal(tildify('/h/a.b', home), '~')
    assert.equal(tildify('/h/a.b/', '/h/a.b/'), '~/')
    assert.equal(tildify('/h/a.b/x/y.json', home), '~/x/y.json')
    assert.equal(tildify('no layout at /h/a.b/.config/l.json yet', home), 'no layout at ~/.config/l.json yet')
    assert.equal(tildify('HOME is /h/a.b.', home), 'HOME is ~.')
    assert.equal(tildify('`/h/a.b` and /h/a.b, twice', home), '`~` and ~, twice')
    for (const other of ['/h/a.bc/x', '/h/a.b.mine', '/x/h/a.b/y', '/h/a'])
      assert.equal(tildify(other, home), other)
    assert.equal(tildify('/x', '/'), '/x', 'a HOME of / hides nothing')
  })
})

describe('panel theme values', () => {
  const theme = (font: string) => () => resolveTheme({ light: { font } })
  it('accepts quotes of one kind inside quotes of the other, and brackets inside strings', () => {
    assert.doesNotThrow(theme(`"O'Brien Sans", serif`))
    assert.doesNotThrow(theme(`'Say "Hi"', sans-serif`))
    assert.doesNotThrow(theme(`"Odd (Font", serif`))
  })
  it('refuses unclosed quotes and unbalanced brackets outside strings', () => {
    assert.throws(theme(`"Inter, serif`), /light\.font has an unclosed quote/)
    assert.throws(theme(`'Inter", serif`), /unclosed quote/)
    assert.throws(theme(`"A" "B`), /unclosed quote/)
    assert.throws(theme('calc(1px'), /unbalanced parentheses/)
    assert.throws(theme('a) (b'), /unbalanced parentheses/)
    assert.throws(theme('url(x.png)'), /must not load a URL/)
  })
})

describe('panel theme tokens', () => {
  // sideby's PanelThemeTokens names (docs/guide/panel.md). A Portal passes one theme to both Panels, so deskset must
  // accept every one of them: a single missing name makes deskset refuse the whole theme and fall back to its own look.
  const SIDEBY_TOKENS = [
    ...['font', 'monoFont', 'fontSize', 'smallSize', 'controlSize', 'headingSize', 'largeSize', 'titleSize'],
    ...['titleWeight', 'headingWeight', 'strongWeight', 'buttonWeight', 'primaryWeight'],
    ...[
      'bg',
      'surface',
      'surfaceMuted',
      'border',
      'borderStrong',
      'text',
      'muted',
      'faint',
      'hover',
      'active',
    ],
    ...[
      'accent',
      'accentSoft',
      'focus',
      'primary',
      'primaryHover',
      'primaryActive',
      'onPrimary',
      'primaryBorder',
    ],
    ...['primaryHoverBorder', 'buttonText', 'buttonHoverBorder', 'buttonHoverText', 'checkColor'],
    ...['ok', 'okSoft', 'warn', 'warnSoft', 'fail', 'failSoft', 'okBar', 'warnBar', 'failBar', 'track'],
    ...['logoBg', 'logoColor', 'logoBorder', 'shadow', 'focusOutline', 'focusRing'],
    ...['radius', 'controlRadius', 'chipRadius', 'primaryRadius', 'controlHeight', 'controlHeightSmall'],
    ...['fieldHeight', 'contentWidth', 'gutter'],
  ]

  it("accepts every token of sideby's theme, in light and dark", () => {
    const tokens = Object.fromEntries(SIDEBY_TOKENS.map((name) => [name, '#c96442']))
    assert.doesNotThrow(() => resolveTheme({ light: tokens, dark: tokens }))
  })

  it('puts the solid status colors and the bar track on the shared roles the status dots and badges read', () => {
    const { light } = resolveTheme({
      light: { okBar: '#27A644', warnBar: '#F0BF00', failBar: '#EB5757', track: '#E8E8EC' },
    })
    assert.deepEqual(light, [
      '--success: #27A644',
      '--warning: #F0BF00',
      '--danger: #EB5757',
      '--track: #E8E8EC',
    ])
  })

  it('derives the focus halo and soft accent states from the host tokens', () => {
    const { light, dark } = resolveTheme({
      light: { focus: '#c96442', accentSoft: '#f5e8e3' },
      dark: { focus: '#d97757', accentSoft: '#2b1e19' },
    })
    for (const decls of [light, dark]) {
      assert.ok(decls.some((d) => d.startsWith('--ring-halo:') && d.includes('var(--ring)')))
      assert.ok(decls.some((d) => d.startsWith('--accent-hover:') && d.includes('var(--accent)')))
      assert.ok(decls.some((d) => d.startsWith('--accent-active:') && d.includes('var(--accent)')))
    }
  })

  it('still refuses a token it does not know, naming it', () => {
    assert.throws(() => resolveTheme({ light: { nope: '#fff' } as never }), /unknown token light\.nope/)
  })
})

describe('panel server', () => {
  it('serves on 127.0.0.1, shifts past a busy port and reuses a running deskset panel', async () => {
    await withDesk(
      async (d) => {
        const blocker = createServer((_q, res) => res.end('busy'))
        await new Promise<void>((r) => blocker.listen(0, '127.0.0.1', r))
        const busyPort = (blocker.address() as AddressInfo).port
        const logs: string[] = []
        const srv = await startPanelServer({
          runtime: createRuntime(d.deps),
          port: busyPort,
          log: (s) => logs.push(s),
        })
        try {
          assert.equal(srv.reused, false)
          assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
          assert.notEqual(srv.url, `http://127.0.0.1:${busyPort}/`)
          assert.ok(logs.some((l) => l.includes('is busy')))
          const html = await (await fetch(srv.url)).text()
          assert.match(html, /<title>Deskset<\/title>/)
          assert.match(html, /<h1>Deskset<\/h1>/)
          const s = (await (await fetch(`${srv.url}api/state`)).json()) as PanelState
          assert.equal(s.layout, 'ok')
          const port = Number(new URL(srv.url).port)
          const again = await startPanelServer({ runtime: createRuntime(d.deps), port })
          assert.equal(again.reused, true)
          assert.equal(again.url, srv.url)
        } finally {
          await srv.close()
          await close(blocker)
        }
      },
      { layout },
    )
  })
})

describe('page', () => {
  it('escapes injected data and references no external resources', () => {
    assert.equal(jsonForScript({ a: '</script><!-- ' }).includes('</script>'), false)
    const html = renderPage({ basePath: '/x', token: 'tok"</script>', nonce: 'n', version: '0.1.0' })
    assert.equal(html.match(/<\/script>/g)?.length, html.match(/<script/g)?.length)
    assert.doesNotMatch(html, /(src|href)="https?:\/\//)
    // A refresh asked for while one runs is queued, not dropped.
    assert.match(html, /if \(next\) return load\(mergeLoads\(next, /)
  })

  it('puts host theme tokens into the nonce style, light before dark, and fixes the scheme on request', () => {
    const style = pageStyles(
      resolveTheme({
        header: 'bar',
        light: { primary: '#e1f0fb', radius: '10px' },
        dark: { primary: '#123456' },
      }),
    )
    assert.match(style, /:root \{ --primary: #e1f0fb; --radius: 10px; \}/)
    const dark = style.slice(style.indexOf('@media (prefers-color-scheme: dark)'))
    assert.ok(
      dark.indexOf('--primary: #007D79') >= 0 &&
        dark.indexOf('--primary: #007D79') < dark.indexOf('--primary: #123456'),
    )
    const html = renderPage({
      basePath: '',
      token: 't',
      theme: resolveTheme({ colorScheme: 'light', header: 'bar' }),
    })
    assert.match(html, /<meta name="color-scheme" content="light">/)
    assert.match(html, /<body class="header-bar">/)
    assert.doesNotMatch(pageStyles(resolveTheme({ colorScheme: 'light' })), /prefers-color-scheme: dark/)
  })
})

/** A stand-in for any DOM object the page touches: every property and call gives another stand-in. */
function anyNode(): unknown {
  const fn = () => {}
  return new Proxy(fn, {
    get: (_t, k) => {
      if (k === Symbol.iterator) return function* () {}
      if (k === Symbol.toPrimitive) return () => ''
      if (k === 'then') return undefined
      return anyNode()
    },
    set: () => true,
    apply: () => anyNode(),
    construct: () => anyNode() as object,
  })
}

/**
 * Runs the rendered page's script against a minimal fake DOM, with `saved` in localStorage and `browser` as
 * navigator.language. Returns the language switch (and which side is marked), `<html lang>` and the stored preferences.
 */
function runPage(html: string, opts: { saved?: Record<string, string>; browser: string }) {
  const json = (id: string) =>
    new RegExp(`<script type="application/json" id="${id}">(.*?)</script>`).exec(html)![1]!
  const script = /<script nonce="n">([\s\S]*?)<\/script>/.exec(html)![1]!
  const store = new Map<string, string>()
  if (opts.saved) store.set('deskset.panel.v1', JSON.stringify(opts.saved))
  const listeners: Record<string, () => void> = {}
  const langSwitch = { hidden: false, title: '', setAttribute: () => {} }
  const option = (code: string) => {
    const el = {
      current: false,
      setAttribute: (k: string) => {
        if (k === 'aria-current') el.current = true
      },
      removeAttribute: (k: string) => {
        if (k === 'aria-current') el.current = false
      },
      addEventListener: (type: string, fn: () => void) => {
        if (type === 'click') listeners[code] = fn
      },
    }
    return el
  }
  const en = option('en')
  const zh = option('zh')
  const root = { lang: '', setAttribute: () => {}, removeAttribute: () => {} }
  const els: Record<string, unknown> = {
    'deskset-boot': { textContent: json('deskset-boot') },
    'deskset-i18n': { textContent: json('deskset-i18n') },
    lang: langSwitch,
    'lang-en': en,
    'lang-zh': zh,
  }
  const document = new Proxy(
    {
      getElementById: (id: string) => els[id] ?? anyNode(),
      querySelectorAll: () => [],
      addEventListener: () => {},
      documentElement: root,
      hidden: false,
    },
    { get: (t, k) => (k in t ? t[k as keyof typeof t] : anyNode()) },
  )
  runInNewContext(script, {
    document,
    window: anyNode(),
    Node: class {},
    navigator: { language: opts.browser },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
    fetch: () => new Promise(() => {}),
    setInterval: () => 0,
    setTimeout: () => 0,
    clearTimeout: () => {},
  })
  /** Which side of the switch is marked as the language in use. */
  const marked = () => (en.current ? 'en' : zh.current ? 'zh' : '')
  return { langSwitch, marked, root, store, click: (code: 'en' | 'zh') => listeners[code]?.() }
}

describe('panel language', () => {
  it('refuses an unknown lang when the handler is created, naming the allowed values', () => {
    const make = (lang: unknown) => () =>
      createPanelHandler({
        runtime: () => {
          throw new Error('not used')
        },
        allowedHosts: ['127.0.0.1:1'],
        lang: lang as PanelHandlerOptions['lang'],
      })
    for (const bad of ['fr', 'ZH', '', null, 1])
      assert.throws(
        make(bad),
        (e: unknown) => e instanceof TypeError && /"auto", "en" or "zh"/.test(e.message),
      )
    for (const ok of [undefined, 'auto', 'en', 'zh']) assert.doesNotThrow(make(ok))
  })

  it('passes lang into the page boot data, auto when absent', async () => {
    await withDesk(async (d) => {
      for (const [lang, want, htmlLang] of [
        [undefined, 'auto', 'en'],
        ['auto', 'auto', 'en'],
        ['en', 'en', 'en'],
        ['zh', 'zh', 'zh-CN'],
      ] as const) {
        const { server, port } = await panel(d, lang ? { lang } : {})
        try {
          const html = await (await fetch(`http://127.0.0.1:${port}/`)).text()
          const boot = JSON.parse(
            /<script type="application\/json" id="deskset-boot">(.*?)<\/script>/.exec(html)![1]!,
          )
          assert.equal(boot.lang, want)
          assert.match(html, new RegExp(`<html lang="${htmlLang}">`))
        } finally {
          server.close()
        }
      }
    })
  })

  it('a host language wins over the saved choice and the browser, hides the switch and keeps the saved choice', () => {
    const html = renderPage({ basePath: '', token: 't', nonce: 'n', lang: 'en' })
    const page = runPage(html, { saved: { theme: 'dark', lang: 'zh' }, browser: 'zh-CN' })
    assert.equal(page.root.lang, 'en')
    assert.equal(page.langSwitch.hidden, true)
    page.click('zh')
    assert.equal(page.root.lang, 'en', 'a stray click changes nothing')
    assert.deepEqual(JSON.parse(page.store.get('deskset.panel.v1')!), { theme: 'dark', lang: 'zh' })

    const zh = runPage(renderPage({ basePath: '', token: 't', nonce: 'n', lang: 'zh' }), { browser: 'en-US' })
    assert.equal(zh.root.lang, 'zh-CN')
    assert.equal(zh.langSwitch.hidden, true)
    assert.equal(zh.marked(), 'zh')
    assert.equal(zh.store.size, 0, 'nothing saved for the viewer')
  })

  it('with auto the page keeps the saved choice, then the browser language, and shows the switch', () => {
    for (const lang of ['auto', undefined] as const) {
      const html = renderPage({ basePath: '', token: 't', nonce: 'n', ...(lang ? { lang } : {}) })
      const saved = runPage(html, { saved: { lang: 'zh' }, browser: 'en-US' })
      assert.equal(saved.root.lang, 'zh-CN')
      assert.equal(saved.langSwitch.hidden, false)
      assert.equal(saved.marked(), 'zh', 'the switch marks the language in use')
      assert.equal(runPage(html, { browser: 'zh-TW' }).root.lang, 'zh-CN')
      const en = runPage(html, { browser: 'fr' })
      assert.equal(en.root.lang, 'en')
      assert.equal(en.marked(), 'en')
      en.click('en')
      assert.equal(en.store.size, 0, 'clicking the language in use changes nothing')
      en.click('zh')
      assert.equal(en.root.lang, 'zh-CN', 'the switch works')
      assert.equal(en.marked(), 'zh')
      assert.equal(JSON.parse(en.store.get('deskset.panel.v1')!).lang, 'zh', 'and saves the choice')
    }
  })

  it('reads the desk only once per GET /api/state request (shared between Plan and Doctor)', async () => {
    await withDesk(
      async (d) => {
        const { server, port } = await panel(d)
        try {
          const r = await fetch(`http://127.0.0.1:${port}/api/state`)
          assert.equal(r.status, 200)
          const body = (await r.json()) as PanelState
          assert.equal(body.layout, 'ok')
          assert.ok(body.plan)
          assert.ok(body.doctor)
          assert.equal(d.desk.reads, 1)
        } finally {
          server.close()
        }
      },
      { layout },
    )
  })
})

interface MockRect {
  left: number
  top: number
  width: number
  height: number
}

interface MockAnim {
  keyframes: unknown
  options: Record<string, unknown>
  paused: number
  played: number
  cancelled: number
  onfinish: (() => void) | null
  oncancel: (() => void) | null
  pause: () => void
  play: () => void
  cancel: () => void
}

function camelToDataAttr(prop: string): string {
  return `data-${prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`
}

/** Lightweight DOM element with synced `dataset`, event bubbling, `isConnected` and controllable WAAPI mocks. */
class FakeNode {
  tag: string
  className = ''
  textContent = ''
  hidden = false
  title = ''
  disabled = false
  style: Record<string, string> = {}
  clientLeft = 0
  clientTop = 0
  scrollLeft = 0
  scrollTop = 0
  parent: FakeNode | null = null
  children: FakeNode[] = []
  attrs = new Map<string, string>()
  listeners = new Map<string, Set<(ev: { target: FakeNode; currentTarget?: FakeNode }) => void>>()
  rect: MockRect = { left: 0, top: 0, width: 0, height: 0 }
  animate?: (keyframes: unknown, options: Record<string, unknown>) => MockAnim
  dataset: Record<string, string | undefined>
  #root: boolean

  constructor(
    tag: string,
    opts: { root?: boolean; onAnimate?: (el: FakeNode, a: MockAnim) => void; noAnimate?: boolean } = {},
  ) {
    this.tag = tag
    this.#root = Boolean(opts.root)
    if (!opts.noAnimate) {
      this.animate = (keyframes, options) => {
        const anim: MockAnim = {
          keyframes: JSON.parse(JSON.stringify(keyframes)),
          options: JSON.parse(JSON.stringify(options)) as Record<string, unknown>,
          paused: 0,
          played: 0,
          cancelled: 0,
          onfinish: null,
          oncancel: null,
          pause() {
            this.paused++
          },
          play() {
            this.played++
          },
          cancel() {
            this.cancelled++
            this.oncancel?.()
          },
        }
        opts.onAnimate?.(this, anim)
        return anim
      }
    }
    this.dataset = new Proxy(
      {},
      {
        get: (_t, prop) => (typeof prop === 'string' ? this.attrs.get(camelToDataAttr(prop)) : undefined),
        set: (_t, prop, val) => {
          if (typeof prop === 'string') this.attrs.set(camelToDataAttr(prop), String(val))
          return true
        },
        deleteProperty: (_t, prop) => {
          if (typeof prop === 'string') this.attrs.delete(camelToDataAttr(prop))
          return true
        },
        has: (_t, prop) => (typeof prop === 'string' ? this.attrs.has(camelToDataAttr(prop)) : false),
      },
    )
  }

  get isConnected(): boolean {
    let cur: FakeNode | null = this
    while (cur) {
      if (cur.#root) return true
      cur = cur.parent
    }
    return false
  }

  setAttribute(k: string, v: string) {
    if (k === 'class') this.className = v
    this.attrs.set(k, v)
  }

  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null
  }

  hasAttribute(k: string): boolean {
    return this.attrs.has(k)
  }

  removeAttribute(k: string) {
    this.attrs.delete(k)
  }

  append(...nodes: unknown[]) {
    for (const n of nodes) {
      if (n instanceof FakeNode) {
        if (n.parent) n.remove()
        n.parent = this
        this.children.push(n)
      }
    }
  }

  replaceChildren(...nodes: unknown[]) {
    for (const c of this.children) c.parent = null
    this.children = []
    this.append(...nodes)
  }

  remove() {
    if (!this.parent) return
    const i = this.parent.children.indexOf(this)
    if (i >= 0) this.parent.children.splice(i, 1)
    this.parent = null
  }

  addEventListener(type: string, fn: (ev: { target: FakeNode; currentTarget?: FakeNode }) => void) {
    let set = this.listeners.get(type)
    if (!set) {
      set = new Set()
      this.listeners.set(type, set)
    }
    set.add(fn)
  }

  removeEventListener(type: string, fn: (ev: { target: FakeNode; currentTarget?: FakeNode }) => void) {
    this.listeners.get(type)?.delete(fn)
  }

  dispatch(type: string, opts: { bubbles?: boolean; target?: FakeNode } = {}) {
    const target = opts.target ?? this
    let cur: FakeNode | null = this
    while (cur) {
      const fns = cur.listeners.get(type)
      if (fns) for (const fn of [...fns]) fn({ target, currentTarget: cur })
      cur = opts.bubbles ? cur.parent : null
    }
  }

  getBoundingClientRect(): MockRect {
    return this.rect
  }

  hasClass(cls: string): boolean {
    return this.className.split(/\s+/).includes(cls)
  }

  querySelector(sel: string): FakeNode | null {
    for (const child of this.children) {
      if (child.matchesSimple(sel)) return child
      const nested = child.querySelector(sel)
      if (nested) return nested
    }
    return null
  }

  matchesSimple(sel: string): boolean {
    if (sel === '.ui-lang-item[aria-current="true"]') {
      return this.hasClass('ui-lang-item') && this.getAttribute('aria-current') === 'true'
    }
    if (sel.startsWith('.')) return this.hasClass(sel.slice(1))
    return false
  }
}

function runInteractivePage(html: string, opts: { reducedMotion?: boolean; noAnimate?: boolean } = {}) {
  const json = (id: string) =>
    new RegExp(`<script type="application/json" id="${id}">(.*?)</script>`).exec(html)![1]!
  const script = /<script nonce="n">([\s\S]*?)<\/script>/.exec(html)![1]!
  const anims: { el: FakeNode; anim: MockAnim }[] = []
  const mk = (tag: string, extra: { root?: boolean } = {}) =>
    new FakeNode(tag, {
      ...extra,
      noAnimate: opts.noAnimate,
      onAnimate: (el, anim) => anims.push({ el, anim }),
    })

  const body = mk('body', { root: true })
  const langBox = mk('span')
  langBox.className = 'ui-lang'
  langBox.clientLeft = 1
  langBox.clientTop = 1
  langBox.rect = { left: 100, top: 10, width: 78, height: 28 }
  const langEn = mk('button')
  langEn.className = 'ui-lang-item'
  langEn.rect = { left: 101, top: 11, width: 34, height: 26 }
  const langZh = mk('button')
  langZh.className = 'ui-lang-item'
  langZh.rect = { left: 135, top: 11, width: 42, height: 26 }
  langBox.append(langEn, langZh)
  const themeBtn = mk('button')
  const refreshBtn = mk('button')
  const toastsBox = Object.assign(mk('div'), {
    popoverOpen: false,
    showPopoverCalls: 0,
    hidePopoverCalls: 0,
    matches(sel: string) {
      return sel === ':popover-open' ? this.popoverOpen : false
    },
    showPopover() {
      this.showPopoverCalls++
      this.popoverOpen = true
    },
    hidePopover() {
      this.hidePopoverCalls++
      this.popoverOpen = false
    },
  })
  body.append(langBox, themeBtn, refreshBtn, toastsBox)

  const els: Record<string, unknown> = {
    'deskset-boot': { textContent: json('deskset-boot') },
    'deskset-i18n': { textContent: json('deskset-i18n') },
    lang: langBox,
    'lang-en': langEn,
    'lang-zh': langZh,
    theme: themeBtn,
    refresh: refreshBtn,
    toasts: toastsBox,
    ver: mk('span'),
    updated: mk('span'),
    banners: mk('div'),
    actions: mk('div'),
    meta: mk('div'),
    'checks-status': mk('span'),
    findings: mk('div'),
    desk: mk('div'),
  }

  let now = 10_000
  let nextTimerId = 1
  const timers = new Map<number, { at: number; fn: () => void }>()
  const setTimeoutFake = (fn: () => void, ms = 0) => {
    const id = nextTimerId++
    timers.set(id, { at: now + Math.max(0, ms), fn })
    return id
  }
  const clearTimeoutFake = (id: number) => {
    timers.delete(id)
  }
  const advance = (ms: number) => {
    const target = now + ms
    while (true) {
      let earliestId: number | null = null
      let earliestAt = Infinity
      for (const [id, entry] of timers) {
        if (entry.at <= target && entry.at < earliestAt) {
          earliestAt = entry.at
          earliestId = id
        }
      }
      if (earliestId === null) break
      const entry = timers.get(earliestId)!
      timers.delete(earliestId)
      now = entry.at
      entry.fn()
    }
    now = target
  }

  class FakeDate extends Date {
    static override now() {
      return now
    }
  }

  const root = { lang: '', setAttribute: () => {}, removeAttribute: () => {} }
  const doc = {
    body,
    documentElement: root,
    hidden: false,
    activeElement: body,
    getElementById: (id: string) => els[id] ?? mk('div'),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag: string) => mk(tag),
    createElementNS: (_ns: string, tag: string) => mk(tag),
    createTextNode: (text: string) => {
      const n = mk('#text')
      n.textContent = text
      return n
    },
    addEventListener: () => {},
  }
  const win = {
    parent: null as unknown,
    matchMedia: () => ({ matches: Boolean(opts.reducedMotion) }),
    addEventListener: () => {},
  }
  win.parent = win

  const store = new Map<string, string>()
  runInNewContext(script, {
    document: doc,
    window: win,
    Node: FakeNode,
    Date: FakeDate,
    navigator: { language: 'en-US' },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
    fetch: () => new Promise(() => {}),
    setInterval: () => 0,
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
  })

  return { langBox, langEn, langZh, themeBtn, toastsBox, anims, advance }
}

describe('panel micro-interactions', () => {
  it('ships the shared UI CSS for toast timer, toast overflow clip and lang glide', () => {
    const html = renderPage({ basePath: '', token: 't', nonce: 'n' })
    assert.match(html, /\.ui-toast-timer\s*\{/)
    assert.match(html, /\.ui-lang-glide\s*\{/)
    assert.match(html, /\.ui-lang-item\[data-gliding\]\[aria-current="true"\]/)
    assert.match(html, /\.ui-toast\s*\{[^}]*overflow:\s*hidden;/)
  })

  it('toast shows .ui-toast-timer, pauses remaining countdown on hover, and exits via data-closing + animationend/170ms fallback', () => {
    const html = renderPage({ basePath: '', token: 't', nonce: 'n' })
    const p = runInteractivePage(html)

    // Clicking theme toggles system -> light and triggers a toast.
    p.themeBtn.dispatch('click')
    assert.equal(p.toastsBox.children.length, 1)
    assert.equal(p.toastsBox.popoverOpen, true)
    const toastEl = p.toastsBox.children[0]!
    assert.equal(toastEl.hasAttribute('data-toast'), true)
    const bar = toastEl.querySelector('.ui-toast-timer')
    assert.ok(bar, 'countdown bar is appended inside the toast')
    assert.equal(bar.getAttribute('aria-hidden'), 'true')
    const barAnim = p.anims.find((a) => a.el === bar)
    assert.ok(barAnim, 'countdown bar starts WAAPI scaleX animation')
    assert.deepEqual(barAnim.anim.keyframes, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }])
    const duration = Number(barAnim.anim.options.duration)
    assert.ok(duration >= 2500 && duration <= 9000)
    assert.equal(barAnim.anim.options.easing, 'linear')
    assert.equal(barAnim.anim.options.fill, 'forwards')

    // Hover after 1000ms pauses both timeout and WAAPI countdown.
    p.advance(1000)
    toastEl.dispatch('mouseenter')
    assert.equal(barAnim.anim.paused, 1)
    p.advance(10_000)
    assert.equal(toastEl.hasAttribute('data-closing'), false)
    assert.equal(toastEl.isConnected, true)

    // Leaving resumes with the exact remaining duration.
    toastEl.dispatch('mouseleave')
    assert.equal(barAnim.anim.played, 1)
    const remaining = duration - 1000
    p.advance(remaining - 1)
    assert.equal(toastEl.hasAttribute('data-closing'), false)
    p.advance(1)
    assert.equal(toastEl.hasAttribute('data-toast'), false)
    assert.equal(toastEl.hasAttribute('data-closing'), true)
    assert.equal(toastEl.isConnected, true, 'stays mounted while exit animation plays')
    assert.equal(barAnim.anim.paused, 2)

    // Child animationend must not remove the toast early.
    const title = toastEl.querySelector('.ui-toast-title')!
    title.dispatch('animationend', { bubbles: true })
    assert.equal(toastEl.isConnected, true)

    // Toast's own animationend removes it and hides the empty popover viewport.
    toastEl.dispatch('animationend', { bubbles: true })
    assert.equal(toastEl.isConnected, false)
    assert.equal(p.toastsBox.children.length, 0)
    assert.equal(p.toastsBox.popoverOpen, false)
    assert.equal(p.toastsBox.hidePopoverCalls, 1)

    // Second toast dismissed via close button falls back to 170ms removal if animationend never fires.
    p.themeBtn.dispatch('click')
    const toast2 = p.toastsBox.children[0]!
    const closeBtn = toast2.querySelector('.ui-toast-close')!
    closeBtn.dispatch('click')
    closeBtn.dispatch('click') // duplicate dismiss is ignored
    assert.equal(toast2.hasAttribute('data-toast'), false)
    assert.equal(toast2.hasAttribute('data-closing'), true)
    p.advance(169)
    assert.equal(toast2.isConnected, true)
    p.advance(1)
    assert.equal(toast2.isConnected, false)
    assert.equal(p.toastsBox.popoverOpen, false)
    assert.equal(p.toastsBox.hidePopoverCalls, 2)
  })

  it('toast removes synchronously and skips .ui-toast-timer under reduced motion or without WAAPI', () => {
    const html = renderPage({ basePath: '', token: 't', nonce: 'n' })
    for (const opts of [{ reducedMotion: true }, { noAnimate: true }]) {
      const p = runInteractivePage(html, opts)
      p.themeBtn.dispatch('click')
      const toastEl = p.toastsBox.children[0]!
      assert.equal(toastEl.querySelector('.ui-toast-timer'), null)
      const closeBtn = toastEl.querySelector('.ui-toast-close')!
      closeBtn.dispatch('click')
      assert.equal(toastEl.isConnected, false)
      assert.equal(p.toastsBox.children.length, 0)
      assert.equal(p.toastsBox.popoverOpen, false)
    }
  })

  it('glides .ui-lang-glide across #lang, marks data-ui-glide, interrupts rapid switches, and respects reduced motion', () => {
    const html = renderPage({ basePath: '', token: 't', nonce: 'n' })
    const p = runInteractivePage(html)

    assert.equal(p.langBox.dataset.uiGlide, 'lang')
    assert.equal(p.langBox.querySelector('.ui-lang-glide'), null, 'no glide on initial boot')
    assert.equal(p.anims.length, 0)

    // Theme click does not switch language or start a glide.
    p.themeBtn.dispatch('click')
    assert.equal(p.langBox.querySelector('.ui-lang-glide'), null)

    // Switch EN -> ZH starts a 200ms WAAPI glide and hides target static fill via data-gliding.
    p.langZh.dispatch('click')
    assert.equal(p.langEn.getAttribute('aria-current'), null)
    assert.equal(p.langZh.getAttribute('aria-current'), 'true')
    assert.equal(p.langZh.hasAttribute('data-gliding'), true)
    const ghost1 = p.langBox.querySelector('.ui-lang-glide')
    assert.ok(ghost1)
    assert.equal(ghost1.getAttribute('aria-hidden'), 'true')
    assert.equal(ghost1.style.width, '42px')
    assert.equal(ghost1.style.height, '26px')
    const glide1 = p.anims.find((a) => a.el === ghost1)!
    assert.ok(glide1)
    assert.equal(glide1.anim.options.duration, 200)
    assert.equal(glide1.anim.options.easing, 'cubic-bezier(0.22, 1, 0.36, 1)')
    assert.deepEqual(glide1.anim.keyframes, [
      { transform: `translate(0px,0px) scale(${34 / 42},1)` },
      { transform: 'translate(34px,0px) scale(1,1)' },
    ])

    // Rapid switch back ZH -> EN mid-flight interrupts the first glide from ghost1's live rect.
    ghost1.rect = { left: 118, top: 11, width: 38, height: 26 }
    p.langEn.dispatch('click')
    assert.equal(glide1.anim.cancelled, 1)
    assert.equal(ghost1.isConnected, false)
    assert.equal(p.langZh.hasAttribute('data-gliding'), false)
    assert.equal(p.langEn.getAttribute('aria-current'), 'true')
    assert.equal(p.langEn.hasAttribute('data-gliding'), true)
    const ghost2 = p.langBox.querySelector('.ui-lang-glide')
    assert.ok(ghost2 && ghost2 !== ghost1)
    const glide2 = p.anims.find((a) => a.el === ghost2)!
    assert.deepEqual(glide2.anim.keyframes, [
      { transform: `translate(17px,0px) scale(${38 / 34},1)` },
      { transform: 'translate(0px,0px) scale(1,1)' },
    ])

    // Completing the second glide removes both ghost and data-gliding.
    glide2.anim.onfinish?.()
    assert.equal(ghost2.isConnected, false)
    assert.equal(p.langEn.hasAttribute('data-gliding'), false)

    // Reduced motion skips the glide cleanly.
    const reduced = runInteractivePage(html, { reducedMotion: true })
    assert.equal(reduced.langBox.dataset.uiGlide, 'lang')
    reduced.langZh.dispatch('click')
    assert.equal(reduced.langZh.getAttribute('aria-current'), 'true')
    assert.equal(reduced.langZh.hasAttribute('data-gliding'), false)
    assert.equal(reduced.langBox.querySelector('.ui-lang-glide'), null)
  })
})

describe('local plugin policy', () => {
  it('rechecks private preferences across requests and gates all embedded actions', async () => {
    await withDesk(
      async (d) => {
        const cfg = join(d.home, '.config', 'deskset', 'config.json')
        const set = async (plugins: Record<string, boolean>) =>
          writeFile(cfg, JSON.stringify({ schemaVersion: 1, plugins, panelPort: 49123 }), { mode: 0o600 })
        const { port, server, good, state } = await panel(d, { ask: { bridge: 'postMessage' } })
        try {
          const first = await state()
          assert.equal(first.capabilities?.portalAi, true)
          await set({ automation: false, 'portal-ai': false, 'app-icons': false })
          const report = await state()
          assert.deepEqual(report.capabilities, {
            apply: false,
            syncDesktops: false,
            appIcons: false,
            portalAi: false,
          })
          assert.ok(report.plan)
          assert.equal(report.fixable, false)
          assert.ok(!JSON.stringify(report).includes('49123'))
          const applied = await request(port, 'POST', '/api/apply', good, '{}')
          assert.equal(JSON.parse(applied.text).code, 'plugin-disabled')
          assert.equal((await request(port, 'GET', `/api/icon/${SLACK}.png`)).status, 404)
          assert.equal((await request(port, 'POST', '/api/snapshot', good, '{}')).status, 200)
          const reads = d.desk.reads
          await set({ panel: false })
          for (const route of [
            '/api/state',
            `/api/icon/${SLACK}.png`,
            '/api/apply',
            '/api/snapshot',
            '/api/doctor/fix',
          ]) {
            const get = route === '/api/state' || route.includes('icon')
            const r = await request(port, get ? 'GET' : 'POST', route, good, get ? undefined : '{}')
            assert.equal(r.status, 403, route)
            assert.equal(JSON.parse(r.text).code, 'plugin-disabled')
          }
          assert.equal(d.desk.reads, reads)
          assert.deepEqual(d.desk.calls, [])
          await set({})
          assert.ok((await state()).capabilities?.apply)
        } finally {
          await close(server)
        }
      },
      { layout, settingOn: true },
    )
  })

  it('starts on an OS-selected loopback port and checks the actual bound Host', async () => {
    await withDesk(async (d) => {
      const server = await startPanelServer({ runtime: createRuntime(d.deps) })
      try {
        const url = new URL(server.url)
        assert.equal(url.hostname, '127.0.0.1')
        const port = Number(url.port)
        assert.ok(port > 0)
        assert.equal((await request(port, 'GET', '/api/health')).status, 200)
        assert.equal(
          (await request(port, 'GET', '/api/health', { host: `example.test:${port}` })).status,
          403,
        )
      } finally {
        await server.close()
      }
    })
  })
})

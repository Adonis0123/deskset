// The page's pure helpers: the same functions page-script.ts inlines into the browser.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  arrangementMap,
  autoRefresh,
  deskLabels,
  desktopCount,
  diffKind,
  displayRows,
  type LogicPlacement,
  mainView,
  pickLang,
  placementDetail,
  placementName,
  shouldReload,
  snapshotMode,
  sortFindings,
  statusChip,
  summaryParts,
  type TileRect,
  tally,
  tileRects,
  windowLocations,
} from './page-logic.ts'
import { LOGIC_FUNCTIONS, PAGE_SCRIPT } from './page-script.ts'

describe('page logic', () => {
  it('names a Placement by its name, else the end of its bundle id, with a URL host or file as detail', () => {
    assert.equal(placementName({ app: 'com.tinyspeck.slackmacgap', name: 'Slack' }), 'Slack')
    assert.equal(placementName({ app: 'notion.id' }), 'id')
    assert.equal(placementDetail({ url: 'https://mail.google.com/' }), 'mail.google.com')
    assert.equal(placementDetail({ url: 'https://github.com/org/repo' }), 'github.com/org/repo')
    assert.equal(placementDetail({ url: 'not a url' }), 'not a url')
    assert.equal(placementDetail({ path: '/h/code/deskset/' }), 'deskset')
    assert.equal(placementDetail({}), '')
  })

  it('gives every Plan and Apply status a chip with a level and a next step', () => {
    const chip = (status: string, extra = {}) => statusChip({ placement: { app: 'a.b' }, status, ...extra })
    assert.deepEqual(
      [
        'ok',
        'open',
        'display-missing',
        'desktop-missing',
        'needs-new-window',
        'opened',
        'moved',
        'timeout',
        'failed',
      ].map((s) => [chip(s).key, chip(s).level]),
      [
        ['st.ok', 'ok'],
        ['st.open', 'accent'],
        ['st.displayMissing', 'muted'],
        ['st.desktopMissing', 'warn'],
        ['st.needsNewWindow', 'warn'],
        ['st.opened', 'ok'],
        ['st.moved', 'ok'],
        ['st.timeout', 'fail'],
        ['st.failed', 'fail'],
      ],
    )
    const misplaced = chip('misplaced', { foundOn: { display: 'B', displayName: 'Studio', desktop: 3 } })
    assert.deepEqual(
      [misplaced.key, misplaced.vars, misplaced.level],
      ['st.misplaced', { desktop: 3, display: 'Studio' }, 'warn'],
    )
    assert.equal(chip('misplaced').key, 'st.misplacedSomewhere')
    const here = {
      placement: { app: 'a.b' },
      status: 'misplaced',
      foundOn: { display: 'B', displayName: 'Studio', desktop: 3 },
    }
    assert.deepEqual(statusChip(here, 'B').key, 'st.misplacedHere')
    assert.deepEqual(statusChip(here, 'B').vars, { desktop: 3 })
    assert.equal(statusChip(here, 'A').key, 'st.misplaced', 'another Display still names it')
    const waiting = { ...here, status: 'desktop-missing' }
    assert.deepEqual(statusChip(waiting, 'B'), {
      key: 'st.misplacedHere',
      vars: { desktop: 3 },
      level: 'warn',
      tip: 'stTip.desktopMissing',
    })
    assert.equal(statusChip(waiting, 'A').key, 'st.misplaced')
    assert.equal(chip('needs-new-window').tip, 'stTip.needsNewWindow')
    assert.equal(chip('misplaced').tip, 'stTip.misplaced')
    assert.equal(chip('misplaced', { movable: true }).tip, 'stTip.misplacedMovable')
    assert.deepEqual(chip('weird').vars, { status: 'weird' })
  })

  it('counts Desktops as "N of M" only when they differ', () => {
    const d = (connected: boolean, found: number, need: number) =>
      desktopCount({ connected, desktopsFound: found, desktops: Array(need).fill({}) })
    assert.deepEqual(d(true, 2, 4), { key: 'desk.countMissing', vars: { found: 2, need: 4 } })
    assert.deepEqual(d(true, 5, 3), { key: 'desk.countExtra', vars: { found: 5, need: 3 } })
    assert.deepEqual(d(true, 3, 3), { key: 'desk.count.other', vars: { n: 3 } })
    assert.deepEqual(d(true, 1, 1), { key: 'desk.count.one', vars: { n: 1 } })
    assert.deepEqual(d(false, 0, 2), { key: 'desk.countOffline.other', vars: { n: 2 } })
  })

  it('tallies statuses and puts problems first in the summary', () => {
    const displays = [
      {
        desktops: [
          { placements: [{ status: 'ok' }, { status: 'open' }] },
          { placements: [{ status: 'timeout' }] },
        ],
      },
      { desktops: [{ placements: [{ status: 'display-missing' }] }] },
    ]
    const counts = tally(displays)
    assert.deepEqual(counts, { ok: 1, open: 1, timeout: 1, 'display-missing': 1 })
    assert.deepEqual(
      summaryParts(counts).map((p) => p.key),
      ['sum.timeout', 'sum.open', 'sum.displayMissing', 'sum.ok'],
    )
    assert.deepEqual(summaryParts({ ok: 3 }), [{ key: 'sum.allOk', vars: { n: 3 } }])
    assert.deepEqual(
      summaryParts({ ok: 1, opened: 2 }).map((p) => p.key),
      ['sum.opened', 'sum.ok'],
    )
    assert.deepEqual(
      summaryParts({ ok: 1, moved: 1 }).map((p) => p.key),
      ['sum.moved', 'sum.ok'],
    )
    assert.deepEqual(summaryParts({}), [])
    assert.deepEqual(summaryParts({ 'desktop-missing': 3 }, 1), [
      { key: 'sum.missingDesktops.one', vars: { n: 1 } },
      { key: 'sum.desktopMissing', vars: { n: 3 } },
    ])
    assert.deepEqual(
      summaryParts({ ok: 3 }, 2).map((p) => p.key),
      ['sum.missingDesktops.other', 'sum.ok'],
    )
    assert.deepEqual(
      summaryParts({}, 1).map((p) => p.key),
      ['sum.missingDesktops.one'],
    )
    assert.deepEqual(summaryParts({ ok: 1, misplaced: 1, 'needs-new-window': 2, 'desktop-missing': 1 }), [
      { key: 'sum.misplaced', vars: { n: 1 } },
      { key: 'sum.needsNewWindow', vars: { n: 2 } },
      { key: 'sum.desktopMissing', vars: { n: 1 } },
      { key: 'sum.ok', vars: { n: 1 } },
    ])
  })

  it('sorts Findings fail, warn, ok and keeps their order inside a level', () => {
    const f = (id: string, level: string) => ({ id, level, message: id })
    assert.deepEqual(
      sortFindings([f('a', 'ok'), f('b', 'warn'), f('c', 'fail'), f('d', 'warn'), f('e', 'fail')]).map(
        (x) => x.id,
      ),
      ['c', 'e', 'b', 'd', 'a'],
    )
  })

  it('picks the main view: loading, error, empty, invalid, unreadable, desk error, plan', () => {
    assert.equal(mainView(null, null, true), 'loading')
    assert.equal(mainView(null, new Error('x'), false), 'error')
    assert.equal(mainView({ layout: 'missing' }, null, false), 'empty')
    assert.equal(mainView({ layout: 'invalid' }, null, false), 'invalid')
    assert.equal(mainView({ layout: 'unreadable' }, null, false), 'unreadable')
    assert.equal(mainView({ layout: 'ok' }, null, false), 'desk-error')
    assert.equal(mainView({ layout: 'ok', plan: { displays: [] } }, new Error('stale'), false), 'plan')
  })

  it('tells the Snapshot dialog what to offer and colors diff lines', () => {
    assert.equal(snapshotMode({ previous: 'missing', changes: [] }), 'new')
    assert.equal(snapshotMode({ previous: 'ok', changes: [] }), 'same')
    assert.equal(snapshotMode({ previous: 'ok', changes: ['+ x'] }), 'replace')
    assert.equal(
      snapshotMode({ previous: 'invalid', changes: ['replace the invalid file (1 problem)'] }),
      'replace',
    )
    assert.deepEqual(['+ a', '- b', '~ c', 'replace'].map(diffKind), ['add', 'del', 'chg', ''])
  })

  it('inlines every helper as plain JavaScript into the page script', () => {
    for (const fn of LOGIC_FUNCTIONS)
      assert.match(PAGE_SCRIPT, new RegExp(`function ${fn.name}\\s*\\(`), fn.name)
    // The browser parses it: no TypeScript survives the inlining.
    assert.doesNotThrow(() => new Function(PAGE_SCRIPT))
  })
})

describe('tileRects', () => {
  const inside = (r: { x: number; y: number; w: number; h: number }) =>
    r.x >= 0 && r.y >= 0 && r.x + r.w <= 100 && r.y + r.h <= 100 && r.w > 0 && r.h > 0
  const overlap = (a: TileRect, b: TileRect) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

  it('draws nothing for an empty Desktop and one large window for one Placement', () => {
    assert.deepEqual(tileRects(0), [])
    const [one] = tileRects(1)
    assert.ok(one && one.w > 80 && one.h > 70)
  })

  it('keeps the bottom free for the Dock when asked', () => {
    for (const r of tileRects(3, 16)) assert.ok(r.y + r.h <= 79.01, JSON.stringify(r))
  })

  it('puts three windows as one left and two stacked right', () => {
    const [a, b, c] = tileRects(3)
    assert.ok(a && b && c)
    assert.equal(b.x, c.x)
    assert.ok(b.x > a.x + a.w)
    assert.ok(c.y > b.y + b.h)
    assert.equal(a.h > b.h * 2, true)
  })

  it('keeps every window inside the thumbnail and apart from the others, up to a crowded Desktop', () => {
    for (let n = 1; n <= 10; n++) {
      const rects = tileRects(n)
      assert.equal(rects.length, n)
      for (const r of rects) assert.ok(inside(r), `n=${n} ${JSON.stringify(r)}`)
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) assert.ok(!overlap(rects[i]!, rects[j]!), `n=${n} ${i}/${j}`)
    }
  })
})

describe('windowLocations', () => {
  const other = { app: 'notes' }
  const source = { display: 'A', displayName: 'Monitor', desktop: 2 }
  const misplaced = { placement: { app: 'notes' }, status: 'misplaced', foundOn: source, movable: true }
  const desk = (index: number, others: { app: string }[]) => ({ index, others, placements: [] })
  const plan = (placements: LogicPlacement[]) => [
    { uuid: 'A', name: 'Monitor', desktops: [desk(1, [{ ...other }]), desk(2, [other, { app: 'mail' }])] },
    { uuid: 'B', name: 'Monitor', desktops: [{ index: 1, placements }, desk(2, [{ ...other }])] },
  ]

  it('pairs only the matching app, display UUID and desktop, even with identical display names', () => {
    const routes = windowLocations(plan([misplaced]))
    assert.equal(routes.length, 1)
    assert.equal(routes[0]!.item, misplaced)
    assert.equal(routes[0]!.other, other)
    assert.deepEqual(routes[0]!.from, source)
    assert.deepEqual(routes[0]!.to, { display: 'B', displayName: 'Monitor', desktop: 1 })
  })

  it('shows known locations without guessing which extra window matches a multi-window app', () => {
    const [manual, unknownSource, sameScreen] = windowLocations(
      plan([
        { ...misplaced, movable: false },
        { ...misplaced, foundOn: { ...source, display: 'C' } },
        { ...misplaced, placement: { app: 'files' }, foundOn: { ...source, display: 'B' } },
      ]),
    )
    assert.equal(manual!.other, undefined)
    assert.equal(unknownSource!.other, undefined)
    assert.equal(sameScreen!.other, undefined)
    assert.equal(sameScreen!.from.display, sameScreen!.to.display)
  })

  it('excludes missing desktops, successful moves and windows without an observed source', () => {
    const results = [
      { ...misplaced, status: 'desktop-missing' },
      { ...misplaced, status: 'moved' },
      { placement: { app: 'notes' }, status: 'misplaced' },
    ]
    assert.deepEqual(windowLocations(plan(results)), [])
  })

  it('keeps different slots for repeated placements without window ids', () => {
    const item = { ...misplaced, movable: false }
    const routes = windowLocations(plan([item, { ...item, status: 'ok' }, { ...item }]))
    assert.deepEqual(
      routes.map((row) => row.slot),
      [0, 2],
    )
  })
})

describe('deskLabels', () => {
  it('numbers only duplicate names, including new displays, without changing the plan', () => {
    const foundOn = { display: 'B', displayName: 'Live name', desktop: 1 }
    const item = { placement: { app: 'notes' }, status: 'misplaced', foundOn }
    const screens = [
      { uuid: 'A', name: 'Studio', desktops: [{ index: 1, placements: [item] }] },
      { uuid: 'B', name: 'Studio', desktops: [] },
      { uuid: 'C', name: 'Laptop', desktops: [] },
      { uuid: 'D', name: 'Studio' },
    ]
    const labeled = deskLabels(screens)
    assert.deepEqual(
      labeled.map((d) => d.name),
      ['#1 Studio', '#2 Studio', 'Laptop', '#3 Studio'],
    )
    const origin = labeled[0]!.desktops?.[0]?.placements[0]?.foundOn
    assert.deepEqual(origin, { ...foundOn, displayName: '#2 Studio' })
    assert.equal(screens[0]!.name, 'Studio')
    assert.equal(foundOn.displayName, 'Live name')
  })

  it('leaves a source outside the known displays intact', () => {
    const foundOn = { display: 'X', displayName: 'Other screen', desktop: 1 }
    const item = { placement: { app: 'notes' }, status: 'misplaced', foundOn }
    const [screen] = deskLabels([{ uuid: 'A', name: 'Studio', desktops: [{ index: 1, placements: [item] }] }])
    assert.deepEqual(screen!.desktops?.[0]?.placements[0]?.foundOn, foundOn)
  })
})

describe('displayRows', () => {
  const at = (x: number, y: number, width = 1920, height = 1080) => ({
    connected: true,
    frame: { x, y, width, height },
  })
  const builtIn = at(0, 0, 1512, 982)

  it('puts a Display above another in an earlier row, whatever the layout order', () => {
    assert.deepEqual(displayRows([builtIn, at(-210, -1080)]), [[1], [0]])
  })

  it('puts Displays side by side in one row, left to right', () => {
    assert.deepEqual(displayRows([builtIn, at(1512, -100), at(-1920, 0)]), [[2, 0, 1]])
  })

  it('keeps a Display only slightly lower in the same row, but not one mostly below', () => {
    assert.deepEqual(displayRows([builtIn, at(1512, 400)]), [[0, 1]])
    assert.deepEqual(displayRows([builtIn, at(1512, 800)]), [[0], [1]])
  })

  it('shows Displays without a frame last, one row each, in layout order', () => {
    const off = { connected: false }
    assert.deepEqual(displayRows([off, builtIn, { connected: true }, at(-210, -1080)]), [[3], [1], [0], [2]])
  })
})

describe('arrangementMap', () => {
  it('scales frames into the box around them', () => {
    const m = arrangementMap([
      { x: 0, y: 0, width: 1512, height: 982 },
      { x: -210, y: -1080, width: 1920, height: 1080 },
    ])
    assert.equal(m.ratio, Math.round((1920 / 2062) * 100) / 100)
    assert.deepEqual(m.rects[1], { x: 0, y: 0, w: 100, h: 52.38 })
    assert.deepEqual(m.rects[0], { x: 10.94, y: 52.38, w: 78.75, h: 47.62 })
  })

  it('is empty without frames', () => {
    assert.deepEqual(arrangementMap([]), { ratio: 1, rects: [] })
  })
})

describe('autoRefresh', () => {
  const base = {
    hidden: false,
    loading: false,
    busy: null,
    appliedAt: null,
    now: 100_000,
    keepAppliedMs: 15_000,
  }

  it('refreshes a visible, idle page', () => {
    assert.equal(autoRefresh(base), 'refresh')
  })

  it('skips while hidden, loading or running an action', () => {
    assert.equal(autoRefresh({ ...base, hidden: true }), 'skip')
    assert.equal(autoRefresh({ ...base, loading: true }), 'skip')
    assert.equal(autoRefresh({ ...base, busy: 'apply' }), 'skip')
  })

  it('keeps a fresh Apply result and returns to the live view after it was shown long enough', () => {
    assert.equal(autoRefresh({ ...base, appliedAt: 90_000 }), 'refresh')
    assert.equal(autoRefresh({ ...base, appliedAt: 85_000 }), 'refresh-clear')
  })
})

describe('shouldReload', () => {
  const base = {
    pageBuild: 'a',
    serverBuild: 'b',
    busy: null,
    dialogOpen: false,
    appliedAt: null,
    now: 100_000,
    keepAppliedMs: 15_000,
  }
  it('reloads when the server renders another build', () => {
    assert.equal(shouldReload(base), true)
    assert.equal(shouldReload({ ...base, serverBuild: 'a' }), false)
  })
  it('waits while an action runs or a dialog is open, and ignores servers that send no build', () => {
    assert.equal(shouldReload({ ...base, busy: 'apply' }), false)
    assert.equal(shouldReload({ ...base, dialogOpen: true }), false)
    assert.equal(shouldReload({ ...base, serverBuild: undefined }), false)
    assert.equal(shouldReload({ ...base, pageBuild: '' }), false)
  })
  it('waits while an Apply result is still shown, then reloads', () => {
    assert.equal(shouldReload({ ...base, appliedAt: 90_000 }), false, 'shown for 10 s of 15')
    assert.equal(shouldReload({ ...base, appliedAt: 85_000 }), true, 'shown for 15 s')
  })
})

describe('pickLang', () => {
  it('uses the host language when the host fixed one, over the saved choice and the browser', () => {
    assert.equal(pickLang('en', 'zh', 'zh-CN'), 'en')
    assert.equal(pickLang('zh', 'en', 'en-US'), 'zh')
  })
  it('with auto or no host language: the saved choice, then the browser language', () => {
    assert.equal(pickLang('auto', 'zh', 'en-US'), 'zh')
    assert.equal(pickLang('auto', '', 'zh-TW'), 'zh')
    assert.equal(pickLang('auto', '', 'fr'), 'en')
    assert.equal(pickLang(undefined as unknown as string, 'en', 'zh-CN'), 'en', 'a page from an older server')
    assert.equal(pickLang(undefined as unknown as string, '', ''), 'en')
  })
})

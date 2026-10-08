import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FakeDesk, type FakeDeskOptions, type FakeDisplay, fakeClock, win } from '../testing/fake-desk.ts'
import { apply, goToSpace } from './apply.ts'
import { placementsOf } from './plan.ts'
import type { Layout, Placement } from './types.ts'

const SLACK = 'com.tinyspeck.slackmacgap'
const NOTION = 'notion.id'
const CHROME = 'com.google.Chrome'

function layout(displays: Record<string, Placement[][]>): Layout {
  return {
    schemaVersion: 1,
    displays: Object.entries(displays).map(([uuid, desks]) => ({
      uuid,
      name: uuid,
      desktops: desks.map((placements) => ({ placements })),
    })),
    ignore: [],
  }
}

/** A Display with `n` empty Desktops whose space ids are base+1…base+n. */
function disp(uuid: string, n: number, current: number, base = 10): FakeDisplay {
  return {
    uuid,
    current,
    desktops: Array.from({ length: n }, (_, i) => ({ spaceId: base + i + 1, windows: [] })),
  }
}

async function run(l: Layout, displays: FakeDisplay[], opts: FakeDeskOptions = {}) {
  const desk = new FakeDesk(displays, opts)
  const clock = fakeClock()
  const result = await apply(l, desk, { clock })
  return { desk, clock, result, statuses: placementsOf(result.displays).map((p) => p.status) }
}

describe('apply', () => {
  it('steps left to Desktop 1, then right to the target, opens, fills the screen and returns to the start', async () => {
    const { desk, result, statuses } = await run(layout({ A: [[], [{ app: SLACK }], []] }), [disp('A', 3, 2)])
    assert.deepEqual(statuses, ['opened'])
    const opened = placementsOf(result.displays)[0]!
    assert.equal(opened.windowId, 9000)
    assert.deepEqual(desk.calls, [
      'focus A',
      'step A left',
      'step A left',
      'step A right',
      `open ${SLACK}`,
      'maximize 9000',
      'focus A',
      'step A left',
      'step A right',
      'step A right',
    ])
    assert.equal(desk.currentDesktop('A'), 3)
    assert.equal(result.returnedToStart, true)
    assert.equal(desk.displays[0]!.desktops[1]!.windows[0]!.id, 9000)
    assert.deepEqual(desk.notifications, [{ title: 'deskset: desk ready', body: '1 opened.' }])
  })

  it('does not switch Desktops when the Display is already on the target', async () => {
    const { desk, statuses } = await run(layout({ A: [[{ app: SLACK }]] }), [disp('A', 2, 0)])
    assert.deepEqual(statuses, ['opened'])
    assert.deepEqual(desk.calls, ['focus A', `open ${SLACK}`, 'maximize 9000', 'focus A'])
  })

  it('leaves the desk alone when everything is in place or misplaced, and still notifies', async () => {
    const a = disp('A', 2, 1)
    a.desktops[0]!.windows.push(win(1, SLACK))
    a.desktops[1]!.windows.push(win(2, NOTION))
    const { desk, statuses, result } = await run(layout({ A: [[{ app: SLACK }, { app: NOTION }], []] }), [a])
    assert.deepEqual(statuses, ['ok', 'misplaced'])
    assert.deepEqual(desk.calls, [])
    assert.equal(desk.displays[0]!.desktops[1]!.windows[0]!.id, 2, 'the Misplaced Window is not moved')
    assert.deepEqual(desk.notifications, [
      { title: 'deskset: desk mostly ready', body: '1 already in place, 1 on another Desktop.' },
    ])
    assert.equal(result.summary, '1 already in place, 1 on another Desktop.')
  })

  it('does not fill the screen on a Desktop with more than one Placement', async () => {
    const { desk, statuses } = await run(layout({ A: [[{ app: SLACK }, { app: NOTION }]] }), [
      disp('A', 1, 0),
    ])
    assert.deepEqual(statuses, ['opened', 'opened'])
    assert.equal(
      desk.calls.some((c) => c.startsWith('maximize')),
      false,
    )
  })

  it('opens a URL Placement even when the browser has a window on another Desktop', async () => {
    const a = disp('A', 2, 0)
    a.desktops[1]!.windows.push(win(5, CHROME, { url: 'https://other.example/' }))
    const { desk, statuses } = await run(layout({ A: [[{ app: CHROME, url: 'https://a.example/' }], []] }), [
      a,
    ])
    assert.deepEqual(statuses, ['opened'])
    assert.ok(desk.calls.includes(`open ${CHROME} https://a.example/`))
  })

  it('waits by polling every 300 ms and records a timeout after 15 s, then still returns to the start', async () => {
    const { desk, clock, result, statuses } = await run(
      layout({ A: [[], [{ app: SLACK }]] }),
      [disp('A', 2, 0)],
      { onOpen: 'never' },
    )
    assert.deepEqual(statuses, ['timeout'])
    assert.match(placementsOf(result.displays)[0]!.error!, /within 15 s/)
    assert.ok(clock.slept >= 15_000 && clock.slept < 15_300 + 300)
    assert.equal(clock.slept % 300, 0)
    assert.equal(desk.currentDesktop('A'), 1)
    assert.equal(result.returnedToStart, true)
    assert.equal(desk.notifications[0]!.title, 'deskset: some apps did not open')
  })

  it('accepts a window that shows up after several polls', async () => {
    const { clock, statuses } = await run(layout({ A: [[{ app: SLACK }]] }), [disp('A', 1, 0)], { onOpen: 4 })
    assert.deepEqual(statuses, ['opened'])
    assert.equal(clock.slept, 4 * 300)
  })

  it('does not count a new window that lands on another Desktop', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)], { onOpen: 1 })
    // Simulate macOS jumping to Desktop 2 while the app opens.
    const open = desk.open.bind(desk)
    desk.open = async (p) => {
      await desk.step('A', 'right')
      await open(p)
    }
    const result = await apply(layout({ A: [[{ app: SLACK }], []] }), desk, { clock: fakeClock() })
    assert.deepEqual(
      placementsOf(result.displays).map((p) => p.status),
      ['timeout'],
    )
    assert.equal(desk.currentDesktop('A'), 1, 'returned to the starting Desktop')
  })

  it('records a failed open and goes on with the next Placement', async () => {
    const { statuses, result } = await run(
      layout({ A: [[{ app: SLACK }, { app: NOTION }]] }),
      [disp('A', 1, 0)],
      {
        onOpen: (p) => (p.app === SLACK ? 'fail' : 1),
      },
    )
    assert.deepEqual(statuses, ['failed', 'opened'])
    assert.match(placementsOf(result.displays)[0]!.error!, /could not open .*the app would not start/)
  })

  it('fails the Placements of a Desktop it cannot reach and does not open them', async () => {
    const { desk, statuses, result } = await run(layout({ A: [[], [{ app: SLACK }]] }), [disp('A', 2, 0)], {
      stuck: ['A'],
    })
    assert.deepEqual(statuses, ['failed'])
    assert.match(placementsOf(result.displays)[0]!.error!, /could not switch to Desktop 2/)
    assert.equal(
      desk.calls.some((c) => c.startsWith('open')),
      false,
    )
    assert.equal(
      desk.calls.filter((c) => c === 'step A right').length,
      1,
      'a step that changes nothing stops',
    )
  })

  it('works through every Display, skips a missing one and returns each to where it started', async () => {
    const l = layout({
      A: [[{ app: SLACK }], [{ app: NOTION }]],
      B: [[], [], [{ app: CHROME }]],
      GONE: [[{ app: SLACK }]],
    })
    const { desk, statuses, result } = await run(l, [disp('A', 2, 1), disp('B', 3, 0, 20)])
    assert.deepEqual(statuses, ['opened', 'opened', 'opened', 'display-missing'])
    assert.equal(desk.currentDesktop('A'), 2)
    assert.equal(desk.currentDesktop('B'), 1)
    assert.equal(result.returnedToStart, true)
    assert.deepEqual(
      desk.calls.filter((c) => c.startsWith('focus')),
      ['focus A', 'focus B', 'focus A', 'focus B'],
    )
    assert.equal(desk.displays[1]!.desktops[2]!.windows[0]!.app, CHROME)
    assert.equal(desk.notifications[0]!.body, '3 opened, 1 skipped (Display not connected).')
  })
})

describe('goToSpace', () => {
  it('stops after desktops+1 steps when it never reaches Desktop 1', async () => {
    const desk = new FakeDesk([disp('A', 3, 2)])
    // Every left step is swallowed but the space id keeps changing, as with a stray full-screen Space.
    let flip = 0
    desk.step = async (_uuid, _dir) => {
      desk.calls.push('step')
      desk.displays[0]!.desktops[2]!.spaceId = 900 + ++flip
    }
    const ok = await goToSpace(desk, 'A', 11, () => desk.readState())
    assert.equal(ok, false)
    assert.equal(desk.calls.length, 8, '4 left + 4 right')
  })
})

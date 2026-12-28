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
  it('adds a missing fourth Desktop, moves four windows and updates the old Desktops in the result', async () => {
    const a = disp('A', 3, 0)
    const b = disp('B', 1, 0, 20)
    a.desktops[0]!.windows.push(win(1, NOTION), win(2, CHROME))
    a.desktops[2]!.windows.push(win(3, SLACK), win(4, 'app.tasks'), win(5, 'app.mail'))
    b.desktops[0]!.windows.push(win(6, CHROME))
    const l = layout({
      A: [[], [], [{ app: NOTION }], [{ app: SLACK }, { app: 'app.tasks' }, { app: 'app.mail' }]],
      B: [[{ app: CHROME }]],
    })
    for (const directMove of [true, undefined]) {
      const { result, statuses, desk } = await run(l, [a, b], { directMove })
      assert.deepEqual(statuses, ['moved', 'moved', 'moved', 'moved', 'ok'])
      assert.deepEqual(
        desk.displays[0]!.desktops.map((d) => d.windows.map((w) => w.id)),
        [[2], [], [1], [3, 4, 5]],
      )
      assert.deepEqual(
        result.displays[0]!.desktops.map((d) => d.others?.map((o) => o.app)),
        [[CHROME], undefined, undefined, undefined],
      )
      assert.equal(result.displays[0]!.desktopsAdded, 1)
      const calls = desk.calls.length
      const again = await apply(l, desk, { clock: fakeClock() })
      assert.deepEqual(
        placementsOf(again.displays).map((p) => p.status),
        Array(5).fill('ok'),
      )
      assert.equal(desk.calls.length, calls)
    }
  })

  it('does not report success if a window drifted after a move, even with a replacement on target', async () => {
    const a = disp('A', 2, 0)
    a.desktops[0]!.windows.push(win(1, NOTION))
    const desk = new FakeDesk([a, disp('B', 1, 0, 20)], { directMove: true })
    const move = desk.moveWindowToSpace!
    desk.moveWindowToSpace = async (id, sid, uuid) => {
      await move(id, sid, uuid)
      const target = desk.displays[0]!.desktops[1]!
      desk.displays[1]!.desktops[0]!.windows.push(target.windows.pop()!)
      target.windows.push(win(id + 100, NOTION))
    }
    const result = await apply(layout({ A: [[], [{ app: NOTION }]], B: [[]] }), desk, { clock: fakeClock() })
    const p = placementsOf(result.displays)[0]!
    assert.equal(p.status, 'misplaced')
    assert.equal(p.windowId, 1)
    assert.deepEqual(p.foundOn, { display: 'B', displayName: 'B', desktop: 1 })
    assert.match(p.error!, /status/)
    assert.equal(desk.calls.length, 1)
  })

  it('checks the final Desktop number, even when the new window is still on the same Space', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)], { directMove: true })
    const move = desk.moveWindowToSpace!
    desk.moveWindowToSpace = async (id, sid, uuid) => {
      await move(id, sid, uuid)
      desk.displays[0]!.desktops.reverse()
      desk.displays[0]!.current = 1
    }
    const result = await apply(layout({ A: [[], [{ app: NOTION }]] }), desk, { clock: fakeClock() })
    const p = placementsOf(result.displays)[0]!
    assert.equal(p.status, 'failed')
    assert.match(p.error!, /Desktop 2/)
    assert.equal(result.displays[0]!.currentDesktop, 2)
    assert.equal(result.displays[0]!.desktops[1]!.spaceId, 11)
    assert.equal(result.returnedToStart, true)
  })

  it('reports an existing browser that moved while another app was opening without opening a replacement', async () => {
    const a = disp('A', 2, 0)
    a.desktops[0]!.windows.push(win(1, CHROME))
    const desk = new FakeDesk([a], { directMove: true })
    const open = desk.open.bind(desk)
    desk.open = async (p) => {
      const spaces = desk.displays[0]!.desktops
      spaces[1]!.windows.push(spaces[0]!.windows.pop()!)
      await open(p)
    }
    const result = await apply(layout({ A: [[{ app: CHROME }, { app: SLACK }], []] }), desk, {
      clock: fakeClock(),
    })
    const first = placementsOf(result.displays)[0]!
    assert.equal(first.status, 'misplaced')
    assert.equal(first.foundOn?.desktop, 2)
    assert.deepEqual(desk.calls, [`open ${SLACK}`])
  })

  it('counts a window that took the place of a splash or login window, but not for a URL', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)], { directMove: true })
    const fit = desk.fitWindow!
    desk.fitWindow = async (id, uuid) => {
      await fit(id, uuid)
      desk.displays[0]!.desktops[0]!.windows = [win(77, SLACK)]
    }
    const settle = async (placement: Placement) => {
      desk.displays[0]!.desktops[0]!.windows = []
      const result = await apply(layout({ A: [[placement], []] }), desk, { clock: fakeClock() })
      return placementsOf(result.displays)[0]!
    }
    assert.deepEqual(await settle({ app: SLACK }), { placement: { app: SLACK }, status: 'ok', windowId: 77 })
    assert.equal((await settle({ app: SLACK, url: 'https://x.example/' })).status, 'failed')
  })

  it('recognizes another window restored on its own Desktop without opening twice or resizing it', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)], { directMove: true })
    const open = desk.open.bind(desk)
    desk.open = async (p) => {
      await open(p)
      desk.displays[0]!.desktops[1]!.windows.push(win(42, p.app))
    }
    const result = await apply(layout({ A: [[{ app: SLACK }], [{ app: SLACK }]] }), desk, {
      clock: fakeClock(),
    })
    assert.deepEqual(
      placementsOf(result.displays).map((p) => [p.status, p.windowId]),
      [
        ['opened', 9000],
        ['ok', 42],
      ],
    )
    assert.deepEqual(desk.calls, [`open ${SLACK}`, 'fit 9000 A'])
  })

  it('does not switch back after a read-only Apply if the user changes Desktop', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)])
    const read = desk.readState.bind(desk)
    desk.readState = async () => {
      const state = await read()
      desk.displays[0]!.current = 1
      return state
    }
    await apply(layout({ A: [[], []] }), desk, { clock: fakeClock() })
    assert.deepEqual(desk.calls, [])
    assert.equal(desk.reads, 1)
    assert.equal(desk.currentDesktop('A'), 2)
  })

  for (const directMove of [true, false]) {
    it(`skips another plain launch after opening the app (direct: ${directMove})`, async () => {
      let opens = 0
      const { desk, statuses, clock } = await run(
        layout({ A: [[{ app: SLACK }], [{ app: SLACK }]], B: [[{ app: SLACK }]] }),
        [disp('A', 2, 0), disp('B', 1, 0, 20)],
        { directMove: directMove || undefined, onOpen: () => (++opens === 1 ? 1 : 'never') },
      )
      assert.deepEqual(statuses, ['opened', 'needs-new-window', 'needs-new-window'])
      assert.equal(opens, 1)
      assert.ok(clock.slept <= 50)
      assert.ok(!desk.calls.some((c) => c.startsWith('step ') || c === 'focus B'))
    })

    it(`still opens a plain Placement after a failed launch, and honors paths (direct: ${directMove})`, async () => {
      let opens = 0
      const { statuses } = await run(
        layout({ A: [[{ app: NOTION }, { app: NOTION }, { app: NOTION, path: '/work' }]] }),
        [disp('A', 1, 0)],
        { directMove: directMove || undefined, onOpen: () => (++opens === 1 ? 'fail' : 1) },
      )
      assert.deepEqual(statuses, ['failed', 'opened', 'opened'])
    })
  }

  it('explains why a movable window stayed misplaced when its Display could not be reached', async () => {
    for (const focusFails of [false, true]) {
      const a = disp('A', 2, 0)
      a.desktops[0]!.windows.push(win(1, SLACK))
      const desk = new FakeDesk([a], { stuck: ['A'] })
      if (focusFails)
        desk.focusDisplay = async () => {
          throw new Error('unavailable')
        }
      const result = await apply(layout({ A: [[], [{ app: SLACK }, { app: NOTION }]] }), desk, {
        clock: fakeClock(),
      })
      const [move, open] = placementsOf(result.displays)
      assert.equal(move!.status, 'misplaced')
      assert.equal(move!.windowId, 1)
      assert.match(move!.error!, focusFails ? /focus/ : /switch/)
      assert.equal(open!.status, 'failed')
    }
  })

  it('reports actual Desktop changes after a batch stops part way', async () => {
    const desk = new FakeDesk([disp('A', 1, 0), disp('B', 3, 0, 20)], { batchDesktops: true })
    desk.addDesktops = async (uuid) => {
      await desk.addDesktop(uuid)
      throw new Error('interrupted')
    }
    desk.removeDesktops = async (uuid, ids) => {
      await desk.removeDesktop(uuid, ids[0]!)
      throw new Error('interrupted')
    }
    const { displays } = await apply(layout({ A: [[], [], []], B: [[]] }), desk, { clock: fakeClock() })
    assert.equal(displays[0]!.desktopsAdded, 1)
    assert.equal(displays[1]!.desktopsRemoved, 1)
    assert.equal(displays[1]!.desktopsKept, 1)
    for (const d of displays) assert.match(d.desktopsError!, /interrupted/)
  })

  it('stops adding when a driver returns without a new Desktop, and continues on other Displays', async () => {
    const desk = new FakeDesk([disp('A', 1, 0), disp('B', 1, 0, 20)])
    let attempts = 0
    desk.addDesktop = async () => {
      if (++attempts > 1) throw new Error('unexpected second add')
    }
    const { displays } = await apply(layout({ A: [[], [{ app: NOTION }]], B: [[{ app: SLACK }]] }), desk, {
      clock: fakeClock(),
    })
    assert.equal(attempts, 1)
    assert.equal(displays[0]!.desktopsAdded, undefined)
    assert.match(displays[0]!.desktopsError!, /did not increase/)
    assert.deepEqual(
      placementsOf(displays).map((p) => p.status),
      ['desktop-missing', 'opened'],
    )
  })

  it('steps directly to the target Desktop, opens, fills the screen and returns to the start', async () => {
    const { desk, result, statuses } = await run(layout({ A: [[], [{ app: SLACK }], []] }), [disp('A', 3, 2)])
    assert.deepEqual(statuses, ['opened'])
    const opened = placementsOf(result.displays)[0]!
    assert.equal(opened.windowId, 9000)
    assert.deepEqual(desk.calls, [
      'focus A',
      'step A left',
      `open ${SLACK}`,
      'maximize 9000',
      'focus A',
      'step A right',
    ])
    assert.equal(desk.currentDesktop('A'), 3)
    assert.equal(result.returnedToStart, true)
    assert.equal(desk.displays[0]!.desktops[1]!.windows[0]!.id, 9000)
    assert.deepEqual(desk.notifications, [{ title: 'deskset: desk ready', body: '1 opened.' }])
  })

  it('does not switch Desktops when the Display is already on the target', async () => {
    const { desk, statuses } = await run(layout({ A: [[{ app: SLACK }], []] }), [disp('A', 2, 0)])
    assert.deepEqual(statuses, ['opened'])
    assert.deepEqual(desk.calls, ['focus A', `open ${SLACK}`, 'maximize 9000'])
  })

  it('leaves the desk alone when everything is in place or misplaced with other windows, and still notifies', async () => {
    const a = disp('A', 2, 1)
    a.desktops[0]!.windows.push(win(1, SLACK))
    a.desktops[1]!.windows.push(win(2, NOTION), win(3, NOTION))
    const { desk, statuses, result } = await run(layout({ A: [[{ app: SLACK }, { app: NOTION }], []] }), [a])
    assert.deepEqual(statuses, ['ok', 'misplaced'])
    assert.deepEqual(desk.calls, [])
    assert.equal(desk.displays[0]!.desktops[1]!.windows[0]!.id, 2, 'the Misplaced Window is not moved')
    assert.deepEqual(desk.notifications, [
      { title: 'deskset: desk mostly ready', body: '1 already in place, 1 on another Desktop.' },
    ])
    assert.equal(result.summary, '1 already in place, 1 on another Desktop.')
  })

  it('leaves a connected Display the layout does not name alone and says so in the notification', async () => {
    const a = disp('A', 1, 1)
    a.desktops[0]!.windows.push(win(1, SLACK))
    const extra = { ...disp('NEW', 1, 1), name: 'Office Monitor' }
    const { desk, result } = await run(layout({ A: [[{ app: SLACK }]] }), [a, extra])
    assert.deepEqual(desk.calls, [])
    assert.equal(
      result.summary,
      '1 already in place, Office Monitor not in the layout (add with `deskset snapshot --display`).',
    )
    assert.equal(desk.notifications[0]!.title, 'deskset: desk mostly ready')
  })

  it('moves a Misplaced Window whose app has one window to its Desktop, without filling the screen', async () => {
    const a = disp('A', 3, 2)
    a.desktops[0]!.windows.push(win(2, NOTION))
    const { desk, result, statuses } = await run(layout({ A: [[], [{ app: NOTION }], []] }), [a])
    assert.deepEqual(statuses, ['moved'])
    assert.equal(placementsOf(result.displays)[0]!.windowId, 2)
    assert.deepEqual(desk.calls, ['focus A', 'step A left', 'move 2 A', 'focus A', 'step A right'])
    assert.deepEqual(
      desk.displays[0]!.desktops[1]!.windows.map((w) => w.id),
      [2],
    )
    assert.equal(desk.currentDesktop('A'), 3, 'returned to the start')
    assert.deepEqual(desk.notifications, [{ title: 'deskset: desk ready', body: '1 moved here.' }])
  })

  it('moves a window from another Display onto the target Display', async () => {
    const a = disp('A', 1, 0)
    const b = disp('B', 2, 0, 20)
    a.desktops[0]!.windows.push(win(2, NOTION))
    const { desk, statuses } = await run(layout({ A: [[]], B: [[], [{ app: NOTION }]] }), [a, b])
    assert.deepEqual(statuses, ['moved'])
    assert.deepEqual(
      desk.displays[1]!.desktops[1]!.windows.map((w) => w.id),
      [2],
    )
    assert.equal(desk.displays[0]!.desktops[0]!.windows.length, 0)
  })

  it('keeps a window moved with the note the driver gives, such as one it could not fit', async () => {
    const a = disp('A', 1, 0)
    const b = disp('B', 2, 0, 20)
    a.desktops[0]!.windows.push(win(2, NOTION))
    const { result, statuses } = await run(layout({ A: [[]], B: [[], [{ app: NOTION }]] }), [a, b], {
      fitFails: true,
    })
    assert.deepEqual(statuses, ['moved'])
    assert.match(placementsOf(result.displays)[0]!.error!, /moved, but could not fit it to this Display/)
    assert.match(result.summary, /1 warning/)
  })

  it('keeps a window the Dock would not move misplaced, with the reason, and does not count it as a failure', async () => {
    const a = disp('A', 2, 0)
    a.desktops[0]!.windows.push(win(2, NOTION))
    const { result, statuses } = await run(layout({ A: [[], [{ app: NOTION }]] }), [a], {
      moveFails: [NOTION],
    })
    assert.deepEqual(statuses, ['misplaced'])
    const p = placementsOf(result.displays)[0]!
    assert.match(p.error!, /could not move notion\.id here: the app has a Dock assignment of its own/)
    assert.deepEqual(p.foundOn, { display: 'A', displayName: 'A', desktop: 1 })
    assert.equal(result.returnedToStart, true)
  })

  it('locates the original window even when the Dock moved it elsewhere before reporting an error', async () => {
    const a = disp('A', 2, 0)
    a.desktops[0]!.windows.push(win(2, NOTION))
    const desk = new FakeDesk([a, disp('B', 1, 0, 20)])
    desk.moveWindow = async () => {
      const source = desk.displays[0]!.desktops[0]!
      desk.displays[1]!.desktops[0]!.windows.push(source.windows.pop()!)
      source.windows.push(win(7, NOTION))
      throw new Error('the window did not arrive')
    }
    const result = await apply(layout({ A: [[], [{ app: NOTION }]], B: [[]] }), desk, { clock: fakeClock() })
    const [p] = placementsOf(result.displays)
    assert.equal(p!.status, 'misplaced')
    assert.equal(p!.windowId, 2)
    assert.equal(p!.movable, undefined)
    assert.deepEqual(p!.foundOn, { display: 'B', displayName: 'B', desktop: 1 })
    assert.match(p!.error!, /did not arrive/)
  })

  it('keeps the Dock cleanup warning without claiming that a window that landed is still elsewhere', async () => {
    const a = disp('A', 2, 0)
    a.desktops[0]!.windows.push(win(2, NOTION))
    const desk = new FakeDesk([a])
    const move = desk.moveWindow.bind(desk)
    desk.moveWindow = async (...args) => {
      await move(...args)
      throw new Error('could not clear the Dock assignment; set it back to None')
    }
    const result = await apply(layout({ A: [[], [{ app: NOTION }]] }), desk, { clock: fakeClock() })
    const [p] = placementsOf(result.displays)
    assert.equal(p!.status, 'moved')
    assert.equal(p!.foundOn, undefined)
    assert.equal(p!.movable, undefined)
    assert.match(p!.error!, /set it back to None/)
    assert.doesNotMatch(p!.error!, /drag it here/)
    assert.equal(desk.notifications[0]!.title, 'deskset: desk mostly ready')
  })

  it('adds the Desktops the Display lacks, then opens the Placements on them', async () => {
    const { desk, result, statuses } = await run(layout({ A: [[], [], [{ app: SLACK }]] }), [disp('A', 1, 0)])
    assert.deepEqual(statuses, ['opened'])
    assert.deepEqual(desk.calls.slice(0, 2), ['add desktop A', 'add desktop A'])
    assert.equal(desk.displays[0]!.desktops.length, 3)
    assert.equal(desk.displays[0]!.desktops[2]!.windows[0]!.app, SLACK)
    assert.equal(result.displays[0]!.desktopsAdded, 2)
    assert.equal(desk.currentDesktop('A'), 1, 'returned to the start')
    assert.deepEqual(desk.notifications, [
      { title: 'deskset: desk ready', body: '2 Desktops added, 1 opened.' },
    ])
  })

  it('removes empty Desktops past the layout from the end, and keeps one that has windows', async () => {
    const a = disp('A', 5, 0)
    a.desktops[2]!.windows.push(win(1, NOTION))
    const { desk, result } = await run(layout({ A: [[], []] }), [a])
    assert.deepEqual(desk.calls, ['remove desktop A 15', 'remove desktop A 14'])
    assert.deepEqual(
      desk.displays[0]!.desktops.map((d) => d.spaceId),
      [11, 12, 13],
    )
    const d = result.displays[0]!
    assert.deepEqual([d.desktopsRemoved, d.desktopsKept, d.desktopsError], [2, 1, undefined])
    assert.equal(
      result.summary,
      '2 empty Desktops removed, 1 extra Desktop kept (they have windows or are shown now).',
    )
    assert.equal(desk.notifications[0]!.title, 'deskset: desk mostly ready')
  })

  it('never removes the Desktop the Display shows now', async () => {
    const { desk, result } = await run(layout({ A: [[]] }), [disp('A', 2, 1)])
    assert.deepEqual(desk.calls, [])
    assert.equal(result.displays[0]!.desktopsKept, 1)
  })

  it('reports a Desktop change that failed and leaves its Placements desktop-missing', async () => {
    const { result, statuses } = await run(layout({ A: [[], [{ app: SLACK }]] }), [disp('A', 1, 0)], {
      desktopsFail: ['A'],
    })
    assert.deepEqual(statuses, ['desktop-missing'])
    assert.match(
      result.displays[0]!.desktopsError!,
      /could not add or remove a Desktop on A \(Mission Control did not answer\)/,
    )
    assert.match(result.summary, /Desktops could not be changed on 1 Display/)
  })

  it("brings a new window that opened on another Display's current Desktop over to the target", async () => {
    const { desk, statuses } = await run(
      layout({ A: [[{ app: SLACK }]], B: [[], [{ app: CHROME }]] }),
      [disp('A', 1, 0), disp('B', 2, 0, 20)],
      { openOn: 'A' },
    )
    assert.deepEqual(statuses, ['opened', 'opened'])
    assert.ok(desk.calls.includes('bring 9001 B'))
    assert.deepEqual(
      desk.displays[1]!.desktops[1]!.windows.map((w) => w.app),
      [CHROME],
    )
  })

  for (const stuck of [false, true]) {
    it(`does not bring a browser to another Display's wrong Desktop after activation (stuck: ${stuck})`, async () => {
      const desk = new FakeDesk([disp('A', 1, 0), disp('B', 2, 0, 20)], {
        openOn: 'A',
        stuck: stuck ? ['B'] : [],
      })
      const open = desk.open.bind(desk)
      desk.open = async (p) => {
        await open(p)
        desk.displays[1]!.current = 1
      }
      const result = await apply(layout({ A: [[]], B: [[{ app: CHROME }], []] }), desk, {
        clock: fakeClock(),
      })
      assert.equal(desk.displays[1]!.desktops[1]!.windows.length, 0)
      assert.equal(desk.calls.includes('bring 9000 B'), !stuck)
      assert.equal(placementsOf(result.displays)[0]!.status, stuck ? 'failed' : 'opened')
    })
  }

  it('checks the active Desktop again before rescuing a failed direct move', async () => {
    const desk = new FakeDesk([disp('A', 1, 0), disp('B', 2, 0, 20)], { directMove: true, openOn: 'A' })
    desk.moveWindowToSpace = async () => {
      desk.displays[1]!.current = 1
      throw new Error('the window did not arrive')
    }
    const result = await apply(layout({ A: [[]], B: [[{ app: CHROME }], []] }), desk, { clock: fakeClock() })
    assert.equal(
      desk.calls.some((c) => c.startsWith('bring ')),
      false,
    )
    assert.equal(desk.displays[1]!.desktops[1]!.windows.length, 0)
    assert.equal(placementsOf(result.displays)[0]!.status, 'failed')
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

  it('waits by polling every 50 ms and records a timeout after 15 s, then still returns to the start', async () => {
    const { desk, clock, result, statuses } = await run(
      layout({ A: [[], [{ app: SLACK }]] }),
      [disp('A', 2, 0)],
      { onOpen: 'never' },
    )
    assert.deepEqual(statuses, ['timeout'])
    assert.match(placementsOf(result.displays)[0]!.error!, /within 15 s/)
    assert.ok(clock.slept >= 15_000 && clock.slept < 15_050 + 50)
    assert.equal(clock.slept % 50, 0)
    assert.equal(desk.currentDesktop('A'), 1)
    assert.equal(result.returnedToStart, true)
    assert.equal(desk.notifications[0]!.title, 'deskset: some apps did not open')
  })

  it('checks immediately after a launch on the switching path', async () => {
    const { clock, statuses } = await run(layout({ A: [[{ app: SLACK }]] }), [disp('A', 1, 0)])
    assert.deepEqual(statuses, ['opened'])
    assert.equal(clock.slept, 0)
  })

  it('accepts a window that shows up after several polls', async () => {
    const { clock, statuses } = await run(layout({ A: [[{ app: SLACK }]] }), [disp('A', 1, 0)], { onOpen: 4 })
    assert.deepEqual(statuses, ['opened'])
    assert.equal(clock.slept, 3 * 50)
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

  it('steps back to the target Desktop when opening an app took the Display elsewhere', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)])
    const open = desk.open.bind(desk)
    desk.open = async (p) => {
      await open(p)
      // Activating Slack switches the Display to the Desktop of its other window.
      if (p.app === SLACK) desk.displays[0]!.current = 1
    }
    const result = await apply(layout({ A: [[{ app: SLACK }, { app: NOTION }], []] }), desk, {
      clock: fakeClock(),
    })
    assert.deepEqual(
      placementsOf(result.displays).map((p) => p.status),
      ['opened', 'opened'],
    )
    assert.deepEqual(desk.calls, ['focus A', `open ${SLACK}`, 'step A left', `open ${NOTION}`])
    assert.deepEqual(
      desk.displays[0]!.desktops[0]!.windows.map((w) => w.app),
      [SLACK, NOTION],
    )
  })

  it('fails the rest of a Desktop when it cannot get back to it after an open', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)])
    const open = desk.open.bind(desk)
    desk.open = async (p) => {
      await open(p)
      desk.displays[0]!.current = 1
    }
    desk.step = async () => {}
    const result = await apply(
      layout({ A: [[{ app: SLACK }, { app: NOTION }, { app: CHROME }], []] }),
      desk,
      { clock: fakeClock() },
    )
    const placements = placementsOf(result.displays)
    assert.deepEqual(
      placements.map((p) => p.status),
      ['opened', 'failed', 'failed'],
    )
    assert.match(placements[1]!.error!, /could not switch to Desktop 1/)
    assert.equal(desk.calls.filter((c) => c.startsWith('open')).length, 1)
    assert.equal(result.returnedToStart, false)
  })

  it('leaves a Placement whose app has no free window to the user: no open, no wait, not a failure', async () => {
    const TERMINAL = 'com.apple.Terminal'
    const a = disp('A', 3, 0)
    a.desktops[0]!.windows.push(win(1, TERMINAL))
    const { desk, clock, result, statuses } = await run(
      layout({ A: [[{ app: TERMINAL }], [], [{ app: TERMINAL }]] }),
      [a],
    )
    assert.deepEqual(statuses, ['ok', 'needs-new-window'])
    assert.deepEqual(desk.calls, [])
    assert.equal(clock.slept, 0)
    assert.equal(placementsOf(result.displays)[1]!.error, undefined)
    assert.deepEqual(desk.notifications, [
      {
        title: 'deskset: desk mostly ready',
        body: "1 already in place, 1 to open by hand (the app's windows are all in use).",
      },
    ])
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
  it('allows more steps when Apply starts on a full-screen Space, and gets back to it', async () => {
    // Two Desktops, then three full-screen Spaces; Apply starts on the last one.
    const a: FakeDisplay = { ...disp('A', 2, 4), fullScreen: [801, 802, 803] }
    const { desk, result, statuses } = await run(layout({ A: [[{ app: SLACK }], []] }), [a])
    assert.deepEqual(statuses, ['opened'])
    assert.equal(desk.calls.filter((c) => c === 'step A left').length, 4)
    assert.equal(desk.calls.filter((c) => c === 'step A right').length, 4)
    assert.equal(desk.currentDesktop('A'), 5)
    assert.equal(result.returnedToStart, true)
  })

  it('reports that it did not get back when the full-screen Space is out of reach', async () => {
    const a: FakeDisplay = { ...disp('A', 1, 0), fullScreen: [801] }
    const desk = new FakeDesk([a])
    const ok = await goToSpace(desk, 'A', 999, () => desk.readState())
    assert.equal(ok, false)
    assert.equal(
      desk.calls.filter((c) => c === 'step A right').length,
      2,
      'stops when a step changes nothing',
    )
  })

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

describe('apply direct bridged move & batching (ADR-0006)', () => {
  it('checks ready windows immediately in one shared read and only waits for slow windows', async () => {
    const l = layout({ A: [[{ app: SLACK }, { app: NOTION }, { app: CHROME }]] })
    for (const after of [1, 3]) {
      const { clock, desk, statuses } = await run(l, [disp('A', 1, 0)], {
        directMove: true,
        onOpen: (p) => (p.app === NOTION ? after : 1),
      })
      assert.deepEqual(statuses, ['opened', 'opened', 'opened'])
      assert.equal(clock.slept, (after - 1) * 50)
      assert.equal(desk.reads, after + 2, 'one initial, shared polls and one final read')
    }
  })

  it('does not move a second restored browser window as the next requested URL', async () => {
    const desk = new FakeDesk([disp('A', 3, 0)], { directMove: true })
    const open = desk.open.bind(desk)
    let opens = 0
    desk.open = async (p) => {
      await open(p)
      if (++opens === 1) desk.displays[0]!.desktops[1]!.windows.push(win(77, CHROME))
    }
    const l = layout({
      A: [[{ app: CHROME, url: 'https://a.example/' }], [{ app: CHROME, url: 'https://b.example/' }], []],
    })
    const result = await apply(l, desk, { clock: fakeClock() })
    const [first, second] = placementsOf(result.displays)
    assert.equal(first!.windowId, 9000)
    assert.equal(second!.windowId, 9001)
    assert.equal(desk.displays[0]!.desktops[1]!.windows.at(-1)!.url, 'https://b.example/')
    assert.ok(!desk.calls.some((call) => call.includes(' 77 ')))
  })

  it('does not report a verified return when the last read after a direct launch failed', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)], { directMove: true })
    const read = desk.readState.bind(desk)
    desk.readState = async () => {
      if (desk.reads >= 2) throw new Error('unavailable')
      return read()
    }
    const result = await apply(layout({ A: [[{ app: SLACK }], []] }), desk, { clock: fakeClock() })
    assert.equal(result.returnedToStart, false)
  })

  it('moves movable Misplaced Windows directly without switching Desktops or touching the Dock', async () => {
    const a = disp('A', 3, 2)
    const b = disp('B', 2, 0, 20)
    a.desktops[0]!.windows.push(win(2, NOTION))
    const { desk, result, statuses } = await run(
      layout({ A: [[], [], []], B: [[], [{ app: NOTION }]] }),
      [a, b],
      { directMove: true },
    )
    assert.deepEqual(statuses, ['moved'])
    assert.deepEqual(desk.calls, ['direct-move 2 22'])
    assert.equal(desk.displays[0]!.desktops[0]!.windows.length, 0)
    assert.deepEqual(
      desk.displays[1]!.desktops[1]!.windows.map((w) => w.id),
      [2],
    )
    assert.equal(desk.currentDesktop('A'), 3)
    assert.equal(desk.currentDesktop('B'), 1)
    assert.equal(result.returnedToStart, true)
  })

  it('launches distinct missing apps in parallel, fits single-Placement windows, and moves them with zero Desktop switches', async () => {
    const l = layout({
      A: [[], [{ app: SLACK }], [{ app: NOTION }, { app: CHROME }]],
      B: [[], [{ app: 'com.tencent.ugit' }]],
    })
    const { desk, statuses, result } = await run(l, [disp('A', 3, 0), disp('B', 2, 0, 20)], {
      directMove: true,
      onOpen: 2,
    })
    assert.deepEqual(statuses, ['opened', 'opened', 'opened', 'opened'])
    assert.equal(result.returnedToStart, true)
    assert.equal(
      desk.calls.some((c) => c.startsWith('step ') || c.startsWith('focus ')),
      false,
      `expected zero Desktop switches, got: ${desk.calls.join(', ')}`,
    )
    // All four distinct apps launched before the first poll completes.
    assert.equal(desk.calls.slice(0, 4).filter((c) => c.startsWith('open ')).length, 4)
    // Single-Placement Desktops (Slack on A D2, UGit on B D2) were fitted; multi-Placement Desktop (A D3) was not.
    assert.equal(desk.calls.filter((c) => c.startsWith('fit ')).length, 2)
    assert.deepEqual(
      desk.displays[0]!.desktops[1]!.windows.map((w) => w.app),
      [SLACK],
    )
    assert.deepEqual(desk.displays[0]!.desktops[2]!.windows.map((w) => w.app).sort(), [CHROME, NOTION])
    assert.deepEqual(
      desk.displays[1]!.desktops[1]!.windows.map((w) => w.app),
      ['com.tencent.ugit'],
    )
  })

  it('serializes same-app Placements in direct mode so distinct URLs land on their own Desktops', async () => {
    const l = layout({
      A: [[], [{ app: CHROME, url: 'https://one.example/' }], [{ app: CHROME, url: 'https://two.example/' }]],
    })
    const { desk, statuses } = await run(l, [disp('A', 3, 0)], { directMove: true, onOpen: 1 })
    assert.deepEqual(statuses, ['opened', 'opened'])
    assert.equal(desk.displays[0]!.desktops[1]!.windows[0]!.url, 'https://one.example/')
    assert.equal(desk.displays[0]!.desktops[2]!.windows[0]!.url, 'https://two.example/')
  })

  it('falls back to switching and Dock move when direct move is unsupported or fails for a misplaced window', async () => {
    const a1 = disp('A', 2, 0)
    a1.desktops[0]!.windows.push(win(2, NOTION))
    const unsup = await run(layout({ A: [[], [{ app: NOTION }]] }), [a1], { directMove: 'unsupported' })
    assert.deepEqual(unsup.statuses, ['moved'])
    assert.ok(unsup.desk.calls.includes('move 2 A'))

    const a2 = disp('A', 2, 0)
    a2.desktops[0]!.windows.push(win(2, NOTION))
    const failed = await run(layout({ A: [[], [{ app: NOTION }]] }), [a2], { directMove: 'fail' })
    assert.deepEqual(failed.statuses, ['moved'])
    assert.ok(failed.desk.calls.includes('direct-move 2 12'))
    assert.ok(failed.desk.calls.includes('move 2 A'))
  })

  it('batches adding and removing multiple Desktops in one Mission Control call when supported', async () => {
    const added = await run(layout({ A: [[], [], [], [{ app: SLACK }]] }), [disp('A', 1, 0)], {
      batchDesktops: true,
      directMove: true,
    })
    assert.equal(added.result.displays[0]!.desktopsAdded, 3)
    assert.equal(added.desk.calls[0], 'add desktops A 3')
    assert.deepEqual(added.statuses, ['opened'])

    const rem = disp('A', 5, 0)
    rem.desktops[2]!.windows.push(win(1, NOTION))
    const removed = await run(layout({ A: [[], []] }), [rem], { batchDesktops: true })
    assert.deepEqual(removed.desk.calls, ['remove desktops A 15,14'])
    assert.equal(removed.result.displays[0]!.desktopsRemoved, 2)
    assert.equal(removed.result.displays[0]!.desktopsKept, 1)
  })

  it('re-reads before each Placement on the switching path when a previous moveWindow drifted the Display', async () => {
    const a = disp('A', 2, 0)
    a.desktops[1]!.windows.push(win(2, NOTION))
    const desk = new FakeDesk([a])
    const origMove = desk.moveWindow.bind(desk)
    desk.moveWindow = async (wid, app, uuid) => {
      const note = await origMove(wid, app, uuid)
      // Simulate macOS switching Display A away to Desktop 2 right after the Dock move finishes.
      desk.displays[0]!.current = 1
      return note
    }
    const result = await apply(layout({ A: [[{ app: NOTION }, { app: SLACK }], []] }), desk, {
      clock: fakeClock(),
    })
    assert.deepEqual(
      placementsOf(result.displays).map((p) => p.status),
      ['moved', 'opened'],
    )
    assert.ok(
      desk.calls.includes('step A left'),
      're-read caught drift and stepped back before opening Slack',
    )
    assert.deepEqual(desk.displays[0]!.desktops[0]!.windows.map((w) => w.app).sort(), [SLACK, NOTION])
  })

  it('retries a transient direct move failure once for a newly opened window', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)], { directMove: true, onOpen: 1 })
    const origMove = desk.moveWindowToSpace!.bind(desk)
    let attempts = 0
    desk.moveWindowToSpace = async (wid, sid, uuid) => {
      attempts++
      if (attempts === 1) throw new Error('direct move failed (timeout)')
      return origMove(wid, sid, uuid)
    }
    const result = await apply(layout({ A: [[], [{ app: SLACK }]] }), desk, { clock: fakeClock() })
    assert.equal(attempts, 2)
    assert.deepEqual(
      placementsOf(result.displays).map((p) => p.status),
      ['opened'],
    )
    assert.deepEqual(
      desk.displays[0]!.desktops[1]!.windows.map((w) => w.app),
      [SLACK],
    )
  })

  it('reports failed when moving a staged non-current single-Placement window back to its target Space fails', async () => {
    const desk = new FakeDesk([disp('A', 2, 0)], { directMove: true, onOpen: 1 })
    // Window opens directly on non-current Desktop 2 (space 12), so Apply stages it on current space 11 to fit.
    desk.open = async (p) => {
      desk.calls.push(`open ${p.app}`)
      desk.displays[0]!.desktops[1]!.windows.push(win(9000, p.app))
    }
    const origMove = desk.moveWindowToSpace!.bind(desk)
    desk.moveWindowToSpace = async (wid, sid, uuid) => {
      if (sid === 12) throw new Error('direct move failed (timeout)')
      return origMove(wid, sid, uuid)
    }
    const result = await apply(layout({ A: [[], [{ app: SLACK }]] }), desk, { clock: fakeClock() })
    const p = placementsOf(result.displays)[0]!
    assert.equal(p.status, 'failed')
    assert.match(p.error!, /could not move it to Desktop 2/)
  })
})

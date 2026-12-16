import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { win } from '../testing/fake-desk.ts'
import { plan } from './plan.ts'
import type { DeskDisplay, DeskWindow, Layout, Placement } from './types.ts'

const SLACK = 'com.tinyspeck.slackmacgap'
const CHROME = 'com.google.Chrome'
const NOTION = 'notion.id'

function display(uuid: string, desktops: DeskWindow[][], current = 0): DeskDisplay {
  return {
    uuid,
    name: `Display ${uuid}`,
    builtIn: uuid === 'A',
    currentSpaceId: 100 * desktops.length + current,
    desktops: desktops.map((windows, i) => ({ spaceId: uuid.charCodeAt(0) * 10 + i, windows })),
  }
}

function layout(displays: Record<string, Placement[][]>): Layout {
  return {
    schemaVersion: 1,
    displays: Object.entries(displays).map(([uuid, desks]) => ({
      uuid,
      name: `Display ${uuid}`,
      desktops: desks.map((placements) => ({ placements })),
    })),
    ignore: [],
  }
}

const statuses = (p: ReturnType<typeof plan>) =>
  p.displays.map((d) => d.desktops.map((desk) => desk.placements.map((x) => x.status)))

describe('plan', () => {
  it('locates a sole unused app window for a missing Desktop without promising a move', () => {
    const l = layout({
      A: [
        [{ app: SLACK }],
        [{ app: SLACK }, { app: NOTION }, { app: CHROME }, { app: 'app.multi' }],
        [{ app: NOTION }],
      ],
    })
    const p = plan(l, {
      displays: [
        display('A', [[win(1, SLACK), win(2, CHROME), win(3, 'app.multi'), win(4, 'app.multi')]]),
        display('B', [[win(5, NOTION)]]),
      ],
    })
    const missing = p.displays[0]!.desktops.slice(1).flatMap((d) => d.placements)
    assert.ok(missing.every((r) => r.status === 'desktop-missing' && !r.movable))
    assert.deepEqual(
      missing.map((r) => r.foundOn),
      [undefined, { display: 'B', displayName: 'Display B', desktop: 1 }, undefined, undefined, undefined],
    )
  })

  it('matches exact URLs before the count fallback and skips claimed IDs across Desktops', () => {
    const a = 'https://a.example/'
    const b = 'https://b.example/'
    const l = layout({
      A: [[{ app: CHROME }, { app: CHROME, url: b }, { app: CHROME, url: b }], [{ app: CHROME }]],
    })
    const result = plan(l, {
      displays: [
        display('A', [
          [win(1, CHROME, { url: b }), win(2, CHROME, { url: a }), win(3, CHROME, { url: b })],
          [win(1, CHROME), win(4, CHROME)],
        ]),
      ],
    })
    assert.deepEqual(
      result.displays[0]!.desktops.map((desk) => desk.placements.map((p) => p.windowId)),
      [[2, 1, 3], [4]],
    )
  })

  it('does not rescan every window for each Placement', () => {
    let lookups = 0
    const windows = Array.from({ length: 128 }, (_, i) => ({
      ...win(i, 'app.example'),
      get app() {
        lookups++
        return `app.w${i}`
      },
    }))
    const placements = windows.map((_, i) => ({ app: `app.w${i}` })).reverse()
    const p = plan(layout({ A: [placements.slice(0, 64), placements.slice(64)] }), {
      displays: [display('A', [windows, []])],
    })
    assert.deepEqual(statuses(p), [[Array(64).fill('ok'), Array(64).fill('misplaced')]])
    assert.ok(lookups <= 10 * windows.length, `inspected 128 windows ${lookups} times`)
  })

  it('tells which Desktop a connected Display shows now and whether it is built in', () => {
    const live = display('A', [[], [], []])
    const p = plan(layout({ A: [[], []], B: [[]] }), {
      displays: [{ ...live, currentSpaceId: live.desktops[2]!.spaceId }],
    })
    assert.equal(p.displays[0]!.builtIn, true)
    assert.equal(p.displays[0]!.currentDesktop, 3)
    assert.equal('currentDesktop' in p.displays[1]!, false)
    assert.equal('builtIn' in p.displays[1]!, false)
  })

  it('lists the other apps open on a Desktop, once each, without its placed or ignored apps', () => {
    const l = { ...layout({ A: [[{ app: SLACK }], []] }), ignore: ['com.apple.ActivityMonitor'] }
    const p = plan(l, {
      displays: [
        display('A', [
          [
            win(1, SLACK),
            win(2, SLACK),
            win(3, NOTION, { appName: 'Notion' }),
            win(4, NOTION),
            win(5, 'com.apple.ActivityMonitor'),
          ],
          [],
        ]),
      ],
    })
    assert.deepEqual(p.displays[0]!.desktops[0]!.others, [{ app: NOTION, name: 'Notion' }])
    assert.equal('others' in p.displays[0]!.desktops[1]!, false)
  })

  it('counts a Misplaced Window among the others of the Desktop it sits on', () => {
    const p = plan(layout({ A: [[{ app: SLACK }], []] }), { displays: [display('A', [[], [win(7, SLACK)]])] })
    assert.equal(p.displays[0]!.desktops[0]!.placements[0]!.status, 'misplaced')
    assert.deepEqual(p.displays[0]!.desktops[1]!.others, [{ app: SLACK, name: 'slackmacgap' }])
  })

  it('passes on where a connected Display sits in the arrangement', () => {
    const frame = { x: -200, y: -1440, width: 2560, height: 1440 }
    const p = plan(layout({ A: [[]], B: [[]] }), {
      displays: [{ ...display('A', [[]]), frame }, display('B', [[]])],
    })
    assert.deepEqual(p.displays[0]!.frame, frame)
    assert.equal('frame' in p.displays[1]!, false)
  })

  it('leaves currentDesktop out while a full-screen Space is showing', () => {
    const p = plan(layout({ A: [[]] }), { displays: [{ ...display('A', [[]]), currentSpaceId: 999 }] })
    assert.equal('currentDesktop' in p.displays[0]!, false)
  })

  it('is ok when the app has a window on the target Desktop, open when it has none anywhere', () => {
    const p = plan(layout({ A: [[{ app: SLACK }], [{ app: NOTION }]] }), {
      displays: [display('A', [[win(1, SLACK)], []])],
    })
    assert.deepEqual(statuses(p), [[['ok'], ['open']]])
    assert.equal(p.displays[0]!.desktops[0]!.placements[0]!.windowId, 1)
    assert.equal(p.displays[0]!.desktops[1]!.spaceId, 'A'.charCodeAt(0) * 10 + 1)
  })

  it('marks a Placement misplaced when its app has an unclaimed window on another Desktop', () => {
    const p = plan(layout({ A: [[{ app: SLACK }], []] }), {
      displays: [display('A', [[], [win(7, SLACK)]]), display('B', [[]])],
    })
    const slack = p.displays[0]!.desktops[0]!.placements[0]!
    assert.equal(slack.status, 'misplaced')
    assert.equal(slack.windowId, 7)
    assert.deepEqual(slack.foundOn, { display: 'A', displayName: 'Display A', desktop: 2 })
    assert.equal(slack.movable, true, 'its app has no other window, so Apply can move it')
  })

  it('does not mark a Misplaced Window movable when its app has another window anywhere', () => {
    const p = plan(layout({ A: [[{ app: SLACK }], []] }), {
      displays: [display('A', [[], [win(7, SLACK)]]), display('B', [[win(8, SLACK)]])],
    })
    const slack = p.displays[0]!.desktops[0]!.placements[0]!
    assert.equal(slack.status, 'misplaced')
    assert.equal(slack.movable, undefined)
  })

  it('asks for a window by hand when every window of the app is claimed, and opens an app with none', () => {
    const TERMINAL = 'com.apple.Terminal'
    const p = plan(layout({ A: [[{ app: TERMINAL }], [{ app: NOTION }], [{ app: TERMINAL }]] }), {
      displays: [display('A', [[win(1, TERMINAL)], [], []])],
    })
    assert.deepEqual(statuses(p), [[['ok'], ['open'], ['needs-new-window']]])
    const third = p.displays[0]!.desktops[2]!.placements[0]!
    assert.equal('windowId' in third, false)
    assert.equal('foundOn' in third, false)
  })

  it('always opens an unmatched Placement with a URL, even when the app has windows elsewhere', () => {
    const p = plan(layout({ A: [[{ app: CHROME, url: 'https://a.example/' }], []] }), {
      displays: [display('A', [[], [win(3, CHROME, { url: 'https://a.example/' })]])],
    })
    assert.deepEqual(statuses(p), [[['open'], []]])
  })

  it('matches several Placements of one app on one Desktop by count', () => {
    const p = plan(layout({ A: [[{ app: SLACK }, { app: SLACK }, { app: SLACK }]] }), {
      displays: [display('A', [[win(1, SLACK), win(2, SLACK)]])],
    })
    assert.deepEqual(statuses(p), [[['ok', 'ok', 'needs-new-window']]])
    assert.deepEqual(
      p.displays[0]!.desktops[0]!.placements.map((x) => x.windowId),
      [1, 2, undefined],
    )
  })

  it('never counts one window for two Placements', () => {
    // The Slack window on Desktop 1 satisfies Desktop 1; it cannot also be Desktop 2's Misplaced Window.
    const onOwn = plan(layout({ A: [[{ app: SLACK }], [{ app: SLACK }]] }), {
      displays: [display('A', [[win(1, SLACK)], []])],
    })
    assert.deepEqual(statuses(onOwn), [[['ok'], ['needs-new-window']]])
    // One stray window serves only the first unmatched Placement.
    const stray = plan(layout({ A: [[{ app: SLACK }], [{ app: SLACK }], []] }), {
      displays: [display('A', [[], [], [win(9, SLACK)]])],
    })
    assert.deepEqual(statuses(stray), [[['misplaced'], ['needs-new-window'], []]])
  })

  it('handles two Chrome windows across two Displays, preferring the window with the same URL', () => {
    const l = layout({
      A: [[{ app: CHROME, url: 'https://x.example/' }]],
      B: [[], [{ app: CHROME, url: 'https://y.example/' }]],
    })
    const both = plan(l, {
      displays: [
        display('A', [[win(1, CHROME, { url: 'https://x.example/' })]]),
        display('B', [[], [win(2, CHROME, { url: 'https://y.example/' })]]),
      ],
    })
    assert.deepEqual(statuses(both), [[['ok']], [[], ['ok']]])
    assert.equal(both.displays[1]!.desktops[1]!.placements[0]!.windowId, 2)

    // Both windows on Display A: A takes the matching one; B's Placement has a URL, so it is opened anew.
    const onA = plan(l, {
      displays: [
        display('A', [
          [win(5, CHROME, { url: 'https://y.example/' }), win(6, CHROME, { url: 'https://x.example/' })],
        ]),
        display('B', [[], []]),
      ],
    })
    assert.deepEqual(statuses(onA), [[['ok']], [[], ['open']]])
    assert.equal(onA.displays[0]!.desktops[0]!.placements[0]!.windowId, 6)
  })

  it('opens a new window for a browser Placement without URL instead of calling its other windows misplaced', () => {
    const l = layout({ A: [[{ app: CHROME }]], B: [[], [{ app: CHROME }]] })
    const p = plan(l, {
      displays: [display('A', [[win(1, CHROME)]]), display('B', [[], []])],
    })
    assert.deepEqual(statuses(p), [[['ok']], [[], ['open']]])
  })

  it('treats Arc as a plain app: its window on another Desktop is misplaced', () => {
    const ARC = 'company.thebrowser.Browser'
    const p = plan(layout({ A: [[{ app: ARC }], []] }), { displays: [display('A', [[], [win(3, ARC)]])] })
    assert.deepEqual(statuses(p), [[['misplaced'], []]])
  })

  it('counts any window of the app for a URL Placement when no URL matches', () => {
    const p = plan(layout({ A: [[{ app: CHROME, url: 'https://x.example/' }]] }), {
      displays: [display('A', [[win(4, CHROME, { url: 'https://other.example/' })]])],
    })
    assert.deepEqual(statuses(p), [[['ok']]])
  })

  it('skips every Placement of a Display that is not connected, matched by UUID not name', () => {
    const p = plan(layout({ A: [[{ app: SLACK }]], GONE: [[{ app: NOTION }], [{ app: SLACK }]] }), {
      displays: [{ ...display('A', [[win(1, SLACK)]]), name: 'Renamed' }],
    })
    assert.deepEqual(statuses(p), [[['ok']], [['display-missing'], ['display-missing']]])
    assert.equal(p.displays[1]!.connected, false)
    assert.equal(p.displays[1]!.desktopsFound, 0)
    assert.equal(p.displays[1]!.desktops[0]!.spaceId, undefined)
  })

  it('marks Placements on Desktops the Display does not have as desktop-missing', () => {
    const p = plan(layout({ A: [[{ app: SLACK }], [{ app: NOTION }], [{ app: CHROME }]] }), {
      displays: [display('A', [[], [win(2, CHROME)]])],
    })
    assert.deepEqual(statuses(p), [[['open'], ['open'], ['desktop-missing']]])
    assert.equal(p.displays[0]!.desktopsFound, 2)
    assert.deepEqual(
      p.displays[0]!.desktops.map((d) => d.index),
      [1, 2, 3],
    )
  })
})

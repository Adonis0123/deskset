import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deskWindows, type RawWindow } from './desk-windows.ts'
import { plan } from './plan.ts'
import type { Layout } from './types.ts'

const CHROME = 'com.google.Chrome'
const CHAT = 'com.example.chat'

type Facts = NonNullable<RawWindow['facts']>
type Box = [x: number, y: number, width: number, height: number]

function raw(id: number, app: string, box: Box, orderedIn: boolean, facts?: Partial<Facts>): RawWindow {
  const [x, y, width, height] = box
  return {
    id,
    app,
    appName: app,
    title: '',
    frame: { x, y, width, height },
    orderedIn,
    ...(facts ? { facts: { parent: 0, document: true, putAway: false, ...facts } } : {}),
  }
}

const desk = (...desktops: RawWindow[][]) =>
  deskWindows({
    displays: [
      {
        uuid: 'A',
        name: 'A',
        builtIn: true,
        currentSpaceId: 1,
        desktops: desktops.map((windows, i) => ({ spaceId: i + 1, windows })),
      },
    ],
  })
const ids = (...desktops: RawWindow[][]) =>
  desk(...desktops).displays[0]!.desktops.map((d) => d.windows.map((w) => w.id))

// Frames and facts as WindowServer reported them on 2026-12-28 (docs/verification/2026-12-28-window-facts.md).
const FULL: Box = [0, 33, 1512, 949]
const popup = { document: false }

describe('deskWindows', () => {
  it('counts every normal browser window, also ones inside a larger window', () => {
    const windows = [
      raw(1, CHROME, [244, 96, 1024, 822], true, {}),
      raw(2, CHROME, FULL, true, {}),
      raw(3, CHROME, [207, 18, 725, 89], false, popup),
      raw(4, CHROME, FULL, true, {}),
      raw(5, CHROME, [54, 33, 1440, 949], true, {}),
    ]
    assert.deepEqual(ids(windows), [[1, 2, 4, 5]])
  })

  it('does not let a popup left behind on another Desktop satisfy a Placement', () => {
    const state = desk(
      [raw(1, CHROME, FULL, true, {})],
      [raw(2, CHROME, [29, -1016, 1224, 89], false, popup)],
    )
    const layout: Layout = {
      schemaVersion: 1,
      displays: [
        {
          uuid: 'A',
          name: 'A',
          desktops: [{ placements: [{ app: CHROME }] }, { placements: [{ app: CHROME }] }],
        },
      ],
      ignore: [],
    }
    const statuses = plan(layout, state).displays[0]!.desktops.map((d) => d.placements[0]!.status)
    assert.deepEqual(statuses, ['ok', 'open'])
  })

  it('leaves out closed windows an app keeps, and keeps minimized ones and those of a hidden app', () => {
    const box: Box = [48, 82, 1378, 844]
    assert.deepEqual(ids([raw(1, CHAT, box, false, {}), raw(2, CHAT, box, false, { putAway: true })]), [[2]])
  })

  it('leaves out a window attached to a listed window, but keeps one whose parent is not listed', () => {
    const windows = [
      raw(1, CHAT, [68, 59, 1444, 923], true, {}),
      raw(2, CHAT, [68, 59, 1444, 923], true, { parent: 1 }),
      raw(3, CHAT, [900, 500, 1000, 700], true, { parent: 99 }),
    ]
    assert.deepEqual(ids(windows), [[1, 3]])
  })

  it('keeps a shown window whose parent is closed, so its Desktop is not taken for empty', () => {
    const windows = [
      raw(1, CHAT, [68, 59, 1444, 923], false, {}),
      raw(2, CHAT, [100, 100, 600, 400], true, { parent: 1 }),
    ]
    assert.deepEqual(ids(windows), [[2]])
  })

  it('never takes a Desktop with a shown window for empty', () => {
    // A fixed pseudo-random sequence: every mix of sizes, parents and tags must leave at least one window.
    let seed = 7
    const next = (n: number) => {
      seed = (seed * 48271) % 2147483647
      return seed % n
    }
    for (let round = 0; round < 5000; round++) {
      const desktops = [0, 1].map((d) =>
        Array.from({ length: 1 + next(4) }, (_, i) => {
          const id = d * 10 + i + 1
          return raw(id, CHAT, [next(3) * 50, next(3) * 50, 200 + next(4) * 200, 200], next(2) === 0, {
            // Only to an earlier window: WindowServer has no parent cycles.
            parent: next(id),
            document: next(2) === 0,
            putAway: next(3) === 0,
          })
        }),
      )
      for (const [i, counted] of ids(...desktops).entries())
        if (desktops[i]!.some((w) => w.orderedIn)) assert.ok(counted.length > 0, JSON.stringify(desktops[i]))
    }
  })

  it('keeps a shown window without the document tag unless it lies inside a larger one of its app', () => {
    const windows = [
      raw(1, CHAT, [0, 0, 1000, 800], true, {}),
      raw(2, CHAT, [100, 100, 400, 200], true, popup),
      raw(3, CHAT, [900, 700, 400, 200], true, popup),
    ]
    assert.deepEqual(ids(windows), [[1, 3]])
  })

  it('falls back to the geometry rule without facts, also for hidden popups on another Desktop', () => {
    assert.deepEqual(
      ids(
        [raw(1, CHROME, FULL, true), raw(2, CHROME, [207, 40, 725, 89], true), raw(3, CHAT, FULL, false)],
        [raw(4, CHROME, [153, 58, 882, 89], false)],
      ),
      [[1, 3], []],
    )
  })

  it('without facts, compares a hidden popup with its window in a full-screen Space', () => {
    const state = deskWindows({
      displays: [
        {
          uuid: 'A',
          name: 'A',
          builtIn: true,
          currentSpaceId: 9,
          desktops: [{ spaceId: 1, windows: [raw(2, CHROME, [153, 58, 882, 89], false)] }],
        },
      ],
      elsewhere: [raw(1, CHROME, FULL, true)],
    })
    assert.deepEqual(state, {
      displays: [
        {
          uuid: 'A',
          name: 'A',
          builtIn: true,
          currentSpaceId: 9,
          desktops: [{ spaceId: 1, windows: [] }],
        },
      ],
    })
  })

  it('counts a minimized popup-like window even when a larger one is on another Desktop', () => {
    const small = raw(1, CHAT, [100, 100, 400, 200], false, { document: false, putAway: true })
    assert.deepEqual(ids([small], [raw(2, CHAT, FULL, true, {})]), [[1], [2]])
  })

  it('prints no raw facts into the desk state', () => {
    assert.deepEqual(desk([raw(1, CHAT, FULL, true, {})]).displays[0]!.desktops[0]!.windows, [
      { id: 1, app: CHAT, appName: CHAT, title: '' },
    ])
  })
})

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { win } from '../testing/fake-desk.ts'
import { UserError } from './errors.ts'
import { diff, findDisplay, forgetDisplay, mergeSnapshot, snapshot } from './snapshot.ts'
import type { DeskState, Layout } from './types.ts'

const state: DeskState = {
  displays: [
    {
      uuid: 'BUILTIN',
      name: 'Built-in Retina Display',
      builtIn: true,
      currentSpaceId: 1,
      desktops: [
        {
          spaceId: 1,
          windows: [
            win(1, 'com.google.Chrome', { appName: 'Google Chrome', url: 'https://a.example/' }),
            win(2, 'com.google.Chrome', { appName: 'Google Chrome' }),
            win(3, 'com.tinyspeck.slackmacgap', { appName: 'Slack' }),
            win(4, 'com.tinyspeck.slackmacgap', { appName: 'Slack' }),
            win(5, 'com.apple.ActivityMonitor', { appName: 'Activity Monitor' }),
          ],
        },
        {
          spaceId: 2,
          windows: [win(6, 'company.thebrowser.Browser', { appName: 'Arc', url: 'https://b.example/' })],
        },
      ],
    },
    {
      uuid: 'LG',
      name: 'LG UltraFine',
      builtIn: false,
      currentSpaceId: 7,
      desktops: [{ spaceId: 7, windows: [win(8, 'com.tinyspeck.slackmacgap', { appName: 'Slack' })] }],
    },
  ],
}

describe('snapshot', () => {
  it('writes one Placement per app per Desktop, one per browser window, and skips ignored apps', () => {
    const layout = snapshot(state, ['com.apple.ActivityMonitor'])
    assert.deepEqual(layout, {
      schemaVersion: 1,
      displays: [
        {
          uuid: 'BUILTIN',
          name: 'Built-in Retina Display',
          desktops: [
            {
              placements: [
                { app: 'com.google.Chrome', name: 'Google Chrome', url: 'https://a.example/' },
                { app: 'com.google.Chrome', name: 'Google Chrome' },
                { app: 'com.tinyspeck.slackmacgap', name: 'Slack' },
              ],
            },
            // Arc is not a browser to deskset (spec §2): one Placement per Desktop, no URL.
            { placements: [{ app: 'company.thebrowser.Browser', name: 'Arc' }] },
          ],
        },
        {
          uuid: 'LG',
          name: 'LG UltraFine',
          desktops: [{ placements: [{ app: 'com.tinyspeck.slackmacgap', name: 'Slack' }] }],
        },
      ],
      ignore: ['com.apple.ActivityMonitor'],
    })
  })
})

describe('diff', () => {
  const base = snapshot(state, ['com.apple.ActivityMonitor'])

  it('is empty for the same placements, ignoring Placement names and order of identical entries', () => {
    const copy: Layout = structuredClone(base)
    copy.displays[0]!.desktops[0]!.placements[2]!.name = 'Slack (renamed)'
    assert.deepEqual(diff(base, copy), [])
  })

  it('lists added and removed Placements per Desktop', () => {
    const next: Layout = structuredClone(base)
    next.displays[0]!.desktops[0]!.placements.splice(2, 1)
    next.displays[1]!.desktops[0]!.placements.push({ app: 'notion.id', name: 'Notion' })
    assert.deepEqual(diff(base, next), [
      '- Built-in Retina Display · Desktop 1: Slack',
      '+ LG UltraFine · Desktop 1: Notion',
    ])
  })

  it('reports Desktop count changes, renamed Displays, and Displays added or removed', () => {
    const next: Layout = structuredClone(base)
    next.displays[0]!.desktops.push({ placements: [] })
    next.displays[0]!.name = 'Built-in'
    next.displays.splice(1, 1)
    next.displays.push({
      uuid: 'DELL',
      name: 'Dell',
      desktops: [{ placements: [{ app: 'com.apple.Safari' }] }],
    })
    assert.deepEqual(diff(base, next), [
      '- Display LG UltraFine (LG) with 1 Desktop',
      '~ Display Built-in Retina Display renamed to Built-in',
      '~ Built-in: 2 Desktops → 3 Desktops',
      '+ Display Dell (DELL) with 1 Desktop',
      '+ Dell · Desktop 1: com.apple.Safari',
    ])
  })

  it('shows a browser URL by its host', () => {
    const next: Layout = structuredClone(base)
    next.displays[0]!.desktops[0]!.placements[0]!.url = 'https://c.example/path'
    assert.deepEqual(diff(base, next), [
      '- Built-in Retina Display · Desktop 1: Google Chrome a.example',
      '+ Built-in Retina Display · Desktop 1: Google Chrome c.example',
    ])
  })
})

describe('diff labels', () => {
  it('shows a Placement path, so losing it is visible', () => {
    const before: Layout = {
      schemaVersion: 1,
      displays: [
        { uuid: 'A', name: 'Studio', desktops: [{ placements: [{ app: 'x', name: 'Code', path: '~/p' }] }] },
      ],
      ignore: [],
    }
    const after: Layout = {
      ...before,
      displays: [{ uuid: 'A', name: 'Studio', desktops: [{ placements: [{ app: 'x', name: 'Code' }] }] }],
    }
    assert.deepEqual(diff(before, after), ['- Studio · Desktop 1: Code ~/p', '+ Studio · Desktop 1: Code'])
  })
})

describe('mergeSnapshot', () => {
  // The Layout knows the built-in screen and a Display that is not connected now; LG is new.
  const old: Layout = {
    schemaVersion: 1,
    displays: [
      { uuid: 'BUILTIN', name: 'Built-in Retina Display', desktops: [{ placements: [] }] },
      {
        uuid: 'AWAY',
        name: 'Studio Monitor',
        desktops: [{ placements: [{ app: 'com.microsoft.VSCode', path: '~/p' }] }],
      },
    ],
    ignore: [],
  }
  const fresh = snapshot(state, [])

  it('rewrites every connected Display and keeps the ones not connected', () => {
    const next = mergeSnapshot(old, state, [], { kind: 'all' })
    assert.deepEqual(
      next.displays.map((d) => d.uuid),
      ['BUILTIN', 'AWAY', 'LG'],
    )
    assert.deepEqual(next.displays[0], fresh.displays[0])
    assert.deepEqual(next.displays[1], old.displays[1])
  })

  it('adds only the New Displays and leaves the known ones as they are', () => {
    const next = mergeSnapshot(old, state, [], { kind: 'new' })
    assert.deepEqual(next.displays, [old.displays[0], old.displays[1], fresh.displays[1]])
  })

  it('rewrites one Display by UUID', () => {
    const next = mergeSnapshot(old, state, [], { kind: 'display', uuid: 'BUILTIN' })
    assert.deepEqual(next.displays, [fresh.displays[0], old.displays[1]])
  })

  it('writes the connected Displays when there is no layout yet', () => {
    assert.deepEqual(mergeSnapshot(undefined, state, [], { kind: 'all' }).displays, fresh.displays)
  })

  it('forgets one Display', () => {
    assert.deepEqual(
      forgetDisplay(old, 'AWAY').displays.map((d) => d.uuid),
      ['BUILTIN'],
    )
  })
})

describe('findDisplay', () => {
  const twins = [
    { uuid: 'U1', name: 'Office Monitor' },
    { uuid: 'U2', name: 'Office Monitor' },
    { uuid: 'U3', name: 'Built-in Retina Display' },
  ]

  it('finds a Display by UUID or by its name, ignoring case', () => {
    assert.equal(findDisplay(twins, 'u2', 'is connected').uuid, 'U2')
    assert.equal(findDisplay(twins, 'built-in retina display', 'is connected').uuid, 'U3')
  })

  it('refuses a name two Displays share and lists their UUIDs', () => {
    assert.throws(
      () => findDisplay(twins, 'Office Monitor', 'is connected'),
      (e: unknown) =>
        e instanceof UserError && e.code === 'display-ambiguous' && /U1.*U2.*pass the UUID/.test(e.message),
    )
  })

  it('lists the Displays it knows when nothing matches', () => {
    assert.throws(
      () => findDisplay(twins, 'Dell', 'is connected'),
      (e: unknown) =>
        e instanceof UserError &&
        e.code === 'display-not-found' &&
        /use one of: Office Monitor \(U1\)/.test(e.message),
    )
  })
})

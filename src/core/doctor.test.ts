import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  FakeDesk,
  type FakeDisplay,
  fakeClock,
  fakeDefaults,
  fakeHammerspoon,
  fakeInstall,
} from '../testing/fake-desk.ts'
import { waitForReady } from './at-login.ts'
import { type DoctorInput, fixableFindings, runDoctor } from './doctor.ts'
import { UserError } from './errors.ts'
import type { LayoutRead } from './layout.ts'
import { DOCK_SETTINGS, disableDockSettings, readDockSetting } from './settings.ts'
import type { Layout } from './types.ts'

const layout: Layout = {
  schemaVersion: 1,
  displays: [
    { uuid: 'A', name: 'Built-in', desktops: [{ placements: [] }, { placements: [] }] },
    { uuid: 'B', name: 'Studio', desktops: [{ placements: [] }, { placements: [] }, { placements: [] }] },
  ],
  ignore: [],
}

const disp = (uuid: string, n: number): FakeDisplay => ({
  uuid,
  desktops: Array.from({ length: n }, (_, i) => ({ spaceId: uuid.charCodeAt(0) * 10 + i, windows: [] })),
})

function input(over: Partial<DoctorInput> = {}): DoctorInput {
  const desk = new FakeDesk([disp('A', 2), disp('B', 3)])
  return {
    layout: { status: 'ok', path: '/cfg/layout.json', layout },
    hammerspoon: fakeHammerspoon(),
    install: fakeInstall(),
    readState: () => desk.readState(),
    dockSetting: async () => false,
    ...over,
  }
}

const ids = (findings: { id: string; level: string }[]) => findings.map((f) => `${f.level} ${f.id}`)

describe('doctor', () => {
  it('reports ok for a healthy desk', async () => {
    const r = await runDoctor(input())
    assert.equal(r.status, 'ok')
    assert.deepEqual(ids(r.findings), [
      'ok hammerspoon',
      'ok layout',
      'ok display.A',
      'ok display.B',
      'ok settings.mru-spaces',
      'ok install.init-lua',
      'ok install.launch-agent',
    ])
  })

  it('stops at the first Hammerspoon problem and skips the Display checks', async () => {
    for (const [over, id] of [
      [{ installed: false }, 'hammerspoon.installed'],
      [{ running: false }, 'hammerspoon.running'],
      [{ ipc: false }, 'hammerspoon.ipc'],
      [{ accessibility: false }, 'hammerspoon.accessibility'],
    ] as const) {
      const r = await runDoctor(input({ hammerspoon: fakeHammerspoon(over) }))
      assert.equal(r.status, 'fail')
      const hs = r.findings.filter((f) => f.id.startsWith('hammerspoon'))
      assert.deepEqual(ids(hs), [`fail ${id}`])
      assert.ok(hs[0]!.fix, 'says what to do')
      assert.equal(
        r.findings.some((f) => f.id.startsWith('display')),
        false,
      )
    }
  })

  it('warns about a missing layout and fails an invalid one', async () => {
    const missing: LayoutRead = { status: 'missing', path: '/cfg/layout.json' }
    const r1 = await runDoctor(input({ layout: missing }))
    assert.equal(r1.status, 'warn')
    assert.match(r1.findings.find((f) => f.id === 'layout')!.fix!, /deskset snapshot/)
    const invalid: LayoutRead = { status: 'invalid', path: '/cfg/layout.json', errors: ['displays: bad'] }
    const r2 = await runDoctor(input({ layout: invalid }))
    assert.equal(r2.status, 'fail')
    assert.match(r2.findings.find((f) => f.id === 'layout')!.message, /displays: bad/)
  })

  it('warns when a Display is not connected or has too few Desktops', async () => {
    const desk = new FakeDesk([disp('B', 2)])
    const r = await runDoctor(input({ readState: () => desk.readState() }))
    assert.equal(r.status, 'warn')
    const a = r.findings.find((f) => f.id === 'display.A')!
    assert.equal(a.level, 'warn')
    assert.match(a.message, /Built-in \(A\) is not connected/)
    const b = r.findings.find((f) => f.id === 'display.B.desktops')!
    assert.equal(b.level, 'warn')
    assert.equal(b.message, 'Display Studio has 2 Desktops, the layout needs 3')
    assert.match(b.fix!, /add 1 in Mission Control/)
  })

  it('fails while a Mission Control setting is on and marks each fixable', async () => {
    const r = await runDoctor(input({ dockSetting: async () => true }))
    assert.equal(r.status, 'fail')
    const f = r.findings.find((x) => x.id === 'settings.mru-spaces')!
    assert.equal(f.level, 'fail')
    assert.equal(f.fixable, true)
    assert.match(f.fix!, /deskset doctor --fix --yes/)
    assert.deepEqual(
      fixableFindings(r).map((x) => x.id),
      ['settings.mru-spaces'],
    )
  })

  it('warns about init.lua and the LaunchAgent when they are missing, outdated or not deskset’s', async () => {
    const r = await runDoctor(input({ install: fakeInstall('unmarked', 'missing') }))
    assert.equal(r.status, 'warn')
    const lua = r.findings.find((f) => f.id === 'install.init-lua')!
    assert.equal(lua.level, 'warn')
    assert.match(lua.message, /not written by deskset/)
    assert.equal(r.findings.find((f) => f.id === 'install.launch-agent')!.fix, 'run `deskset install`')
    const old = await runDoctor(input({ install: fakeInstall('outdated', 'installed') }))
    assert.match(old.findings.find((f) => f.id === 'install.init-lua')!.fix!, /update it/)
  })
})

describe('Mission Control settings', () => {
  const mru = DOCK_SETTINGS[0]!
  const other = { ...mru, key: 'other-key' }

  it('treats an absent key as on and reads 0 as off', async () => {
    assert.equal(await readDockSetting(fakeDefaults(undefined), mru), true)
    assert.equal(await readDockSetting(fakeDefaults(true), mru), true)
    assert.equal(await readDockSetting(fakeDefaults(false), mru), false)
  })

  it('writes false for each setting and then restarts the Dock once', async () => {
    const run = fakeDefaults(undefined)
    await disableDockSettings(run, [mru, other])
    assert.equal(run.value('mru-spaces'), false)
    assert.equal(run.value('other-key'), false)
    assert.deepEqual(run.calls, [
      'defaults write com.apple.dock mru-spaces -bool false',
      'defaults write com.apple.dock other-key -bool false',
      'killall Dock',
    ])
  })

  it('does nothing when no setting needs fixing', async () => {
    const run = fakeDefaults(undefined)
    await disableDockSettings(run, [])
    assert.deepEqual(run.calls, [])
  })

  it('says what to run by hand when the write fails', async () => {
    const run = async () => ({ code: 1, stdout: '', stderr: 'denied' })
    await assert.rejects(
      disableDockSettings(run, [mru]),
      /denied; run `defaults write .* && killall Dock` by hand/,
    )
  })
})

describe('waitForReady (apply --at-login)', () => {
  const timings = { hammerspoonMs: 3000, displaysMs: 2000, pollMs: 500 }

  it('returns at once when Hammerspoon answers and every Display is there', async () => {
    const clock = fakeClock()
    const desk = new FakeDesk([disp('A', 2), disp('B', 3)])
    const r = await waitForReady(layout, fakeHammerspoon(), () => desk.readState(), clock, timings)
    assert.deepEqual(r.missingDisplays, [])
    assert.equal(clock.slept, 0)
  })

  it('waits for Hammerspoon, then gives up with an error that says what to do', async () => {
    const clock = fakeClock()
    const desk = new FakeDesk([disp('A', 2), disp('B', 3)])
    await assert.rejects(
      waitForReady(layout, fakeHammerspoon({ ipc: false }), () => desk.readState(), clock, timings),
      (err: unknown) =>
        err instanceof UserError && /did not answer within 3 s; open Hammerspoon/.test(err.message),
    )
    assert.equal(clock.slept, 3000)
  })

  it('waits for a missing Display at most displaysMs, then reports it and carries on', async () => {
    const clock = fakeClock()
    const desk = new FakeDesk([disp('A', 2)])
    const r = await waitForReady(layout, fakeHammerspoon(), () => desk.readState(), clock, timings)
    assert.deepEqual(r.missingDisplays, ['B'])
    assert.equal(clock.slept, 2000)
  })

  it('stops waiting as soon as the Display appears', async () => {
    const clock = fakeClock()
    const late = new FakeDesk([disp('A', 2), disp('B', 3)])
    const early = new FakeDesk([disp('A', 2)])
    const r = await waitForReady(
      layout,
      fakeHammerspoon(),
      () => (clock.now() >= 1000 ? late : early).readState(),
      clock,
      timings,
    )
    assert.deepEqual(r.missingDisplays, [])
    assert.equal(clock.slept, 1000)
  })
})

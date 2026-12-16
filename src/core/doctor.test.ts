import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { disableDockSettings, readDockSetting } from '../macos/dock-settings.ts'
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
import { DOCK_SETTINGS, settingsFixes } from './settings.ts'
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

it('does not advise enabling login when the login plugin is off', async () => {
  const report = await runDoctor(input({ atLogin: false, hammerspoon: fakeHammerspoon({ running: false }) }))
  assert.equal(report.findings.find((f) => f.id === 'hammerspoon.running')?.fix, 'open Hammerspoon')
  assert.ok(!report.findings.some((f) => f.id === 'install.launch-agent'))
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

  it('stops at the first Hammerspoon problem but still checks the Displays', async () => {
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
      assert.deepEqual(
        r.findings.filter((f) => f.id.startsWith('display')).map((f) => f.id),
        ['display.A', 'display.B'],
      )
    }
  })

  it('turns a Hammerspoon or install probe that throws into a Finding instead of failing', async () => {
    const boom = async (): Promise<never> => {
      throw new Error('hs timed out')
    }
    const ax = await runDoctor(input({ hammerspoon: { ...fakeHammerspoon(), accessibility: boom } }))
    const f = ax.findings.find((x) => x.id === 'hammerspoon.accessibility')!
    assert.equal(f.level, 'fail')
    assert.match(f.message, /could not check .*Accessibility.*hs timed out/)
    assert.match(f.fix!, /Privacy & Security > Accessibility/)
    const ipc = await runDoctor(input({ hammerspoon: { ...fakeHammerspoon(), ipc: boom } }))
    assert.match(ipc.findings.find((x) => x.id === 'hammerspoon.ipc')!.message, /hs timed out/)

    const inst = await runDoctor(input({ install: { ...fakeInstall(), launchAgent: boom } }))
    const la = inst.findings.find((x) => x.id === 'install.launch-agent')!
    assert.equal(la.level, 'warn')
    assert.match(la.message, /could not check the login LaunchAgent: hs timed out/)
    assert.match(la.fix!, /deskset install/)
    assert.equal(inst.findings.find((x) => x.id === 'install.init-lua')!.level, 'ok')
  })

  it('warns with the next step when a Mission Control setting cannot be read', async () => {
    const run = async () => ({ code: -1, stdout: '', stderr: 'timed out after 30 s' })
    const r = await runDoctor(input({ dockSetting: (s) => readDockSetting(run, s) }))
    const f = r.findings.find((x) => x.id === 'settings.mru-spaces')!
    assert.equal(f.level, 'warn')
    assert.match(f.message, /could not read .*mru-spaces.*timed out after 30 s/)
    assert.match(f.fix!, /System Settings > Desktop & Dock > Mission Control/)
    assert.equal(f.fixable, undefined)
  })

  it('warns about a missing layout and fails an invalid one', async () => {
    const missing: LayoutRead = { status: 'missing', path: '/cfg/layout.json' }
    const r1 = await runDoctor(input({ layout: missing }))
    assert.equal(r1.status, 'warn')
    assert.match(r1.findings.find((f) => f.id === 'layout')!.fix!, /deskset snapshot/)
    const invalid: LayoutRead = { status: 'invalid', path: '/cfg/layout.json', errors: ['displays: bad'] }
    const r2 = await runDoctor(input({ layout: invalid }))
    assert.equal(r2.status, 'fail')
    const bad = r2.findings.find((f) => f.id === 'layout')!
    assert.equal(bad.message, '/cfg/layout.json is not a valid layout:\n  displays: bad')
    assert.match(bad.fix!, /deskset snapshot/)
  })

  it('reports a Display that is not connected as ok and warns when one has too few Desktops', async () => {
    const desk = new FakeDesk([disp('B', 2)])
    const r = await runDoctor(input({ readState: () => desk.readState() }))
    assert.equal(r.status, 'warn')
    const a = r.findings.find((f) => f.id === 'display.A')!
    assert.equal(a.level, 'ok')
    assert.equal(
      a.message,
      'Display Built-in is not connected; its 2 Desktops wait in the layout until it is',
    )
    assert.match(a.fix!, /deskset forget --display A/)
    const b = r.findings.find((f) => f.id === 'display.B.desktops')!
    assert.equal(b.level, 'warn')
    assert.equal(b.message, 'Display Studio has 2 Desktops, the layout needs 3')
    assert.match(b.fix!, /deskset apply/)
  })

  it('warns when a Display has more Desktops than the layout', async () => {
    const desk = new FakeDesk([disp('A', 3), disp('B', 3)])
    const r = await runDoctor(input({ readState: () => desk.readState() }))
    const a = r.findings.find((f) => f.id === 'display.A.desktops')!
    assert.equal(a.level, 'warn')
    assert.equal(a.message, 'Display Built-in has 3 Desktops, the layout needs 2')
    assert.match(a.fix!, /removes the extra Desktops at the end while they are empty/)
  })

  it('warns about a connected Display the layout does not name, with the command that adds it', async () => {
    const desk = new FakeDesk([disp('A', 2), disp('B', 3), { ...disp('C', 1), name: 'Office Monitor' }])
    const r = await runDoctor(input({ readState: () => desk.readState() }))
    const c = r.findings.find((f) => f.id === 'display.C.new')!
    assert.equal(c.level, 'warn')
    assert.equal(
      c.message,
      'Display Office Monitor is connected but not in the layout; Apply leaves it alone',
    )
    assert.match(c.fix!, /deskset snapshot --display "Office Monitor"/)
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

  it('uses combined Hammerspoon check() in one probe call without running pgrep when healthy', async () => {
    let calls = 0
    const hs = {
      installed: () => true,
      running: () => {
        throw new Error('running() should not be called when check() is provided')
      },
      ipc: async () => {
        throw new Error('ipc should not be called separately')
      },
      accessibility: async () => {
        throw new Error('accessibility should not be called separately')
      },
      check: async () => {
        calls++
        return { running: true, ipc: true, accessibility: true }
      },
    }
    const ok = await runDoctor(input({ hammerspoon: hs }))
    assert.equal(calls, 1)
    assert.equal(ok.findings[0]!.id, 'hammerspoon')
    assert.equal(ok.findings[0]!.level, 'ok')

    const notRunning = await runDoctor(
      input({
        hammerspoon: { ...hs, check: async () => ({ running: false, ipc: false, accessibility: false }) },
      }),
    )
    assert.equal(notRunning.findings[0]!.id, 'hammerspoon.running')

    const noIpc = await runDoctor(
      input({
        hammerspoon: {
          ...hs,
          check: async () => ({ running: true, ipc: false, accessibility: false, error: 'lua syntax error' }),
        },
      }),
    )
    assert.equal(noIpc.findings[0]!.id, 'hammerspoon.ipc')
    assert.match(noIpc.findings[0]!.message, /lua syntax error/)

    const axErr = await runDoctor(
      input({
        hammerspoon: {
          ...hs,
          check: async () => ({ running: true, ipc: true, accessibility: false, error: 'lua boom' }),
        },
      }),
    )
    assert.equal(axErr.findings[0]!.id, 'hammerspoon.accessibility')
    assert.match(axErr.findings[0]!.message, /lua boom/)
  })
})

describe('Mission Control settings', () => {
  const mru = DOCK_SETTINGS[0]!
  const other = { ...mru, id: 'other-key' }

  it('treats an absent key as on and reads 0 as off', async () => {
    assert.equal(await readDockSetting(fakeDefaults(undefined), mru), true)
    assert.equal(await readDockSetting(fakeDefaults(true), mru), true)
    assert.equal(await readDockSetting(fakeDefaults(false), mru), false)
  })

  it('does not read a failed `defaults read` as on', async () => {
    for (const r of [
      { code: -1, stdout: '', stderr: 'timed out after 30 s' },
      { code: 1, stdout: '', stderr: 'some other error' },
    ])
      await assert.rejects(
        readDockSetting(async () => r, mru),
        /defaults read com.apple.dock mru-spaces` failed/,
      )
  })

  it('builds the --fix plan from the fixable Findings', async () => {
    const r = await runDoctor(input({ dockSetting: async () => true }))
    assert.deepEqual(settingsFixes(fixableFindings(r)), {
      ids: ['settings.mru-spaces'],
      change: 'defaults write com.apple.dock mru-spaces -bool false && killall Dock',
    })
    assert.deepEqual(settingsFixes([]).ids, [])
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

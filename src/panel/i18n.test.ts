// Panel text: Chinese implements every English key, and every key the page asks for exists.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MESSAGES } from './i18n.ts'
import { renderPage } from './page.ts'
import { desktopCount, statusChip, summaryParts } from './page-logic.ts'
import { PAGE_SCRIPT } from './page-script.ts'

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('panel i18n', () => {
  it('has the same keys and placeholders in English and Chinese, none empty', () => {
    const en = MESSAGES.en
    const zh = MESSAGES.zh
    assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
    for (const key of Object.keys(en)) {
      assert.ok(en[key]?.trim(), `en ${key} is empty`)
      assert.ok(zh[key]?.trim(), `zh ${key} is empty`)
      assert.deepEqual(placeholders(zh[key]!), placeholders(en[key]!), `placeholders of ${key}`)
    }
  })

  it('defines every key the page script and the page logic use', () => {
    const used = new Set<string>()
    for (const m of PAGE_SCRIPT.matchAll(/\bt(?:n)?\('(\w+(?:\.\w+)+)'/g)) used.add(m[1]!)
    for (const m of renderPage({ basePath: '', token: 't' }).matchAll(/data-i18n="([\w.]+)"/g))
      used.add(m[1]!)
    for (const m of PAGE_SCRIPT.matchAll(/key: '(\w+(?:\.\w+)+)'|tip: '(\w+(?:\.\w+)+)'/g))
      used.add((m[1] ?? m[2])!)
    for (const s of [
      'ok',
      'open',
      'misplaced',
      'display-missing',
      'desktop-missing',
      'needs-new-window',
      'opened',
      'timeout',
      'failed',
    ]) {
      const chip = statusChip({ placement: { app: 'a.b' }, status: s })
      used.add(chip.key)
      used.add(chip.tip)
    }
    used.add(
      statusChip(
        {
          placement: { app: 'a.b' },
          status: 'misplaced',
          foundOn: { display: 'A', displayName: 'A', desktop: 1 },
        },
        'A',
      ).key,
    )
    for (const [c, f, n] of [
      [true, 1, 2],
      [true, 3, 2],
      [true, 1, 1],
      [true, 2, 2],
      [false, 0, 1],
      [false, 0, 2],
    ] as const)
      used.add(desktopCount({ connected: c, desktopsFound: f, desktops: Array(n).fill({}) }).key)
    for (const p of summaryParts({
      ok: 1,
      open: 1,
      misplaced: 1,
      'desktop-missing': 1,
      'display-missing': 1,
      'needs-new-window': 1,
    }))
      used.add(p.key)
    for (const p of summaryParts({ ok: 1, opened: 1, timeout: 1, failed: 1 })) used.add(p.key)
    used.add('sum.allOk')
    for (const prefix of ['doc.fail', 'doc.warn', 'doc.showPassed', 'desk.apps']) {
      used.delete(prefix)
      used.add(`${prefix}.one`).add(`${prefix}.other`)
    }
    for (const k of ['theme.system', 'theme.light', 'theme.dark', 'lvl.ok', 'lvl.warn', 'lvl.fail'])
      used.add(k)
    const missing = [...used].filter((k) => !Object.hasOwn(MESSAGES.en, k))
    assert.deepEqual(missing, [])
  })
})

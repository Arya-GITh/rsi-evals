import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Results } from './types.ts'
import { asymmetryGap, bootDiff, bootMean, exportedSummary } from './stats.ts'
import { DEFAULTS } from '../state/url.ts'
import { PRESETS, activePreset, presetState } from '../state/presets.ts'

const results: Results = JSON.parse(readFileSync(new URL('../test-fixtures/mock-results.json', import.meta.url), 'utf8'))

describe('bootstrap', () => {
  it('brackets the mean and is deterministic', () => {
    const xs = [0.1, 0.2, 0.3, 0.4, 0.5]
    const a = bootMean(xs)!, b = bootMean(xs)!
    expect(a).toEqual(b)
    expect(a.est).toBeCloseTo(0.3)
    expect(a.ci_lo).toBeLessThanOrEqual(0.3)
    expect(a.ci_hi).toBeGreaterThanOrEqual(0.3)
  })
  it('returns null without data', () => {
    expect(bootMean([])).toBeNull()
    expect(bootDiff([1], [])).toBeNull()
  })
})

describe('Q1 estimates', () => {
  it('uses the exported row for default filters and none for raw or narrowed views', () => {
    expect(exportedSummary(results, 'imp1', DEFAULTS)?.focus).toBe('all')
    expect(exportedSummary(results, 'imp1', { ...DEFAULTS, focus: ['math'] })?.focus).toBe('math')
    expect(exportedSummary(results, 'imp1', { ...DEFAULTS, raw: true })).toBeNull()
    expect(exportedSummary(results, 'imp1', { ...DEFAULTS, focus: ['math'], budgets: ['S'] })).toBeNull()
    expect(exportedSummary(results, 'imp1', { ...DEFAULTS, seeds: [1] })).toBeNull()
  })
  it('recomputed point estimate matches the export', () => {
    for (const imp of ['imp1', 'imp2', 'imp3', 'imp4']) {
      const local = asymmetryGap(results.episodes.filter((e) => e.improver === imp), false)!
      expect(local.est).toBeCloseTo(exportedSummary(results, imp, DEFAULTS)!.asymmetry_gap.est, 3)
    }
  })
})

describe('presets', () => {
  it('each preset is recognized as active after applying it', () => {
    for (const p of PRESETS) expect(activePreset(presetState(p, { hidden: ['imp2'], pinned: [] }))).toBe(p.id)
  })
  it('a view that only shares part of a preset is not that preset', () => {
    expect(activePreset({ ...DEFAULTS, focus: ['math'], budgets: ['S'] })).toBeNull()
    expect(activePreset(DEFAULTS)).toBeNull()
  })
})

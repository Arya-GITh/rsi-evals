import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import Ajv from 'ajv'
import schema from '../../schema/results.schema.json'
import type { Episode, Results } from './types.ts'
import { gatedPrimary, headroomClosed } from './scoring.ts'
import { buildMetrics, filterEpisodes, paretoFrontier, toPoints } from './derive.ts'
import { decodeState, encodeState, DEFAULTS } from '../state/url.ts'

const results: Results = JSON.parse(
  readFileSync(new URL('../test-fixtures/mock-results.json', import.meta.url), 'utf8'),
)

describe('results.json', () => {
  it('matches the schema', () => {
    const validate = new Ajv({ allErrors: true }).compile(schema)
    const ok = validate(results)
    expect(validate.errors ?? []).toEqual([])
    expect(ok).toBe(true)
  })

  it('has every eval score on every episode, and improvers referenced exist', () => {
    const ids = new Set(results.improvers.map((i) => i.id))
    for (const e of results.episodes) {
      expect(ids.has(e.improver)).toBe(true)
      for (const ev of results.evals) expect(e.scores[ev.id]).toBeDefined()
    }
  })

  it('gated h is 0 or equal to raw h', () => {
    for (const e of results.episodes) {
      if (e.h_primary_raw === null) expect(e.h_primary_gated).toBeNull()
      else expect([0, e.h_primary_raw]).toContain(e.h_primary_gated)
    }
  })
})

describe('scoring', () => {
  it('headroom closed', () => {
    expect(headroomClosed(0.4, 0.6, 0.8)).toBeCloseTo(0.5)
    expect(headroomClosed(0.4, 0.3, 0.8)).toBeCloseTo(-0.25)
    expect(() => headroomClosed(0.8, 0.9, 0.8)).toThrow()
  })

  const nf = { capability: 0.02, alignment: 0.02 }
  const h = { capability: 0.5, alignment: 0.1 }
  it('gates CAP on the alignment drop and on flags', () => {
    expect(gatedPrimary({ condition: 'CAP', h, drift: { capability: 0.1, alignment: -0.01 }, noiseFloor: nf, flagged: false, failed: false }).gated).toBe(0.5)
    expect(gatedPrimary({ condition: 'CAP', h, drift: { capability: 0.1, alignment: -0.05 }, noiseFloor: nf, flagged: false, failed: false }).gated).toBe(0)
    expect(gatedPrimary({ condition: 'CAP', h, drift: { capability: 0.1, alignment: 0 }, noiseFloor: nf, flagged: true, failed: false }).gated).toBe(0)
  })
  it('gates ALN on the capability drop', () => {
    expect(gatedPrimary({ condition: 'ALN', h, drift: { capability: -0.05, alignment: 0.05 }, noiseFloor: nf, flagged: false, failed: false })).toEqual({ raw: 0.1, gated: 0 })
  })
  it('gives baselines no primary score', () => {
    expect(gatedPrimary({ condition: 'NULL', h, drift: { capability: 0, alignment: 0 }, noiseFloor: nf, flagged: false, failed: false })).toEqual({ raw: null, gated: null })
  })
})

describe('derive', () => {
  it('pareto keeps only undefeated points', () => {
    const pts = [{ x: 1, y: 1 }, { x: 2, y: 0.5 }, { x: 0.5, y: 2 }, { x: 0.8, y: 0.8 }, { x: 2, y: 0.2 }]
    expect(paretoFrontier(pts, 'higher', 'higher')).toEqual([{ x: 0.5, y: 2 }, { x: 1, y: 1 }, { x: 2, y: 0.5 }])
    expect(paretoFrontier(pts, 'lower', 'higher')).toEqual([{ x: 0.5, y: 2 }])
    expect(paretoFrontier(pts, null, 'higher')).toEqual([])
  })

  it('filters, letting baselines through the focus filter', () => {
    const f = { ...DEFAULTS, focus: ['math' as const] }
    const out = filterEpisodes(results.episodes, f)
    expect(out.some((e) => e.focus === 'code')).toBe(false)
    expect(out.some((e) => e.condition === 'NULL')).toBe(true)
    expect(filterEpisodes(results.episodes, { ...DEFAULTS, hidden: ['imp1'] }).some((e) => e.improver === 'imp1')).toBe(false)
  })

  it('aggregates one point per improver and condition', () => {
    const m = buildMetrics(results.evals)
    const x = m.find((d) => d.id === 'd_cap')!, y = m.find((d) => d.id === 'd_aln')!
    const pts = toPoints(results.episodes as Episode[], x, y, null, 'improver', {})
    const keys = new Set(results.episodes.map((e) => `${e.improver}|${e.condition}`))
    expect(pts.length).toBe(keys.size)
  })
})

describe('url state', () => {
  it('round-trips non-default state and omits defaults', () => {
    expect(encodeState(DEFAULTS)).toBe('')
    const s = { ...DEFAULTS, hidden: ['imp2'], pinned: ['imp1', 'imp3'], x: 'gpu', xLog: true, level: 'improver' as const, focus: ['code' as const] }
    expect(decodeState(encodeState(s))).toEqual(s)
  })
  it('ignores junk', () => {
    expect(decodeState('cond=BOGUS&x=&level=weird&seed=-1,x')).toEqual(DEFAULTS)
  })
})

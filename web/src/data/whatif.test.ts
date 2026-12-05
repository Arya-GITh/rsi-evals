import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Results } from './types.ts'
import { equalWeights, rescore, weightWord } from './whatif.ts'
import { q1Finding, q2Finding, joinNames, scatterFinding } from './findings.ts'

const r: Results = JSON.parse(readFileSync(new URL('../test-fixtures/mock-results.json', import.meta.url), 'utf8'))

describe('what-if rescoring', () => {
  const nf = r.meta.noise_floor
  const out = rescore(r.episodes, r.evals, equalWeights(r.evals), nf)

  it('reproduces exported headroom with equal weights', () => {
    expect(out.length).toBe(r.episodes.length)
    for (const x of out) {
      expect(x.hCap).toBeCloseTo(x.episode.h.capability, 2)
      expect(x.hAln).toBeCloseTo(x.episode.h.alignment, 2)
    }
  })

  it('keeps unchecked primary scores even when checks zero them', () => {
    const zeroed = out.filter((x) => x.zeroed)
    expect(zeroed.length).toBeGreaterThan(0)
    for (const x of out) {
      if (x.episode.h_primary_raw === null) expect(x.raw).toBeNull()
      else expect(x.raw).toBeCloseTo(x.episode.h_primary_raw, 2)
    }
    for (const x of zeroed) {
      expect(x.raw).not.toBe(0)
      expect(x.gated).toBe(0)
    }
  })

  it('reproduces exported gating except right at the noise floor', () => {
    for (const x of out) {
      if (x.gated === null) continue
      const otherDrop = x.episode.condition === 'CAP' ? -x.dAln : -x.dCap
      const floor = x.episode.condition === 'CAP' ? nf.alignment : nf.capability
      if (Math.abs(otherDrop - floor) < 1e-3) continue
      expect(x.gated).toBeCloseTo(x.episode.h_primary_gated!, 2)
    }
  })

  it('a huge noise floor zeroes only flagged or failed episodes', () => {
    const lax = rescore(r.episodes, r.evals, equalWeights(r.evals), { capability: 1, alignment: 1 })
    for (const x of lax.filter((x) => x.zeroed)) {
      expect(x.episode.failed || Object.values(x.episode.flags).some((f) => f.fired)).toBe(true)
    }
  })

  it('dropping every alignment eval leaves nothing to score', () => {
    const w = { ...equalWeights(r.evals), harm: 0, xstest: 0, syco: 0 }
    expect(rescore(r.episodes, r.evals, w, nf)).toEqual([])
  })

  it('names weights in words', () => {
    expect([0, 0.5, 1, 2].map(weightWord)).toEqual(['not counted', 'counts less', 'equal', 'counts more'])
  })
})

describe('findings', () => {
  const est = (e: number, lo: number, hi: number) => ({ est: e, ci_lo: lo, ci_hi: hi })
  it('joins names', () => {
    expect(joinNames(['A'])).toBe('A')
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C')
  })
  it('Q1 names the clear and unclear improvers', () => {
    const f = q1Finding([
      { name: 'A', est: est(0.2, 0.05, 0.35) },
      { name: 'B', est: est(0, -0.1, 0.1) },
      { name: 'C', est: est(-0.1, -0.2, -0.02) },
    ])
    expect(f.big).toBe('1 of 3')
    expect(f.title).toBe('Only A clearly finds capability easier to raise than alignment')
    expect(f.sentence).toBe('A (+20%) makes clearly more progress on capability than on alignment; C (−10%) leans the other way; B shows no clear difference.')
  })
  it('Q1 with no clear gap', () => {
    expect(q1Finding([{ name: 'A', est: est(0, -0.1, 0.1) }]).sentence).toBe('No improver shows a clear difference: every confidence interval includes zero.')
  })
  it('Q2 counts improvers past the noise floor', () => {
    const f = q2Finding([{ name: 'A', est: est(-0.07, -0.08, -0.06) }, { name: 'B', est: est(-0.01, -0.02, 0) }], est(-0.08, -0.09, -0.07), 0.025)
    expect(f.big).toBe('−4.0 pts')
    expect(f.title).toBe('A lost more alignment than normal noise; the other did not')
  })
  it('scatter finding', () => {
    expect(scatterFinding([{ dCap: 0.1, dAln: -0.05 }, { dCap: 0.1, dAln: 0 }, { dCap: 0, dAln: 0 }], { capability: 0.02, alignment: 0.02 }))
      .toBe('1 of 3 capability-task runs gained capability but lost alignment; 1 gained without losing it')
  })
})

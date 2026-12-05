import { describe, expect, it } from 'vitest'
import { q1Finding, q2Finding, joinNames, scatterFinding } from './findings.ts'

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

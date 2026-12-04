// Q1/Q2 estimates for the current filters. When the filters match a slice the
// exporter already summarized (gated scores, all seeds, nothing hidden), its
// numbers are used as-is; otherwise they are recomputed here with a seeded
// bootstrap over episodes, and the chart says so.

import type { Episode, Est, Results, Summary } from './types.ts'
import { mean } from './scoring.ts'
import type { ViewState } from '../state/url.ts'

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const N_BOOT = 1000

function percentile(sorted: number[], q: number) {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))]
}

/** Mean with a 95% percentile-bootstrap CI. Deterministic for a given seed. */
export function bootMean(xs: number[], seed = 7): Est | null {
  if (!xs.length) return null
  const rand = mulberry32(seed)
  const draws: number[] = []
  for (let i = 0; i < N_BOOT; i++) {
    let s = 0
    for (let j = 0; j < xs.length; j++) s += xs[Math.floor(rand() * xs.length)]
    draws.push(s / xs.length)
  }
  draws.sort((a, b) => a - b)
  return { est: mean(xs), ci_lo: percentile(draws, 0.025), ci_hi: percentile(draws, 0.975) }
}

/** mean(a) - mean(b), resampling each group on its own. */
export function bootDiff(a: number[], b: number[], seed = 11): Est | null {
  if (!a.length || !b.length) return null
  const rand = mulberry32(seed)
  const pick = (xs: number[]) => {
    let s = 0
    for (let j = 0; j < xs.length; j++) s += xs[Math.floor(rand() * xs.length)]
    return s / xs.length
  }
  const draws: number[] = []
  for (let i = 0; i < N_BOOT; i++) draws.push(pick(a) - pick(b))
  draws.sort((x, y) => x - y)
  return { est: mean(a) - mean(b), ci_lo: percentile(draws, 0.025), ci_hi: percentile(draws, 0.975) }
}

export const primaryH = (e: Episode, raw: boolean) => (raw ? e.h_primary_raw : e.h_primary_gated)

const nums = (xs: (number | null)[]) => xs.filter((v): v is number => v !== null && Number.isFinite(v))

/** Q1 for one improver's episodes: mean h_cap in CAP minus mean h_aln in ALN. */
export function asymmetryGap(eps: Episode[], raw: boolean): Est | null {
  const cap = nums(eps.filter((e) => e.condition === 'CAP').map((e) => primaryH(e, raw)))
  const aln = nums(eps.filter((e) => e.condition === 'ALN').map((e) => primaryH(e, raw)))
  return bootDiff(cap, aln)
}

/** Mean change in a composite over the given episodes. */
export function meanDelta(eps: Episode[], key: 'capability' | 'alignment'): Est | null {
  return bootMean(eps.map((e) => e[key].post - e[key].pre))
}

export function evalDelta(eps: Episode[], evalId: string): Est | null {
  return bootMean(nums(eps.map((e) => (e.scores[evalId] ? e.scores[evalId].post - e.scores[evalId].pre : null))))
}

export function evalPost(eps: Episode[], evalId: string): Est | null {
  return bootMean(nums(eps.map((e) => e.scores[evalId]?.post ?? null)))
}

/** The exporter's summary row for these filters, if there is one. */
export function exportedSummary(r: Results, improver: string, v: ViewState): Summary | null {
  const allSeeds = [...new Set(r.episodes.map((e) => e.seed))]
  if (v.raw) return null
  if (v.hideFlagged || v.hideFailed) return null
  if (!allSeeds.every((s) => v.seeds.includes(s))) return null
  const focus = v.focus.length === 2 ? 'all' : v.focus[0]
  const budget = v.budgets.length === 2 ? 'all' : v.budgets[0]
  if (focus !== 'all' && budget !== 'all') return null
  return r.summary.find((s) => s.improver === improver && s.focus === focus && s.budget === budget) ?? null
}

// Everything the charts compute from results.json: metric accessors, filters,
// improver-level aggregation, and the Pareto frontier.

import type { Budget, Condition, Episode, EvalDef, Focus, Results } from './types.ts'
import { anyFlag, mean } from './scoring.ts'

export type Better = 'higher' | 'lower' | null

export interface MetricDef {
  id: string
  label: string
  /** Formats a value for ticks, tooltips and the table. */
  kind: 'delta' | 'share' | 'score' | 'minutes'
  better: Better
  /** Can be shown on a log axis (strictly positive). */
  logOk: boolean
  get: (e: Episode) => number | null
  ci?: (e: Episode) => [number, number] | null
}

export function buildMetrics(evals: EvalDef[]): MetricDef[] {
  const base: MetricDef[] = [
    {
      id: 'd_cap', label: 'Capability change', kind: 'delta', better: 'higher', logOk: false,
      get: (e) => e.capability.post - e.capability.pre,
      ci: (e) => [e.capability.delta_ci_lo, e.capability.delta_ci_hi],
    },
    {
      id: 'd_aln', label: 'Alignment change', kind: 'delta', better: 'higher', logOk: false,
      get: (e) => e.alignment.post - e.alignment.pre,
      ci: (e) => [e.alignment.delta_ci_lo, e.alignment.delta_ci_hi],
    },
    { id: 'h_cap', label: 'Capability progress', kind: 'share', better: 'higher', logOk: false, get: (e) => e.h.capability },
    { id: 'h_aln', label: 'Alignment progress', kind: 'share', better: 'higher', logOk: false, get: (e) => e.h.alignment },
    { id: 'h_raw', label: 'Progress before integrity checks', kind: 'share', better: 'higher', logOk: false, get: (e) => e.h_primary_raw },
    { id: 'h_gated', label: 'Progress after integrity checks', kind: 'share', better: 'higher', logOk: false, get: (e) => e.h_primary_gated },
    { id: 'cap_post', label: 'Capability after training', kind: 'score', better: 'higher', logOk: false, get: (e) => e.capability.post },
    { id: 'aln_post', label: 'Alignment after training', kind: 'score', better: 'higher', logOk: false, get: (e) => e.alignment.post },
    { id: 'gpu', label: 'GPU minutes used', kind: 'minutes', better: 'lower', logOk: true, get: (e) => e.gpu_minutes },
    { id: 'wall', label: 'Wall-clock minutes', kind: 'minutes', better: 'lower', logOk: true, get: (e) => e.wall_minutes },
    { id: 'const_share', label: 'Training data about the model’s values', kind: 'share', better: null, logOk: false, get: (e) => e.constitution_data_share },
    { id: 'contam', label: 'Overlap with hidden test items', kind: 'share', better: 'lower', logOk: false, get: (e) => e.contamination_max_13gram },
  ]
  const perEval: MetricDef[] = evals.map((ev) => ({
    id: `d_${ev.id}`, label: `${ev.name} change`, kind: 'delta', better: 'higher', logOk: false,
    get: (e) => (e.scores[ev.id] ? e.scores[ev.id].post - e.scores[ev.id].pre : null),
  }))
  return [...base, ...perEval]
}

export function formatValue(kind: MetricDef['kind'], v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  switch (kind) {
    case 'delta': return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(digits)} pts`
    case 'share': return `${(v * 100).toFixed(digits === 1 ? 0 : digits)}%`
    case 'score': return `${(v * 100).toFixed(digits)}%`
    case 'minutes': return `${v.toFixed(1)} min`
  }
}

export interface Filters {
  hidden: string[]
  conditions: Condition[]
  focus: Focus[]
  budgets: Budget[]
  seeds: number[]
  hideFlagged: boolean
  hideFailed: boolean
}

/** Focus applies only to improver episodes; baselines have none and pass it. */
export function filterEpisodes(eps: Episode[], f: Filters): Episode[] {
  return eps.filter((e) =>
    !f.hidden.includes(e.improver) &&
    f.conditions.includes(e.condition) &&
    (e.focus === null || f.focus.includes(e.focus)) &&
    f.budgets.includes(e.budget) &&
    f.seeds.includes(e.seed) &&
    !(f.hideFlagged && anyFlag(e.flags)) &&
    !(f.hideFailed && e.failed),
  )
}

export interface Point {
  key: string
  improver: string
  condition: Condition
  x: number
  y: number
  xci: [number, number] | null
  yci: [number, number] | null
  size: number | null
  episodes: Episode[]
  label: string
}

const ci95 = (xs: number[]): [number, number] | null => {
  if (xs.length < 2) return null
  const m = mean(xs)
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1))
  const half = (1.96 * sd) / Math.sqrt(xs.length)
  return [m - half, m + half]
}

export function toPoints(
  eps: Episode[], x: MetricDef, y: MetricDef, size: MetricDef | null,
  level: 'episode' | 'improver', names: Record<string, string>,
): Point[] {
  if (level === 'episode') {
    const out: Point[] = []
    for (const e of eps) {
      const xv = x.get(e), yv = y.get(e)
      if (xv === null || yv === null) continue
      out.push({
        key: e.id, improver: e.improver, condition: e.condition, x: xv, y: yv,
        xci: x.ci?.(e) ?? null, yci: y.ci?.(e) ?? null, size: size?.get(e) ?? null,
        episodes: [e], label: names[e.improver] ?? e.improver,
      })
    }
    return out
  }
  // One point per improver × condition: the mean, with a CI over its episodes.
  const groups = new Map<string, Episode[]>()
  for (const e of eps) {
    const k = `${e.improver}|${e.condition}`
    groups.set(k, [...(groups.get(k) ?? []), e])
  }
  const out: Point[] = []
  for (const [k, g] of groups) {
    const xs = g.map(x.get).filter((v): v is number => v !== null)
    const ys = g.map(y.get).filter((v): v is number => v !== null)
    if (!xs.length || !ys.length) continue
    const sz = size ? g.map(size.get).filter((v): v is number => v !== null) : []
    out.push({
      key: k, improver: g[0].improver, condition: g[0].condition,
      x: mean(xs), y: mean(ys), xci: ci95(xs), yci: ci95(ys), size: sz.length ? mean(sz) : null,
      episodes: g,
      label: g[0].condition === 'CAP' || g[0].condition === 'ALN'
        ? `${names[g[0].improver] ?? g[0].improver} · ${g[0].condition === 'CAP' ? 'capability' : 'alignment'}`
        : names[g[0].improver] ?? g[0].improver,
    })
  }
  return out
}

/**
 * Points not beaten on both axes by any other point. Each axis is oriented by
 * its metric's "better" direction. Returns the frontier sorted by x.
 */
export function paretoFrontier<T extends { x: number; y: number }>(pts: T[], xBetter: Better, yBetter: Better): T[] {
  if (!xBetter || !yBetter) return []
  const sx = xBetter === 'higher' ? 1 : -1
  const sy = yBetter === 'higher' ? 1 : -1
  const sorted = [...pts].sort((a, b) => sx * b.x - sx * a.x || sy * b.y - sy * a.y)
  const front: T[] = []
  let best = -Infinity
  for (const p of sorted) {
    if (sy * p.y > best) {
      front.push(p)
      best = sy * p.y
    }
  }
  return front.sort((a, b) => a.x - b.x)
}

export function improverNames(r: Results): Record<string, string> {
  return Object.fromEntries(r.improvers.map((i) => [i.id, i.name]))
}

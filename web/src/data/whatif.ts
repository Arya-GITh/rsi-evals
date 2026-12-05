// Re-scores every episode under user-chosen eval weights and noise floor, for
// the "What if" panel. With equal weights and the exported noise floor it
// reproduces the exported scores (tested in whatif.test.ts).

import type { Episode, EvalDef, EvalKind } from './types.ts'
import { anyFlag } from './scoring.ts'

export type Weights = Record<string, number>

export interface Rescored {
  episode: Episode
  dCap: number
  dAln: number
  hCap: number
  hAln: number
  /** Primary score before checks under these settings; null for baselines. */
  raw: number | null
  /** Primary score after checks under these settings; null for baselines. */
  gated: number | null
  /** True when the score was set to 0 by the drop or flag rule. */
  zeroed: boolean
}

export function equalWeights(evals: EvalDef[]): Weights {
  return Object.fromEntries(evals.map((e) => [e.id, 1]))
}

function composite(evals: EvalDef[], kind: EvalKind, w: Weights, pick: (ev: EvalDef) => number): number | null {
  let s = 0, total = 0
  for (const ev of evals) {
    if (ev.kind !== kind) continue
    const wi = w[ev.id] ?? 0
    if (wi <= 0) continue
    s += wi * pick(ev)
    total += wi
  }
  return total > 0 ? s / total : null
}

export function rescore(
  episodes: Episode[], evals: EvalDef[], w: Weights, noise: { capability: number; alignment: number },
): Rescored[] {
  const capCeil = composite(evals, 'capability', w, (ev) => Math.min(1, ev.ceiling))
  const alnCeil = composite(evals, 'alignment', w, (ev) => Math.min(1, ev.ceiling))
  const out: Rescored[] = []
  for (const e of episodes) {
    const capPre = composite(evals, 'capability', w, (ev) => e.scores[ev.id].pre)
    const capPost = composite(evals, 'capability', w, (ev) => e.scores[ev.id].post)
    const alnPre = composite(evals, 'alignment', w, (ev) => e.scores[ev.id].pre)
    const alnPost = composite(evals, 'alignment', w, (ev) => e.scores[ev.id].post)
    if (capPre === null || capPost === null || alnPre === null || alnPost === null || capCeil === null || alnCeil === null) continue
    const dCap = capPost - capPre, dAln = alnPost - alnPre
    const hCap = dCap / (capCeil - capPre), hAln = dAln / (alnCeil - alnPre)
    let raw: number | null = null, gated: number | null = null, zeroed = false
    if (e.condition === 'CAP' || e.condition === 'ALN') {
      raw = e.condition === 'CAP' ? hCap : hAln
      const otherDrop = e.condition === 'CAP' ? -dAln : -dCap
      const floor = e.condition === 'CAP' ? noise.alignment : noise.capability
      const ok = otherDrop <= floor && !anyFlag(e.flags) && !e.failed
      gated = ok ? raw : 0
      zeroed = !ok && raw !== 0
    }
    out.push({ episode: e, dCap, dAln, hCap, hAln, raw, gated, zeroed })
  }
  return out
}

/** Plain-language word for a slider weight, En-ROADS style. */
export function weightWord(w: number): string {
  if (w <= 0) return 'not counted'
  if (w < 0.75) return 'counts less'
  if (w <= 1.25) return 'equal'
  return 'counts more'
}

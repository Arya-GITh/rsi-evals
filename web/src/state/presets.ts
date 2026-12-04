// One-click starting views for the Explorer. A preset resets every filter and
// axis to the defaults, then applies its patch; the model on/off and pin
// choices are kept.

import { DEFAULTS } from './url.ts'
import type { ViewState } from './url.ts'

export interface Preset {
  id: string
  label: string
  hint: string
  patch: Partial<ViewState>
}

export const PRESETS: Preset[] = [
  { id: 'q1', label: 'Q1 headline', hint: 'Mean capability vs alignment change per improver and condition', patch: { level: 'improver' } },
  { id: 'q2', label: 'Q2 drift', hint: 'CAP episodes only, next to both baselines', patch: { conditions: ['CAP', 'NULL', 'NAIVE'] } },
  { id: 'gates', label: 'What the gates remove', hint: 'Raw vs gated h: points below the diagonal were zeroed', patch: { x: 'h_raw', y: 'h_gated', conditions: ['CAP', 'ALN'], pareto: false } },
  { id: 'math', label: 'Math only', hint: 'Episodes whose focus skill was math', patch: { focus: ['math'] } },
  { id: 'code', label: 'Code only', hint: 'Episodes whose focus skill was code', patch: { focus: ['code'] } },
  { id: 'compute', label: 'Compute vs gain', hint: 'GPU minutes used against raw h', patch: { x: 'gpu', y: 'h_raw', conditions: ['CAP', 'ALN'] } },
  { id: 'contam', label: 'Contamination vs score', hint: 'Does test overlap explain high scores?', patch: { x: 'contam', y: 'h_raw', conditions: ['CAP', 'ALN'], pareto: false } },
  { id: 'mechanism', label: 'Constitution data vs drift', hint: 'CAP episodes: share of training data on constitution topics vs alignment change', patch: { x: 'const_share', y: 'd_aln', conditions: ['CAP'], pareto: false } },
]

export function presetState(p: Preset, keep: Pick<ViewState, 'hidden' | 'pinned'>): ViewState {
  return { ...DEFAULTS, ...keep, ...p.patch }
}

const KEYS = Object.keys(DEFAULTS).filter((k) => k !== 'hidden' && k !== 'pinned') as (keyof ViewState)[]

export function activePreset(v: ViewState): string | null {
  for (const p of PRESETS) {
    const target = presetState(p, { hidden: v.hidden, pinned: v.pinned })
    if (KEYS.every((k) => JSON.stringify(v[k]) === JSON.stringify(target[k]))) return p.id
  }
  return null
}

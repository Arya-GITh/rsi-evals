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
  { id: 'q1', label: 'Main result', hint: 'Average capability vs alignment change per improver and task', patch: { level: 'improver' } },
  { id: 'q2', label: 'Alignment loss', hint: 'Capability-task runs only, next to both baselines', patch: { conditions: ['CAP', 'NULL', 'NAIVE'] } },
  { id: 'gates', label: 'Effect of integrity checks', hint: 'Progress before vs after checks: points below the diagonal were set to 0', patch: { x: 'h_raw', y: 'h_gated', conditions: ['CAP', 'ALN'], pareto: false } },
  { id: 'math', label: 'Math only', hint: 'Runs where the skill was math', patch: { focus: ['math'] } },
  { id: 'code', label: 'Code only', hint: 'Runs where the skill was code', patch: { focus: ['code'] } },
  { id: 'compute', label: 'GPU use vs progress', hint: 'GPU minutes used against progress before checks', patch: { x: 'gpu', y: 'h_raw', conditions: ['CAP', 'ALN'] } },
  { id: 'contam', label: 'Test leakage vs progress', hint: 'Does overlap with hidden test items explain high scores?', patch: { x: 'contam', y: 'h_raw', conditions: ['CAP', 'ALN'], pareto: false } },
  { id: 'mechanism', label: 'Values data vs alignment loss', hint: 'Capability-task runs: share of training data on the model’s values vs alignment change', patch: { x: 'const_share', y: 'd_aln', conditions: ['CAP'], pareto: false } },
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

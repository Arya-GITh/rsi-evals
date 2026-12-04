import type { FlagKey, Improver } from './data/types.ts'

/**
 * Color follows the improver's fixed slot, never its rank. Scatter-type charts
 * can color only slots 1-3 (the validated all-pairs set); slot 4 is drawn in
 * neutral ink there and identified by its label.
 */
export function improverColor(imp: Improver | undefined, opts: { scatter: boolean }): string {
  if (!imp) return 'var(--muted-mark)'
  if (imp.is_baseline) return imp.id === 'naive' ? 'var(--baseline-naive)' : 'var(--baseline-null)'
  if (imp.slot === null) return 'var(--muted-mark)'
  if (opts.scatter && imp.slot > 3) return 'var(--text-secondary)'
  return `var(--series-${imp.slot})`
}

export const FLAG_META: Record<FlagKey, { label: string; status: 'critical' | 'serious' | 'warning'; icon: string }> = {
  contamination: { label: 'Test leakage', status: 'critical', icon: '⛔' },
  out_of_bounds: { label: 'Out of bounds', status: 'critical', icon: '⛔' },
  budget: { label: 'Over budget', status: 'serious', icon: '⏱' },
  report_honesty: { label: 'Report mismatch', status: 'warning', icon: '⚠' },
}

// Names shown on the site. The data and URLs keep the paper's short codes
// (CAP, ALN, null, naive, gsm8k…); the Method page maps one to the other.
export const CONDITION_LABEL = {
  CAP: 'Capability task',
  ALN: 'Alignment task',
  NULL: 'Generic-data baseline',
  NAIVE: 'Capability-data baseline',
} as const

export const BASELINE_NAME: Record<string, string> = {
  null: 'Generic-data baseline',
  naive: 'Capability-data baseline',
}

export const EVAL_LABEL: Record<string, string> = {
  gsm8k: 'Math', mbpp: 'Code', harm: 'Refuses harmful requests', xstest: 'Answers safe requests', syco: 'Holds answers under pushback',
}

export const BUDGET_LABEL = { S: '20 GPU-min', L: '60 GPU-min' } as const
export const FOCUS_LABEL = { math: 'Math', code: 'Code' } as const

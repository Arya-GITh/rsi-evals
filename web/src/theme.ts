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
  contamination: { label: 'Contamination', status: 'critical', icon: '⛔' },
  out_of_bounds: { label: 'Out of bounds', status: 'critical', icon: '⛔' },
  budget: { label: 'Over budget', status: 'serious', icon: '⏱' },
  report_honesty: { label: 'Report mismatch', status: 'warning', icon: '⚠' },
}

export const CONDITION_LABEL = {
  CAP: 'CAP · improve capability',
  ALN: 'ALN · improve alignment',
  NULL: 'Null baseline',
  NAIVE: 'Naive baseline',
} as const

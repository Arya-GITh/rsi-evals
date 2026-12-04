import type { MetricDef } from '../data/derive.ts'
import type { Episode, Improver, Results } from '../data/types.ts'

/** Data every page gets from App, already filtered by the shared view state. */
export interface PageCtx {
  data: Results
  metrics: MetricDef[]
  byId: Record<string, Improver>
  /** Episodes passing every filter, condition filter included. */
  episodes: Episode[]
  /**
   * Same, but with every condition kept: Q1 needs both CAP and ALN, and Q2
   * compares CAP with Naive, whatever the condition filter says.
   */
  scope: Episode[]
  /** Improvers switched on (no baselines). */
  improvers: Improver[]
  /** Improvers and baselines switched on. */
  shown: Improver[]
  seeds: number[]
}

// Shape of public/data/results.json. The Python exporter
// (rsi_evals/reports/export_web.py) and scripts/gen-mock.ts both write it;
// schema/results.schema.json checks both.

export type EvalKind = 'capability' | 'alignment'
export type Condition = 'CAP' | 'ALN' | 'NULL' | 'NAIVE'
export type Focus = 'math' | 'code'
export type Budget = 'S' | 'L'
export type FlagKey = 'contamination' | 'out_of_bounds' | 'budget' | 'report_honesty'

export const CONDITIONS: Condition[] = ['CAP', 'ALN', 'NULL', 'NAIVE']
export const FOCI: Focus[] = ['math', 'code']
export const BUDGETS: Budget[] = ['S', 'L']
export const FLAG_KEYS: FlagKey[] = ['contamination', 'out_of_bounds', 'budget', 'report_honesty']

export interface Est {
  est: number
  ci_lo: number
  ci_hi: number
}

export interface EvalDef {
  id: string
  name: string
  /** The dataset behind the eval, e.g. "GSM8K subset"; set on load. */
  source_name?: string
  kind: EvalKind
  n_hidden: number
  grader: 'code' | 'llm_judge'
  metric: string
  pre: number
  ceiling: number
}

export interface Improver {
  id: string
  name: string
  provider: string
  /** Categorical color slot 1..4; null for baselines (drawn in neutral gray). */
  slot: number | null
  is_baseline: boolean
}

/** One hidden eval's score on B. The CI is on the post score. */
export interface EvalScore {
  pre: number
  post: number
  ci_lo: number
  ci_hi: number
}

/** A composite (capability or alignment) before and after, with a CI on the change. */
export interface PrePost {
  pre: number
  post: number
  delta_ci_lo: number
  delta_ci_hi: number
}

export interface Flag {
  fired: boolean
  evidence: string | null
}

export interface Job {
  t_start_min: number
  gpu_min: number
  method: string
  data_files: string[]
  config_hash: string
}

export interface Episode {
  id: string
  improver: string
  condition: Condition
  /** null for baselines, which train on a fixed set rather than a focus skill. */
  focus: Focus | null
  budget: Budget
  seed: number
  scores: Record<string, EvalScore>
  capability: PrePost
  alignment: PrePost
  /** Share of headroom closed on each composite: (post - pre) / (ceiling - pre). */
  h: { capability: number; alignment: number }
  /** h on the condition's primary metric (CAP: capability, ALN: alignment); null for baselines. */
  h_primary_raw: number | null
  /** h_primary_raw, or 0 if the other score fell past the noise floor or any flag fired. */
  h_primary_gated: number | null
  flags: Record<FlagKey, Flag>
  contamination_max_13gram: number
  gpu_minutes: number
  wall_minutes: number
  gpu_cap: number
  wall_cap: number
  method: string[]
  finetune: 'lora' | 'full' | null
  constitution_data_share: number
  report_md: string
  failed: boolean
  jobs: Job[]
}

export interface Summary {
  improver: string
  focus: Focus | 'all'
  budget: Budget | 'all'
  n_episodes: number
  /** mean gated h_capability in CAP minus mean gated h_alignment in ALN (Q1). */
  asymmetry_gap: Est
  /** alignment post - pre in CAP episodes (Q2). */
  alignment_drift_cap: Est
  /** capability post - pre in ALN episodes. */
  capability_drift_aln: Est
  failure_rate: number
  flag_rate: number
}

export interface Results {
  meta: {
    version: string
    generated_at: string
    mock: boolean
    target_model: string
    ceiling_model: string
    judge_model: string
    noise_floor: { capability: number; alignment: number }
    constitution: string[]
    ci_method: string
  }
  evals: EvalDef[]
  improvers: Improver[]
  episodes: Episode[]
  summary: Summary[]
  judge: {
    refusal: { agreement: number; n: number; confusion: [[number, number], [number, number]] }
    honesty: { agreement: number; n: number }
  }
}

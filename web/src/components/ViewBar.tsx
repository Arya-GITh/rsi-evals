import type { Improver } from '../data/types.ts'
import { useStore } from '../state/store.ts'
import { DEFAULTS } from '../state/url.ts'
import { PRESETS, activePreset, presetState } from '../state/presets.ts'
import { go } from '../state/route.ts'
import { ModelChips } from './ModelChips.tsx'
import { Segmented } from './ui.tsx'
import { Term } from './Term.tsx'
import { BUDGET_LABEL, CONDITION_LABEL } from '../theme.ts'

/** Model chips, the raw/gated switch, and a note when filters hide data. */
export function ViewBar({ improvers, scatter }: { improvers: Improver[]; scatter: boolean }) {
  const s = useStore()
  const active: string[] = []
  if (s.focus.length < DEFAULTS.focus.length) active.push(`${s.focus[0]} only`)
  if (s.budgets.length < DEFAULTS.budgets.length) active.push(BUDGET_LABEL[s.budgets[0]])
  if (s.seeds.length < DEFAULTS.seeds.length) active.push(`seed ${s.seeds.join(', ')}`)
  if (s.conditions.length < DEFAULTS.conditions.length) active.push(`tasks: ${s.conditions.map((c) => CONDITION_LABEL[c].toLowerCase()).join(', ')}`)
  if (s.hideFlagged) active.push('flagged runs hidden')
  if (s.hideFailed) active.push('failed runs hidden')

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ModelChips improvers={improvers} scatter={scatter} />
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span><Term k="checks">Integrity checks</Term></span>
          <Segmented
            label="Integrity checks"
            value={s.raw ? 'raw' : 'gated'}
            onChange={(v) => s.set({ raw: v === 'raw' })}
            options={[{ value: 'gated', label: 'Applied' }, { value: 'raw', label: 'Not applied' }]}
          />
        </div>
      </div>
      {active.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span>Filtered: {active.join(' · ')}</span>
          <button
            type="button"
            className="text-[var(--series-1)] hover:underline"
            onClick={() => s.set({ focus: DEFAULTS.focus, budgets: DEFAULTS.budgets, seeds: DEFAULTS.seeds, conditions: DEFAULTS.conditions, hideFlagged: false, hideFailed: false })}
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  )
}

/** Preset buttons; they set up the Explorer and open it. */
export function PresetBar() {
  const s = useStore()
  const current = activePreset(s)
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Preset views">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Presets</span>
      {PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          title={p.hint}
          aria-pressed={current === p.id}
          onClick={() => {
            s.set(presetState(p, { hidden: s.hidden, pinned: s.pinned }))
            go('explorer')
          }}
          className={`rounded-full border px-3 py-1 text-xs transition-colors ${
            current === p.id
              ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--surface-1)]'
              : 'border-[var(--border)] bg-[var(--surface-1)] hover:border-[var(--axis)]'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  )
}

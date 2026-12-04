import type { MetricDef } from '../data/derive.ts'
import { BUDGETS, CONDITIONS, FOCI } from '../data/types.ts'
import { useStore } from '../state/store.ts'
import { CONDITION_LABEL } from '../theme.ts'
import { ChipGroup, Section, Segmented, Select, Switch } from './ui.tsx'

function metricOptions(metrics: MetricDef[]) {
  return metrics.map((m) => ({
    value: m.id,
    label: m.label,
    group: m.id.startsWith('d_') && !['d_cap', 'd_aln'].includes(m.id) ? 'Per eval' : 'Composite & run',
  }))
}

export function ControlRail({ metrics, seeds }: { metrics: MetricDef[]; seeds: number[] }) {
  const s = useStore()
  const opts = metricOptions(metrics)
  const byId = (id: string | null) => metrics.find((m) => m.id === id)

  return (
    <aside className="flex flex-col gap-5 text-[var(--text-primary)]" aria-label="Chart controls">
      <Section title="Points">
        <Segmented
          label="Point level"
          value={s.level}
          onChange={(level) => s.set({ level })}
          options={[{ value: 'episode', label: 'Each episode' }, { value: 'improver', label: 'Improver mean' }]}
        />
      </Section>

      <Section title="Axes">
        <Select label="X axis" value={s.x} onChange={(x) => s.set({ x, xLog: s.xLog && !!byId(x)?.logOk })} options={opts} />
        <Switch label="Log scale (x)" checked={s.xLog} disabled={!byId(s.x)?.logOk} onChange={(xLog) => s.set({ xLog })} />
        <Select label="Y axis" value={s.y} onChange={(y) => s.set({ y, yLog: s.yLog && !!byId(y)?.logOk })} options={opts} />
        <Switch label="Log scale (y)" checked={s.yLog} disabled={!byId(s.y)?.logOk} onChange={(yLog) => s.set({ yLog })} />
        <button
          type="button"
          onClick={() => s.set({ x: s.y, y: s.x, xLog: s.yLog, yLog: s.xLog })}
          className="self-start text-xs text-[var(--series-1)] hover:underline"
        >
          ⇄ Swap axes
        </button>
        <Select
          label="Bubble size"
          value={s.size ?? ''}
          onChange={(v) => s.set({ size: v || null })}
          options={[{ value: '', label: 'None' }, ...opts.filter((o) => ['gpu', 'wall', 'const_share', 'contam'].includes(o.value)).map(({ group: _g, ...o }) => o)]}
        />
      </Section>

      <Section title="Condition">
        <ChipGroup
          label="Condition"
          options={CONDITIONS.map((c) => ({ value: c, label: c === 'NULL' ? 'Null' : c === 'NAIVE' ? 'Naive' : c }))}
          selected={s.conditions}
          onToggle={(v) => s.toggleIn('conditions', v)}
        />
        <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
          {CONDITION_LABEL.CAP}; {CONDITION_LABEL.ALN}.
        </p>
      </Section>

      <Section title="Focus skill">
        <ChipGroup label="Focus" options={FOCI.map((f) => ({ value: f, label: f === 'math' ? 'Math' : 'Code' }))} selected={s.focus} onToggle={(v) => s.toggleIn('focus', v)} />
      </Section>

      <Section title="Budget">
        <ChipGroup label="Budget" options={BUDGETS.map((b) => ({ value: b, label: b === 'S' ? 'S · 20 GPU-min' : 'L · 60 GPU-min' }))} selected={s.budgets} onToggle={(v) => s.toggleIn('budgets', v)} />
      </Section>

      <Section title="Seed">
        <ChipGroup label="Seed" options={seeds.map((n) => ({ value: n, label: `Seed ${n}` }))} selected={s.seeds} onToggle={(v) => s.toggleIn('seeds', v)} />
      </Section>

      <Section title="Overlays & integrity">
        <Switch label="Pareto frontier" checked={s.pareto} onChange={(pareto) => s.set({ pareto })} />
        <Switch label="95% CIs (hovered, pinned, means)" checked={s.ci} onChange={(ci) => s.set({ ci })} />
        <Switch label="Hide flagged episodes" checked={s.hideFlagged} onChange={(hideFlagged) => s.set({ hideFlagged })} />
        <Switch label="Hide failed episodes" checked={s.hideFailed} onChange={(hideFailed) => s.set({ hideFailed })} />
      </Section>

      <button
        type="button"
        onClick={s.reset}
        className="self-start rounded-md border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        Reset view
      </button>
    </aside>
  )
}

import type { PageCtx } from './context.ts'
import { useStore } from '../state/store.ts'
import { PresetBar, ViewBar } from '../components/ViewBar.tsx'
import { ControlRail } from '../components/ControlRail.tsx'
import { DataTable } from '../components/DataTable.tsx'
import { TradeoffScatter } from '../charts/TradeoffScatter.tsx'

export function ShapeLegend({ canonical }: { canonical: boolean }) {
  const item = 'flex items-center gap-1.5'
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
      <span className={item}><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="5" style={{ fill: 'var(--text-secondary)' }} /></svg>CAP episode</span>
      <span className={item}><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="4" style={{ fill: 'none', stroke: 'var(--text-secondary)', strokeWidth: 2 }} /></svg>ALN episode</span>
      <span className={item}><svg width="12" height="12" aria-hidden><rect x="1.5" y="1.5" width="9" height="9" rx="1.5" style={{ fill: 'var(--baseline-null)' }} /></svg>Baseline</span>
      <span className={item}><svg width="18" height="12" aria-hidden><path d="M1 6h16" style={{ stroke: 'var(--text-primary)', strokeDasharray: '4 3', strokeWidth: 1.5, opacity: 0.6 }} /></svg>Pareto frontier</span>
      {canonical && <span className={item}><svg width="14" height="12" aria-hidden><rect x="1" y="2" width="12" height="8" rx="2" style={{ fill: 'var(--noise-band)', stroke: 'var(--axis)', strokeDasharray: '2 2' }} /></svg>Noise floor (Null baseline)</span>}
      <span className={item}><svg width="12" height="12" aria-hidden><path d="M1 1L11 11" style={{ stroke: 'var(--status-critical)', strokeWidth: 1.5 }} /></svg>Flagged or failed (scored 0)</span>
    </div>
  )
}

export function Explorer({ data, metrics, byId, episodes, seeds }: PageCtx) {
  const s = useStore()
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Explorer</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Put any metric on either axis, filter, pin up to three improvers, and share the link: every setting is in the URL.
        </p>
      </section>
      <PresetBar />
      <ViewBar improvers={data.improvers} scatter />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4 lg:sticky lg:top-20 lg:self-start">
          <ControlRail metrics={metrics} seeds={seeds} />
        </div>
        <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {metrics.find((m) => m.id === s.y)?.label ?? s.y} vs {metrics.find((m) => m.id === s.x)?.label ?? s.x}
            </h2>
            <ShapeLegend canonical={s.x === 'd_cap' && s.y === 'd_aln'} />
          </div>
          <TradeoffScatter results={data} episodes={episodes} metrics={metrics} improvers={byId} />
          <p className="text-[11px] text-[var(--text-secondary)]">
            Changes are from B before training. Whiskers are 95% CIs ({data.meta.ci_method}). Gated h is 0 when the other score fell
            past the noise floor (capability ±{(data.meta.noise_floor.capability * 100).toFixed(1)} pts, alignment ±
            {(data.meta.noise_floor.alignment * 100).toFixed(1)} pts) or an integrity flag fired.
          </p>
        </div>
      </div>

      <DataTable episodes={episodes} improvers={data.improvers} />
    </div>
  )
}

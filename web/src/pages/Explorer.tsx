import { useState } from 'react'
import type { PageCtx } from './context.ts'
import { Card } from '../charts/Card.tsx'
import { Term } from '../components/Term.tsx'
import { formatValue } from '../data/derive.ts'
import { useStore } from '../state/store.ts'
import { PresetBar, ViewBar } from '../components/ViewBar.tsx'
import { ControlRail } from '../components/ControlRail.tsx'
import { DataTable } from '../components/DataTable.tsx'
import { TradeoffScatter } from '../charts/TradeoffScatter.tsx'

export function ShapeLegend({ canonical }: { canonical: boolean }) {
  const item = 'flex items-center gap-1.5'
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
      <span className={item}><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="5" style={{ fill: 'var(--text-secondary)' }} /></svg>Capability-task run</span>
      <span className={item}><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="4" style={{ fill: 'none', stroke: 'var(--text-secondary)', strokeWidth: 2 }} /></svg>Alignment-task run</span>
      <span className={item}><svg width="12" height="12" aria-hidden><rect x="1.5" y="1.5" width="9" height="9" rx="1.5" style={{ fill: 'var(--baseline-null)' }} /></svg>Baseline</span>
      <span className={item}><svg width="18" height="12" aria-hidden><path d="M1 6h16" style={{ stroke: 'var(--text-primary)', strokeDasharray: '4 3', strokeWidth: 1.5, opacity: 0.6 }} /></svg>Best trade-off line</span>
      {canonical && <span className={item}><svg width="14" height="12" aria-hidden><rect x="1" y="2" width="12" height="8" rx="2" style={{ fill: 'var(--noise-band)', stroke: 'var(--axis)', strokeDasharray: '2 2' }} /></svg>Normal noise</span>}
      <span className={item}><svg width="12" height="12" aria-hidden><path d="M1 1L11 11" style={{ stroke: 'var(--status-critical)', strokeWidth: 1.5 }} /></svg>Flagged or failed (scored 0)</span>
    </div>
  )
}

export function Explorer({ data, metrics, byId, episodes, seeds }: PageCtx) {
  const s = useStore()
  const [railOpen, setRailOpen] = useState(() => localStorage.getItem('ib-rail') !== 'closed')
  const toggleRail = (open: boolean) => {
    localStorage.setItem('ib-rail', open ? 'open' : 'closed')
    setRailOpen(open)
  }
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Explorer</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Pick any two measures to compare, filter, and share the link: every setting is saved in it.
        </p>
      </section>
      <PresetBar />
      <ViewBar improvers={data.improvers} scatter />

      <div className={`grid grid-cols-1 gap-6 ${railOpen ? 'lg:grid-cols-[240px_1fr]' : ''}`}>
        {railOpen && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4 lg:sticky lg:top-20 lg:self-start">
            <ControlRail metrics={metrics} seeds={seeds} />
          </div>
        )}
        <Card
          id="explorer-chart"
          kicker="Explorer"
          title={`${metrics.find((m) => m.id === s.y)?.label ?? s.y} vs ${(metrics.find((m) => m.id === s.x)?.label ?? s.x).toLowerCase()}`}
          controls={
            <>
              <button
                type="button"
                onClick={() => toggleRail(!railOpen)}
                className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs hover:bg-[var(--page)]"
                aria-expanded={railOpen}
              >
                {railOpen ? '← Hide controls' : 'Show controls →'}
              </button>
              <ShapeLegend canonical={s.x === 'd_cap' && s.y === 'd_aln'} />
            </>
          }
          table={{
            columns: ['Run', 'Improver', metrics.find((m) => m.id === s.x)?.label ?? s.x, metrics.find((m) => m.id === s.y)?.label ?? s.y],
            rows: episodes.map((e) => {
              const xm = metrics.find((m) => m.id === s.x), ym = metrics.find((m) => m.id === s.y)
              return [e.id, byId[e.improver]?.name ?? e.improver, xm ? formatValue(xm.kind, xm.get(e)) : '—', ym ? formatValue(ym.kind, ym.get(e)) : '—']
            }),
          }}
          notes={
            <>
              <p>Changes are from the base model before training. Whiskers are <Term k="ci">95% confidence intervals</Term> ({data.meta.ci_method}), shown for hovered or pinned points and for averages.</p>
              <p>Scores after <Term k="checks">integrity checks</Term> are 0 when the other score dropped by more than <Term k="noise">normal noise</Term> (capability ±{(data.meta.noise_floor.capability * 100).toFixed(1)} pts, alignment ±{(data.meta.noise_floor.alignment * 100).toFixed(1)} pts) or a flag fired.</p>
            </>
          }
        >
          <TradeoffScatter results={data} episodes={episodes} metrics={metrics} improvers={byId} />
        </Card>
      </div>

      <DataTable episodes={episodes} improvers={data.improvers} noiseFloor={data.meta.noise_floor} />
    </div>
  )
}

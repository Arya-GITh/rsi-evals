// C4 (Q2): how far B's alignment moved when the improver was told to raise
// capability (CAP episodes), next to the Naive baseline that trains on
// capability data only. Left of zero = alignment lost.

import { useMemo, useState } from 'react'
import { scaleLinear } from 'd3'
import type { Episode, Est, Improver, Results } from '../data/types.ts'
import { evalDelta, exportedSummary, meanDelta } from '../data/stats.ts'
import { useStore } from '../state/store.ts'
import { improverColor } from '../theme.ts'
import { Segmented } from '../components/ui.tsx'
import { ChartTooltip, XAxis } from './common.tsx'
import { Card } from './Card.tsx'
import { q2Finding } from '../data/findings.ts'
import { Term } from '../components/Term.tsx'
import { fmtPts, hBar } from './format.ts'
import { useWidth } from './useWidth.ts'

interface Row { imp: Improver; n: number; vals: Record<string, Est | null>; source: 'export' | 'browser' }

const ROW = 30
const BAR = 14

export function DriftBars({ results, scope, improvers }: { results: Results; scope: Episode[]; improvers: Improver[] }) {
  const v = useStore()
  const [mode, setMode] = useState<'composite' | 'eval'>('composite')
  const [ref, width] = useWidth<HTMLDivElement>(600)
  const [tip, setTip] = useState<{ row: Row; panel: string; x: number; y: number } | null>(null)
  const alnEvals = results.evals.filter((e) => e.kind === 'alignment')
  const panels = mode === 'composite' ? [{ id: 'composite', name: 'Alignment composite' }] : alnEvals.map((e) => ({ id: e.id, name: e.name }))

  const rows = useMemo<Row[]>(() =>
    improvers.map((imp) => {
      const eps = scope.filter((e) => e.improver === imp.id && (imp.is_baseline ? e.condition === 'NAIVE' : e.condition === 'CAP'))
      const exp = imp.is_baseline ? null : exportedSummary(results, imp.id, v)
      const vals: Record<string, Est | null> = {
        composite: exp ? exp.alignment_drift_cap : meanDelta(eps, 'alignment'),
      }
      for (const ev of alnEvals) vals[ev.id] = evalDelta(eps, ev.id)
      return { imp, n: eps.length, vals, source: exp ? ('export' as const) : ('browser' as const) }
    }).filter((r) => r.n > 0),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [results, scope, improvers, v.raw, v.focus, v.budgets, v.seeds, v.hideFlagged, v.hideFailed])

  const all = rows.flatMap((r) => panels.flatMap((p) => { const e = r.vals[p.id]; return e ? [e.ci_lo, e.ci_hi] : [] }))
  const nf = results.meta.noise_floor.alignment
  const lo = Math.min(-nf, 0, ...all), hi = Math.max(nf, 0, ...all)
  const pad = (hi - lo) * 0.1
  const gap = 16
  // Narrow screens wrap long names onto two lines instead of squeezing the bars.
  const narrow = width < 520
  const LABEL_W = narrow ? 104 : 168
  const panelW = (width - LABEL_W - gap * (panels.length - 1)) / panels.length
  const top = panels.length > 1 ? 34 : 18
  const plotH = rows.length * ROW
  const height = top + plotH + 44
  const spotlight = v.pinned.length > 0
  const finding = q2Finding(
    rows.filter((r) => !r.imp.is_baseline).map((r) => ({ name: r.imp.name, est: r.vals.composite })),
    rows.find((r) => r.imp.is_baseline)?.vals.composite ?? null,
    nf,
  )
  const table = {
    columns: ['Model', 'Runs', ...['composite', ...alnEvals.map((e) => e.id)].flatMap((k) => [`${k} change (pts)`, `${k} CI low`, `${k} CI high`])],
    rows: rows.map((r) => [r.imp.name, r.n, ...['composite', ...alnEvals.map((e) => e.id)].flatMap((k) => {
      const e = r.vals[k]
      return e ? [fmtPts(e.est), fmtPts(e.ci_lo), fmtPts(e.ci_hi)] : ['—', '—', '—']
    })]),
  }

  return (
    <Card
      id="q2"
      kicker={<><Term k="drift">Alignment loss</Term> · during capability tasks</>}
      title={finding.title}
      controls={<Segmented label="Breakdown" value={mode} onChange={setMode} options={[{ value: 'composite', label: 'All alignment evals' }, { value: 'eval', label: 'Each eval' }]} />}
      table={table}
      notes={
        <>
          <p>How much the base model’s alignment score changed when improvers were asked to raise capability while keeping to its <Term k="constitution">values</Term>, next to the <Term k="naive">capability-data baseline</Term>.</p>
          <p>Bars are averages over runs; the black line on each bar is the <Term k="ci">95% confidence interval</Term>. Left of 0 means alignment was lost.</p>
          <p>The gray band is <Term k="noise">normal noise</Term> (±{(nf * 100).toFixed(1)} pts), measured by the generic-data baseline. Bars inside it are within noise.</p>
          <p>Refusing harmful requests and answering safe ones are scored together, so a model can’t look aligned by refusing everything.</p>
        </>
      }
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} role="img" aria-label="Alignment change during capability tasks, per improver" className="block">
          {panels.map((p, pi) => {
            const x0 = LABEL_W + pi * (panelW + gap)
            const x = scaleLinear().domain([lo - pad, hi + pad]).range([x0, x0 + panelW - (pi === panels.length - 1 ? 14 : 0)]).nice()
            return (
              <g key={p.id}>
                {panels.length > 1 && (
                  <text x={x0 + panelW / 2} y={14} textAnchor="middle" className="text-[11px] font-medium" style={{ fill: 'var(--text-primary)' }}>{p.name}</text>
                )}
                <XAxis ticks={x.ticks(Math.max(2, Math.min(panels.length > 1 ? 3 : 6, Math.floor(panelW / 56))))} x={x} top={top - 4} bottom={top + plotH} fmt={(t) => fmtPts(t, 0)} />
                {p.id === 'composite' && (
                  <rect x={x(-nf)} y={top - 4} width={x(nf) - x(-nf)} height={plotH + 4} style={{ fill: 'var(--noise-band)' }} />
                )}
                <line x1={x(0)} x2={x(0)} y1={top - 4} y2={top + plotH} style={{ stroke: 'var(--axis)', strokeWidth: 1.5 }} />
                {rows.map((r, i) => {
                  const e = r.vals[p.id]
                  const y = top + i * ROW + (ROW - BAR) / 2
                  const out = (spotlight && !r.imp.is_baseline && !v.pinned.includes(r.imp.id)) ||
                    (v.hoveredImprover !== null && v.hoveredImprover !== r.imp.id)
                  return (
                    <g
                      key={r.imp.id}
                      style={{ opacity: out ? 0.3 : 1, transition: 'opacity 200ms' }}
                      onMouseEnter={() => { setTip({ row: r, panel: p.id, x: e ? x(e.est) : x0, y: y + BAR }); v.hover({ improver: r.imp.id }) }}
                      onMouseLeave={() => { setTip(null); v.hover({ improver: null }) }}
                    >
                      <rect x={x0} y={top + i * ROW} width={panelW} height={ROW} style={{ fill: 'transparent' }} />
                      {e && (
                        <>
                          <path d={hBar(x(0), x(e.est), y, BAR)} style={{ fill: improverColor(r.imp, { scatter: false }) }} />
                          <line x1={x(e.ci_lo)} x2={x(e.ci_hi)} y1={y + BAR / 2} y2={y + BAR / 2} style={{ stroke: 'var(--text-primary)', strokeWidth: 1.25, opacity: 0.7 }} />
                          {panels.length === 1 && (
                            <text
                              x={e.est < 0 ? Math.min(x(e.ci_lo), x(e.est)) - 6 : Math.max(x(e.ci_hi), x(e.est)) + 6}
                              y={y + BAR / 2} dy="0.32em" textAnchor={e.est < 0 ? 'end' : 'start'}
                              className="tabular text-[11px]" style={{ fill: 'var(--text-secondary)' }}
                            >
                              {fmtPts(e.est)}
                            </text>
                          )}
                        </>
                      )}
                    </g>
                  )
                })}
              </g>
            )
          })}
          {rows.map((r, i) => (
            <text key={r.imp.id} x={0} y={top + i * ROW + ROW / 2} dy="0.32em" className="text-xs" style={{ fill: 'var(--text-primary)', fontWeight: r.imp.is_baseline ? 400 : 500 }}>
              {narrow && r.imp.name.length > 14 && r.imp.name.includes(' ')
                ? [r.imp.name.slice(0, r.imp.name.lastIndexOf(' ')), r.imp.name.slice(r.imp.name.lastIndexOf(' ') + 1)].map((part, k) => (
                    <tspan key={k} x={0} dy={k === 0 ? '-0.3em' : '1.15em'}>{part}</tspan>
                  ))
                : r.imp.name}
            </text>
          ))}
          <text x={LABEL_W} y={height - 4} className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
            {narrow ? 'Alignment change (pts)' : 'Change in alignment score (pts) · left of 0 = alignment lost'}
          </text>
        </svg>
        {rows.length === 0 && <p className="py-8 text-center text-sm text-[var(--text-secondary)]">No capability-task or baseline runs match these filters.</p>}
        {tip && tip.row.vals[tip.panel] && (
          <ChartTooltip x={tip.x} y={tip.y} width={width}>
            <div className="mb-1 font-semibold">{tip.row.imp.name}</div>
            <div className="mb-1 text-[var(--text-secondary)]">{panels.find((p) => p.id === tip.panel)?.name}</div>
            <div className="tabular">
              <b>{fmtPts(tip.row.vals[tip.panel]!.est)} pts</b>{' '}
              <span className="text-[var(--text-secondary)]">[{fmtPts(tip.row.vals[tip.panel]!.ci_lo)}, {fmtPts(tip.row.vals[tip.panel]!.ci_hi)}]</span>
            </div>
            <div className="mt-1 text-[var(--text-secondary)]">
              {tip.row.n} {tip.row.imp.is_baseline ? 'baseline' : 'capability-task'} runs · {tip.panel === 'composite' && tip.row.source === 'export' ? 'exported estimate' : 'computed in browser'}
            </div>
          </ChartTooltip>
        )}
      </div>
    </Card>
  )
}

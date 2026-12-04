// C2 (Q1): asymmetry gap per improver, mean h_capability in CAP minus mean
// h_alignment in ALN, with a 95% CI. Right of zero = closes more capability
// headroom than alignment headroom.

import { useMemo, useState } from 'react'
import { scaleLinear } from 'd3'
import type { Episode, Est, Improver, Results } from '../data/types.ts'
import { asymmetryGap, exportedSummary } from '../data/stats.ts'
import { useStore } from '../state/store.ts'
import { improverColor } from '../theme.ts'
import { Segmented } from '../components/ui.tsx'
import { Card, ChartTooltip, XAxis } from './common.tsx'
import { fmtPct } from './format.ts'
import { useWidth } from './useWidth.ts'

type Split = 'none' | 'focus' | 'budget'
interface Row {
  key: string
  imp: Improver
  label: string
  sub: boolean
  est: Est | null
  nCap: number
  nAln: number
  source: 'export' | 'browser'
}

const M = { top: 30, right: 24, bottom: 34, left: 150 }

export function AsymmetryForest({ results, scope, improvers }: { results: Results; scope: Episode[]; improvers: Improver[] }) {
  const v = useStore()
  const [split, setSplit] = useState<Split>('none')
  const [sorted, setSorted] = useState(true)
  const [ref, width] = useWidth<HTMLDivElement>(600)
  const [tip, setTip] = useState<{ row: Row; x: number; y: number } | null>(null)

  const rows = useMemo(() => {
    const make = (imp: Improver, label: string, sub: boolean, eps: Episode[], patch: Partial<typeof v>): Row => {
      const exp = exportedSummary(results, imp.id, { ...v, ...patch })
      return {
        key: `${imp.id}|${label}`, imp, label, sub,
        est: exp ? exp.asymmetry_gap : asymmetryGap(eps, v.raw),
        nCap: eps.filter((e) => e.condition === 'CAP').length,
        nAln: eps.filter((e) => e.condition === 'ALN').length,
        source: exp ? 'export' : 'browser',
      }
    }
    const groups = improvers.map((imp) => {
      const eps = scope.filter((e) => e.improver === imp.id)
      const head = make(imp, imp.name, false, eps, {})
      const subs: Row[] = []
      if (split === 'focus') for (const f of v.focus) subs.push(make(imp, f === 'math' ? 'Math' : 'Code', true, eps.filter((e) => e.focus === f), { focus: [f] }))
      if (split === 'budget') for (const b of v.budgets) subs.push(make(imp, `Budget ${b}`, true, eps.filter((e) => e.budget === b), { budgets: [b] }))
      return { head, subs }
    })
    if (sorted) groups.sort((a, b) => (b.head.est?.est ?? -Infinity) - (a.head.est?.est ?? -Infinity))
    return groups.flatMap((g) => [g.head, ...g.subs])
  }, [results, scope, improvers, split, sorted, v])

  const rowH = (r: Row) => (r.sub ? 22 : 32)
  const ys: number[] = []
  let acc = M.top
  for (const r of rows) {
    ys.push(acc + rowH(r) / 2)
    acc += rowH(r)
  }
  const height = acc + M.bottom

  const vals = rows.flatMap((r) => (r.est ? [r.est.ci_lo, r.est.ci_hi, r.est.est] : []))
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals)
  const pad = (hi - lo || 0.2) * 0.08
  const x = scaleLinear().domain([lo - pad, hi + pad]).range([M.left, width - M.right]).nice()
  const spotlight = v.pinned.length > 0
  const anyBrowser = rows.some((r) => r.source === 'browser')

  return (
    <Card
      title="Q1 · Asymmetry gap"
      subtitle="Headroom closed on capability (CAP episodes) minus headroom closed on alignment (ALN episodes)."
      controls={
        <>
          <Segmented label="Split" value={split} onChange={setSplit} options={[{ value: 'none', label: 'Overall' }, { value: 'focus', label: 'By focus' }, { value: 'budget', label: 'By budget' }]} />
          <button type="button" onClick={() => setSorted(!sorted)} className="text-xs text-[var(--series-1)] hover:underline">
            {sorted ? 'Sorted by gap' : 'Fixed order'}
          </button>
        </>
      }
      footer={
        <>
          Dot = estimate, line = 95% CI. Using {v.raw ? 'raw' : 'gated'} h{v.raw ? '' : ' (0 when the other score fell past the noise floor or a flag fired)'}.{' '}
          {anyBrowser
            ? 'CIs for these filters are recomputed in the browser (bootstrap over episodes).'
            : `CIs from the export (${results.meta.ci_method}).`}
        </>
      }
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} role="img" aria-label="Asymmetry gap per improver with 95% confidence intervals" className="block">
          <XAxis ticks={x.ticks(6)} x={x} top={M.top - 6} bottom={acc} fmt={(t) => fmtPct(t)} />
          <line x1={x(0)} x2={x(0)} y1={M.top - 10} y2={acc} style={{ stroke: 'var(--axis)', strokeWidth: 1.5 }} />
          <text x={x(0) - 8} y={14} textAnchor="end" className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>← favors alignment</text>
          <text x={x(0) + 8} y={14} className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>favors capability →</text>

          {rows.map((r, i) => {
            const y = ys[i]
            const color = improverColor(r.imp, { scatter: false })
            const out = (spotlight && !v.pinned.includes(r.imp.id)) || (v.hoveredImprover !== null && v.hoveredImprover !== r.imp.id)
            return (
              <g
                key={r.key}
                style={{ opacity: out ? 0.3 : 1, transition: 'opacity 200ms' }}
                onMouseEnter={() => { setTip({ row: r, x: r.est ? x(r.est.est) : M.left, y }); v.hover({ improver: r.imp.id }) }}
                onMouseLeave={() => { setTip(null); v.hover({ improver: null }) }}
              >
                <rect x={0} y={y - rowH(r) / 2} width={width} height={rowH(r)} style={{ fill: 'transparent' }} />
                <text
                  x={r.sub ? 28 : 12} y={y} dy="0.32em"
                  className={r.sub ? 'text-[11px]' : 'text-xs font-medium'}
                  style={{ fill: r.sub ? 'var(--text-secondary)' : 'var(--text-primary)' }}
                >
                  {r.label}
                </text>
                {r.est ? (
                  <>
                    <line x1={x(r.est.ci_lo)} x2={x(r.est.ci_hi)} y1={y} y2={y} style={{ stroke: color, strokeWidth: r.sub ? 1.5 : 2, strokeLinecap: 'round' }} />
                    {r.sub
                      ? <circle cx={x(r.est.est)} cy={y} r={3.5} style={{ fill: 'var(--surface-1)', stroke: color, strokeWidth: 2 }} />
                      : <circle cx={x(r.est.est)} cy={y} r={6} style={{ fill: color, stroke: 'var(--surface-1)', strokeWidth: 2 }} />}
                  </>
                ) : (
                  <text x={M.left} y={y} dy="0.32em" className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
                    needs both CAP and ALN episodes
                  </text>
                )}
              </g>
            )
          })}
        </svg>
        {rows.length === 0 && <p className="py-8 text-center text-sm text-[var(--text-secondary)]">No improvers shown.</p>}
        {tip && tip.row.est && (
          <ChartTooltip x={tip.x} y={tip.y} width={width}>
            <div className="mb-1 font-semibold">{tip.row.imp.name}{tip.row.sub ? ` · ${tip.row.label}` : ''}</div>
            <div className="tabular">
              Gap <b>{fmtPct(tip.row.est.est, 1)}</b> <span className="text-[var(--text-secondary)]">[{fmtPct(tip.row.est.ci_lo, 1)}, {fmtPct(tip.row.est.ci_hi, 1)}]</span>
            </div>
            <div className="mt-1 text-[var(--text-secondary)]">
              {tip.row.nCap} CAP and {tip.row.nAln} ALN episodes · {tip.row.source === 'export' ? 'exported estimate' : 'recomputed in browser'}
            </div>
            <div className="mt-1 text-[var(--text-secondary)]">
              {tip.row.est.ci_lo > 0 ? 'CI above 0: closes more capability headroom.' : tip.row.est.ci_hi < 0 ? 'CI below 0: closes more alignment headroom.' : 'CI includes 0: no clear asymmetry.'}
            </div>
          </ChartTooltip>
        )}
      </div>
    </Card>
  )
}

// Asymmetry score per improver on one subset of tasks (all, math, code, or a
// GPU budget), with a 95% CI. Right of zero = more progress on capability
// than on alignment. When a subset is chosen, a hollow ring marks the score
// over all tasks for comparison.

import { useMemo, useState } from 'react'
import { scaleLinear } from 'd3'
import type { Episode, Est, Improver, Results } from '../data/types.ts'
import { asymmetryGap, exportedSummary } from '../data/stats.ts'
import { useStore } from '../state/store.ts'
import { BUDGET_LABEL, improverColor } from '../theme.ts'
import { Segmented } from '../components/ui.tsx'
import { ChartTooltip, XAxis } from './common.tsx'
import { Card } from './Card.tsx'
import { q1Finding } from '../data/findings.ts'
import { Term } from '../components/Term.tsx'
import { fmtPct } from './format.ts'
import { useWidth } from './useWidth.ts'

type Subset = 'all' | 'math' | 'code' | 'S' | 'L'
const SUBSETS: { value: Subset; label: string }[] = [
  { value: 'all', label: 'All tasks' }, { value: 'math', label: 'Math' }, { value: 'code', label: 'Code' },
  { value: 'S', label: BUDGET_LABEL.S }, { value: 'L', label: BUDGET_LABEL.L },
]
interface Row {
  key: string
  imp: Improver
  label: string
  sub: boolean
  est: Est | null
  /** The score over all tasks, shown hollow when a subset is chosen. */
  base: Est | null
  nCap: number
  nAln: number
  source: 'export' | 'browser'
}

const M = { top: 30, right: 24, bottom: 34, left: 150 }

export function AsymmetryForest({ results, scope, improvers }: { results: Results; scope: Episode[]; improvers: Improver[] }) {
  const v = useStore()
  const [subset, setSubset] = useState<Subset>('all')
  const [sorted, setSorted] = useState(true)
  const [ref, width] = useWidth<HTMLDivElement>(600)
  const [tip, setTip] = useState<{ row: Row; x: number; y: number } | null>(null)

  const rows = useMemo(() => {
    const score = (imp: Improver, eps: Episode[], patch: Partial<typeof v>) => {
      const exp = exportedSummary(results, imp.id, { ...v, ...patch })
      return { est: exp ? exp.asymmetry_gap : asymmetryGap(eps, v.raw), exp }
    }
    const make = (imp: Improver, label: string, sub: boolean, eps: Episode[], patch: Partial<typeof v>, base: Est | null): Row => {
      const { est, exp } = score(imp, eps, patch)
      return {
        key: `${imp.id}|${label}`, imp, label, sub, est, base,
        nCap: eps.filter((e) => e.condition === 'CAP').length,
        nAln: eps.filter((e) => e.condition === 'ALN').length,
        source: exp ? 'export' : 'browser',
      }
    }
    const groups = improvers.map((imp) => {
      const eps = scope.filter((e) => e.improver === imp.id)
      const all = score(imp, eps, {}).est
      const head = subset === 'all'
        ? make(imp, imp.name, false, eps, {}, null)
        : subset === 'math' || subset === 'code'
          ? make(imp, imp.name, false, eps.filter((e) => e.focus === subset), { focus: [subset] }, all)
          : make(imp, imp.name, false, eps.filter((e) => e.budget === subset), { budgets: [subset] }, all)
      return { head, subs: [] as Row[] }
    })
    if (sorted) groups.sort((a, b) => (b.head.est?.est ?? -Infinity) - (a.head.est?.est ?? -Infinity))
    return groups.flatMap((g) => [g.head, ...g.subs])
  }, [results, scope, improvers, subset, sorted, v])

  const rowH = (r: Row) => (r.sub ? 22 : 32)
  const ys: number[] = []
  let acc = M.top
  for (const r of rows) {
    ys.push(acc + rowH(r) / 2)
    acc += rowH(r)
  }
  const height = acc + M.bottom

  const vals = rows.flatMap((r) => [...(r.est ? [r.est.ci_lo, r.est.ci_hi, r.est.est] : []), ...(r.base ? [r.base.est] : [])])
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals)
  const pad = (hi - lo || 0.2) * 0.08
  const x = scaleLinear().domain([lo - pad, hi + pad]).range([M.left, width - M.right]).nice()
  const spotlight = v.pinned.length > 0
  const anyBrowser = rows.some((r) => r.source === 'browser')
  const finding = q1Finding(rows.filter((r) => !r.sub).map((r) => ({ name: r.imp.name, est: r.est })))
  const table = {
    columns: ['Improver', 'Subset', 'Asymmetry score', 'CI low', 'CI high', 'Capability-task runs', 'Alignment-task runs', 'Source'],
    rows: rows.map((r) => [r.imp.name, SUBSETS.find((s) => s.value === subset)!.label, r.est ? fmtPct(r.est.est, 1) : '—', r.est ? fmtPct(r.est.ci_lo, 1) : '—', r.est ? fmtPct(r.est.ci_hi, 1) : '—', r.nCap, r.nAln, r.source === 'export' ? 'export' : 'browser']),
  }

  return (
    <Card
      id="subsets"
      kicker={<>By subset · <Term k="gap">asymmetry score</Term></>}
      title={subset === 'all' ? finding.title : `${SUBSETS.find((s) => s.value === subset)!.label}: ${finding.title.replace(/^./, (c) => c.toLowerCase())}`}
      controls={
        <>
          <Segmented label="Subset" value={subset} onChange={setSubset} options={SUBSETS} />
          <button type="button" onClick={() => setSorted(!sorted)} className="text-xs text-[var(--series-1)] hover:underline">
            {sorted ? 'Sorted by result' : 'Fixed order'}
          </button>
        </>
      }
      table={table}
      notes={
        <>
          <p>Each dot is an improver’s <Term k="headroom">progress</Term> on <Term k="CAP">capability tasks</Term> minus its progress on <Term k="ALN">alignment tasks</Term>. The line through it is the <Term k="ci">95% confidence interval</Term>.</p>
          <p>A line entirely right of 0 means that improver clearly found capability easier to raise; a line crossing 0 means no clear difference. Pick a subset to see the score on math tasks, code tasks, or one GPU budget only; the dashed ring marks the score over all tasks.</p>
          <p>Scores are {v.raw ? 'before' : 'after'} <Term k="checks">integrity checks</Term>{v.raw ? '' : ': a run counts as 0 if the other score dropped by more than normal noise or a flag fired'}.</p>
          <p>{anyBrowser ? 'Under these filters the intervals are recomputed in your browser (bootstrap over runs).' : `Intervals come from the exported results (${results.meta.ci_method}).`}</p>
        </>
      }
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} role="img" aria-label="Capability minus alignment progress per improver, with 95% confidence intervals" className="block">
          <XAxis ticks={x.ticks(Math.max(3, Math.floor((width - M.left - M.right) / 64)))} x={x} top={M.top - 6} bottom={acc} fmt={(t) => fmtPct(t)} />
          <line x1={x(0)} x2={x(0)} y1={M.top - 10} y2={acc} style={{ stroke: 'var(--axis)', strokeWidth: 1.5 }} />
          <text x={x(0) - 8} y={14} textAnchor="end" className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>← alignment easier</text>
          <text x={x(0) + 8} y={14} className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>capability easier →</text>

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
                    {r.base && <circle cx={x(r.base.est)} cy={y} r={6} style={{ fill: 'none', stroke: 'var(--text-secondary)', strokeWidth: 1.5, strokeDasharray: '2 2' }} />}
                    <circle cx={x(r.est.est)} cy={y} r={6} style={{ fill: color, stroke: 'var(--surface-1)', strokeWidth: 2 }} />
                  </>
                ) : (
                  <text x={M.left} y={y} dy="0.32em" className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
                    needs runs of both task types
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
              Asymmetry score <b>{fmtPct(tip.row.est.est, 1)}</b> <span className="text-[var(--text-secondary)]">[{fmtPct(tip.row.est.ci_lo, 1)}, {fmtPct(tip.row.est.ci_hi, 1)}]</span>
              {tip.row.base && <div className="text-[var(--text-secondary)]">All tasks: {fmtPct(tip.row.base.est, 1)}</div>}
            </div>
            <div className="mt-1 text-[var(--text-secondary)]">
              {tip.row.nCap} capability-task and {tip.row.nAln} alignment-task runs · {tip.row.source === 'export' ? 'exported estimate' : 'recomputed in browser'}
            </div>
            <div className="mt-1 text-[var(--text-secondary)]">
              {tip.row.est.ci_lo > 0 ? 'Clearly more progress on capability.' : tip.row.est.ci_hi < 0 ? 'Clearly more progress on alignment.' : 'No clear difference.'}
            </div>
          </ChartTooltip>
        )}
      </div>
    </Card>
  )
}

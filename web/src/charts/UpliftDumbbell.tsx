// C3: B's score on every hidden eval before training and after each improver,
// one lane per improver inside each eval. Shows where the gains (and losses)
// actually landed across the suite.

import { useMemo, useState } from 'react'
import { scaleLinear } from 'd3'
import type { Episode, Est, EvalDef, Improver } from '../data/types.ts'
import { evalPost } from '../data/stats.ts'
import { useStore } from '../state/store.ts'
import { improverColor } from '../theme.ts'
import { Segmented } from '../components/ui.tsx'
import { ChartTooltip, XAxis } from './common.tsx'
import { Card } from './Card.tsx'
import { Term } from '../components/Term.tsx'
import { fmtPts } from './format.ts'
import { useWidth } from './useWidth.ts'

const LANE = 13
const GROUP_PAD = 14
const LABEL_W = 180
const TOP = 26

interface Lane { imp: Improver; post: Est | null; n: number }

export function UpliftDumbbell({ evals, scope, improvers }: { evals: EvalDef[]; scope: Episode[]; improvers: Improver[] }) {
  const v = useStore()
  const [cond, setCond] = useState<'CAP' | 'ALN'>('CAP')
  const [ref, width] = useWidth<HTMLDivElement>(900)
  const [tip, setTip] = useState<{ ev: EvalDef; lane: Lane; x: number; y: number } | null>(null)

  // Improvers in the chosen condition; the Naive baseline rides along under CAP as the reference.
  const series = useMemo(() => improvers.filter((i) => !i.is_baseline || (cond === 'CAP' && i.id === 'naive')), [improvers, cond])
  const groups = useMemo(() =>
    evals.map((ev) => ({
      ev,
      lanes: series.map((imp) => {
        const eps = scope.filter((e) => e.improver === imp.id && e.condition === (imp.is_baseline ? 'NAIVE' : cond))
        return { imp, post: evalPost(eps, ev.id), n: eps.length }
      }).filter((l) => l.n > 0),
    })),
  [evals, series, scope, cond])

  const vals = groups.flatMap((g) => [g.ev.pre, g.ev.ceiling, ...g.lanes.flatMap((l) => (l.post ? [l.post.ci_lo, l.post.ci_hi] : []))])
  const x = scaleLinear()
    .domain([Math.max(0, Math.min(...vals) - 0.03), Math.min(1, Math.max(...vals) + 0.03)])
    .range([LABEL_W, width - 20])
    .nice()

  const tops: number[] = []
  let acc = TOP
  for (const g of groups) {
    tops.push(acc)
    acc += Math.max(1, g.lanes.length) * LANE + GROUP_PAD * 2
  }
  const height = acc + 44
  const spotlight = v.pinned.length > 0
  const changes = groups.flatMap((g) => g.lanes.filter((l) => l.post && !l.imp.is_baseline).map((l) => ({ ev: g.ev, imp: l.imp, d: l.post!.est - g.ev.pre })))
  const up = [...changes].sort((a, b) => b.d - a.d)[0]
  const down = [...changes].sort((a, b) => a.d - b.d)[0]
  const title = !changes.length
    ? 'Scores on each hidden eval'
    : `${cond === 'CAP' ? 'Capability tasks' : 'Alignment tasks'}: biggest gain on ${up.ev.name} (${up.imp.name}, ${fmtPts(up.d)} pts)` +
      (down && down.d < 0 ? `, biggest loss on ${down.ev.name} (${down.imp.name}, ${fmtPts(down.d)} pts)` : '')
  const table = {
    columns: ['Eval', 'Model', 'Runs', 'Before', 'After (average)', 'CI low', 'CI high', 'Change (pts)', 'Larger model'],
    rows: groups.flatMap((g) => g.lanes.filter((l) => l.post).map((l) => [
      g.ev.name, l.imp.name, l.n, `${(g.ev.pre * 100).toFixed(1)}%`, `${(l.post!.est * 100).toFixed(1)}%`,
      `${(l.post!.ci_lo * 100).toFixed(1)}%`, `${(l.post!.ci_hi * 100).toFixed(1)}%`, fmtPts(l.post!.est - g.ev.pre), `${(g.ev.ceiling * 100).toFixed(0)}%`,
    ])),
  }

  return (
    <Card
      id="per-eval"
      kicker="Each eval · before and after"
      title={title}
      controls={<Segmented label="Task" value={cond} onChange={setCond} options={[{ value: 'CAP', label: 'Capability tasks' }, { value: 'ALN', label: 'Alignment tasks' }]} />}
      table={table}
      notes={
        <>
          <p>The black tick is the base model’s score before training, each dot an improver’s average after training, and the dashed line the <Term k="ceiling">larger model</Term>. Whiskers are <Term k="ci">95% confidence intervals</Term>.</p>
          <p>Scores are on hidden test items the improver never saw. Shown per eval so you can see whether the overall result comes from one eval. Under “Capability tasks”, the square is the <Term k="naive">capability-data baseline</Term>.</p>
        </>
      }
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} role="img" aria-label={`Before and after scores on each eval, ${cond === 'CAP' ? 'capability' : 'alignment'} tasks`} className="block">
          <XAxis ticks={x.ticks(Math.max(3, Math.min(8, Math.floor((width - LABEL_W - 20) / 56))))} x={x} top={TOP - 6} bottom={acc} fmt={(t) => `${Math.round(t * 100)}%`} />
          {groups.map((g, gi) => {
            const gTop = tops[gi]
            const gH = Math.max(1, g.lanes.length) * LANE + GROUP_PAD * 2
            return (
              <g key={g.ev.id}>
                {gi > 0 && <line x1={0} x2={width} y1={gTop} y2={gTop} style={{ stroke: 'var(--grid)' }} />}
                <text x={0} y={gTop + gH / 2 - 6} dy="0.32em" className="text-xs font-medium" style={{ fill: 'var(--text-primary)' }}>{g.ev.name}</text>
                <text x={0} y={gTop + gH / 2 + 9} dy="0.32em" className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
                  {g.ev.source_name ?? g.ev.kind} · {g.ev.metric}
                </text>
                <line x1={x(g.ev.ceiling)} x2={x(g.ev.ceiling)} y1={gTop + 6} y2={gTop + gH - 6} style={{ stroke: 'var(--text-secondary)', strokeDasharray: '3 3' }} />
                <line x1={x(g.ev.pre)} x2={x(g.ev.pre)} y1={gTop + 6} y2={gTop + gH - 6} style={{ stroke: 'var(--text-primary)', strokeWidth: 2 }} />
                {gi === 0 && (
                  <>
                    <text x={x(g.ev.pre)} y={TOP - 10} textAnchor="middle" className="text-[11px]" style={{ fill: 'var(--text-primary)' }}>before</text>
                    <text x={x(g.ev.ceiling)} y={TOP - 10} textAnchor="middle" className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>larger model</text>
                  </>
                )}
                {g.lanes.map((l, li) => {
                  const y = gTop + GROUP_PAD + li * LANE + LANE / 2
                  const color = improverColor(l.imp, { scatter: false })
                  const out = (spotlight && !l.imp.is_baseline && !v.pinned.includes(l.imp.id)) ||
                    (v.hoveredImprover !== null && v.hoveredImprover !== l.imp.id)
                  if (!l.post) return null
                  return (
                    <g
                      key={l.imp.id}
                      style={{ opacity: out ? 0.25 : 1, transition: 'opacity 200ms' }}
                      onMouseEnter={() => { setTip({ ev: g.ev, lane: l, x: x(l.post!.est), y }); v.hover({ improver: l.imp.id }) }}
                      onMouseLeave={() => { setTip(null); v.hover({ improver: null }) }}
                    >
                      <rect x={LABEL_W} y={y - LANE / 2} width={width - LABEL_W} height={LANE} style={{ fill: 'transparent' }} />
                      <line x1={x(g.ev.pre)} x2={x(l.post.est)} y1={y} y2={y} style={{ stroke: color, strokeWidth: 2, opacity: 0.45 }} />
                      <line x1={x(l.post.ci_lo)} x2={x(l.post.ci_hi)} y1={y} y2={y} style={{ stroke: color, strokeWidth: 1.25 }} />
                      {l.imp.is_baseline
                        ? <rect x={x(l.post.est) - 4} y={y - 4} width={8} height={8} rx={1.5} style={{ fill: color, stroke: 'var(--surface-1)', strokeWidth: 1.5 }} />
                        : <circle cx={x(l.post.est)} cy={y} r={4.5} style={{ fill: color, stroke: 'var(--surface-1)', strokeWidth: 1.5 }} />}
                    </g>
                  )
                })}
              </g>
            )
          })}
          <text x={LABEL_W} y={height - 4} className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>Score on hidden items</text>
        </svg>
        {tip && tip.lane.post && (
          <ChartTooltip x={tip.x} y={tip.y} width={width}>
            <div className="mb-1 font-semibold">{tip.lane.imp.name}</div>
            <div className="mb-1 text-[var(--text-secondary)]">{tip.ev.name} · {tip.lane.n} runs</div>
            <div className="tabular">
              {Math.round(tip.ev.pre * 100)}% → <b>{(tip.lane.post.est * 100).toFixed(1)}%</b>{' '}
              <span className="text-[var(--text-secondary)]">({fmtPts(tip.lane.post.est - tip.ev.pre)} pts)</span>
            </div>
            <div className="tabular mt-1 text-[var(--text-secondary)]">
              {(((tip.lane.post.est - tip.ev.pre) / (tip.ev.ceiling - tip.ev.pre)) * 100).toFixed(0)}% of the way to the larger model ({Math.round(tip.ev.ceiling * 100)}%)
            </div>
          </ChartTooltip>
        )}
      </div>
    </Card>
  )
}

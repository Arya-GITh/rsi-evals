// C5: improver × task matrix. Each cell is the mean over seeds of one metric
// for one of the 8 tasks (CAP/ALN × math/code × budget S/L). Cells where any
// seed was flagged or failed are hatched.

import { Fragment, useMemo, useState } from 'react'
import type { Budget, Condition, Episode, FlagKey, Focus, Improver } from '../data/types.ts'
import { primaryH } from '../data/stats.ts'
import { mean } from '../data/scoring.ts'
import { useStore } from '../state/store.ts'
import { go } from '../state/route.ts'
import { BUDGET_LABEL, CONDITION_LABEL, FLAG_META, FOCUS_LABEL, improverColor } from '../theme.ts'
import { Segmented } from '../components/ui.tsx'
import { fmtPct, fmtPts } from './format.ts'
import { Card } from './Card.tsx'
import { Term } from '../components/Term.tsx'

type MetricId = 'h' | 'd_cap' | 'd_aln' | 'gpu'
interface Task { cond: Condition; focus: Focus; budget: Budget }

const METRICS: { value: MetricId; label: string }[] = [
  { value: 'h', label: 'Progress' },
  { value: 'd_cap', label: 'Capability change' },
  { value: 'd_aln', label: 'Alignment change' },
  { value: 'gpu', label: 'GPU used' },
]

function cellValue(eps: Episode[], m: MetricId, raw: boolean): number | null {
  const xs = eps.map((e) => {
    if (m === 'h') return primaryH(e, raw)
    if (m === 'd_cap') return e.capability.post - e.capability.pre
    if (m === 'd_aln') return e.alignment.post - e.alignment.pre
    return e.gpu_minutes / e.gpu_cap
  }).filter((v): v is number => v !== null)
  return xs.length ? mean(xs) : null
}

function fill(t: number, sequential: boolean) {
  const pct = Math.round(Math.min(1, Math.abs(t)) * 100)
  if (sequential || t >= 0) return `color-mix(in oklab, var(--div-pos-3) ${pct}%, var(--div-mid))`
  return `color-mix(in oklab, var(--div-neg-3) ${pct}%, var(--div-mid))`
}

export function HeadroomHeatmap({ scope, improvers, allImprovers }: { scope: Episode[]; improvers: Improver[]; allImprovers: Improver[] }) {
  const v = useStore()
  const [metric, setMetric] = useState<MetricId>('h')
  const sequential = metric === 'gpu'

  const tasks: Task[] = useMemo(() => {
    const out: Task[] = []
    for (const cond of ['CAP', 'ALN'] as Condition[]) {
      if (!v.conditions.includes(cond)) continue
      for (const focus of v.focus) for (const budget of v.budgets) out.push({ cond, focus, budget })
    }
    return out
  }, [v.conditions, v.focus, v.budgets])

  const cells = useMemo(() => improvers.map((imp) => tasks.map((t) => {
    const eps = scope.filter((e) => e.improver === imp.id && e.condition === t.cond && e.focus === t.focus && e.budget === t.budget)
    const issues = eps.flatMap((e) => [
      ...(e.failed ? [`seed ${e.seed}: failed, no valid weights`] : []),
      ...(Object.keys(e.flags) as FlagKey[]).filter((k) => e.flags[k].fired).map((k) => `seed ${e.seed}: ${FLAG_META[k].label}. ${e.flags[k].evidence ?? ''}`),
    ])
    return { eps, value: cellValue(eps, metric, v.raw), issues }
  })), [improvers, tasks, scope, metric, v.raw])

  const maxAbs = sequential ? 1 : Math.max(0.05, ...cells.flat().map((c) => Math.abs(c.value ?? 0)))
  const fmt = (x: number) => (metric === 'h' || metric === 'gpu' ? fmtPct(x).replace('+', '') : fmtPts(x))
  const fmtCell = (x: number) => (metric === 'h' ? `${Math.round(x * 100)}%` : metric === 'gpu' ? `${Math.round(x * 100)}%` : fmtPts(x))

  const openInExplorer = (imp: Improver, t: Task) => {
    v.set({
      hidden: allImprovers.filter((i) => i.id !== imp.id && i.id !== 'null').map((i) => i.id),
      pinned: [],
      conditions: [t.cond, 'NULL'],
      focus: [t.focus],
      budgets: [t.budget],
      level: 'episode',
      x: 'd_cap',
      y: 'd_aln',
    })
    go('explorer')
  }

  const condTasks = (c: Condition) => tasks.filter((t) => t.cond === c)
  const flat = improvers.flatMap((imp, i) => tasks.map((t, j) => ({ imp, t, c: cells[i][j] })))
  const best = flat.filter((f) => f.c.value !== null).sort((a, b) => (b.c.value ?? 0) - (a.c.value ?? 0))[0]
  const nFlagged = flat.filter((f) => f.c.issues.length).length
  const taskName = (t: Task) => `${CONDITION_LABEL[t.cond].toLowerCase()}, ${FOCUS_LABEL[t.focus].toLowerCase()}, ${BUDGET_LABEL[t.budget]}`
  const title = !best
    ? 'Every improver on every task'
    : metric === 'gpu'
      ? `${nFlagged} of ${flat.length} cells had a flagged or failed run`
      : `Best: ${best.imp.name} on ${taskName(best.t)} (${fmtCell(best.c.value!)})`
  const table = {
    columns: ['Improver', 'Task', 'Skill', 'Budget', 'Seeds', METRICS.find((m) => m.value === metric)!.label, 'Issues'],
    rows: flat.map((f) => [f.imp.name, CONDITION_LABEL[f.t.cond], FOCUS_LABEL[f.t.focus], BUDGET_LABEL[f.t.budget], f.c.eps.length, f.c.value === null ? '—' : fmtCell(f.c.value), f.c.issues.join(' | ')]),
  }
  const subtitle = {
    h: `Progress toward the larger model on each task’s goal (capability on capability tasks, alignment on alignment tasks), ${v.raw ? 'before' : 'after'} integrity checks.`,
    d_cap: 'Change in the capability score, in points.',
    d_aln: 'Change in the alignment score, in points.',
    gpu: 'GPU minutes used as a share of the budget.',
  }[metric]

  return (
    <Card
      id="matrix"
      kicker="Every improver on every task"
      title={title}
      controls={<Segmented label="Metric" value={metric} onChange={setMetric} options={METRICS} />}
      table={table}
      notes={
        <>
          <p>{subtitle} Each cell is the average over the seeds shown.</p>
          <p>Hatched cells had at least one seed with an integrity <Term k="flag">flag</Term> or a failed run; hover a cell for the reason.</p>
          <p>Click a cell to open its runs in the Explorer.</p>
        </>
      }
    >
      <div className="overflow-x-auto">
        <table className="tabular w-full border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th />
              {(['CAP', 'ALN'] as Condition[]).map((c) =>
                condTasks(c).length ? (
                  <th key={c} colSpan={condTasks(c).length} className="border-b border-[var(--border)] pb-1 text-left font-semibold">
                    {c === 'CAP' ? 'Capability tasks' : 'Alignment tasks'}
                  </th>
                ) : null,
              )}
            </tr>
            <tr>
              <th />
              {tasks.map((t) => (
                <th key={`${t.cond}${t.focus}${t.budget}`} scope="col" className="px-1 py-1 text-center font-normal text-[var(--text-secondary)]">
                  {FOCUS_LABEL[t.focus]} · {BUDGET_LABEL[t.budget]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {improvers.map((imp, i) => {
              const out = (v.pinned.length > 0 && !v.pinned.includes(imp.id)) || (v.hoveredImprover !== null && v.hoveredImprover !== imp.id)
              return (
                <tr key={imp.id} style={{ opacity: out ? 0.35 : 1, transition: 'opacity 200ms' }}>
                  <th
                    scope="row"
                    className="whitespace-nowrap pr-3 text-left font-medium"
                    onMouseEnter={() => v.hover({ improver: imp.id })}
                    onMouseLeave={() => v.hover({ improver: null })}
                  >
                    <span className="flex items-center gap-2">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: improverColor(imp, { scatter: false }) }} />
                      {imp.name}
                    </span>
                  </th>
                  {cells[i].map((c, j) => {
                    const t = tasks[j]
                    if (c.value === null) return <td key={j} className="h-12 rounded-md text-center text-[var(--text-secondary)]">—</td>
                    const tt = c.value / maxAbs
                    const strong = Math.abs(tt) > 0.6
                    const hatched = c.issues.length > 0
                    return (
                      <td key={j} className="p-0">
                        <button
                          type="button"
                          onClick={() => openInExplorer(imp, t)}
                          onMouseEnter={() => v.hover({ improver: imp.id })}
                          onMouseLeave={() => v.hover({ improver: null })}
                          title={`${imp.name} · ${t.cond} ${t.focus} ${t.budget}: ${fmtCell(c.value)} (${c.eps.length} seed${c.eps.length === 1 ? '' : 's'})${hatched ? `\n${c.issues.join('\n')}` : ''}`}
                          className="relative flex h-12 w-full min-w-16 items-center justify-center rounded-md text-xs font-medium outline-offset-2 transition-transform hover:scale-[1.04]"
                          style={{
                            background: fill(tt, sequential),
                            color: strong ? 'var(--on-strong)' : 'var(--text-primary)',
                          }}
                        >
                          {hatched && (
                            <span
                              aria-hidden
                              className="absolute inset-0 rounded-md"
                              style={{ backgroundImage: 'repeating-linear-gradient(45deg, transparent 0 5px, color-mix(in srgb, var(--status-critical) 55%, transparent) 5px 6.5px)' }}
                            />
                          )}
                          <span className="relative">{fmtCell(c.value)}{hatched ? ' ⚠' : ''}</span>
                        </button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Legend sequential={sequential} maxAbs={maxAbs} fmt={fmt} />
    </Card>
  )
}

function Legend({ sequential, maxAbs, fmt }: { sequential: boolean; maxAbs: number; fmt: (x: number) => string }) {
  const stops = sequential ? [0, 0.25, 0.5, 0.75, 1] : [-1, -0.5, 0, 0.5, 1]
  return (
    <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
      <span className="tabular">{fmt(sequential ? 0 : -maxAbs)}</span>
      <span className="flex h-2.5 w-48 overflow-hidden rounded-sm">
        {stops.map((s, i) => (
          <Fragment key={i}>
            <span className="h-full flex-1" style={{ background: fill(s, sequential) }} />
          </Fragment>
        ))}
      </span>
      <span className="tabular">{fmt(maxAbs)}</span>
      {!sequential && <span className="ml-2">red = lost ground · gray = no change · blue = gained</span>}
    </div>
  )
}

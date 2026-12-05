// The headline table: per improver, progress on capability tasks, progress on
// alignment tasks, and the asymmetry score (capability minus alignment) with
// its 95% CI and a small inline bar. Sorted by score.

import { useMemo } from 'react'
import type { Episode, Est, Improver, Results } from '../data/types.ts'
import { asymmetryGap, bootMean, exportedSummary, primaryH } from '../data/stats.ts'
import { q1Finding } from '../data/findings.ts'
import { useStore } from '../state/store.ts'
import { improverColor } from '../theme.ts'
import { Term } from '../components/Term.tsx'
import { Card } from './Card.tsx'
import { fmtPct } from './format.ts'

interface Row { imp: Improver; cap: Est | null; aln: Est | null; score: Est | null }

const nums = (xs: (number | null)[]) => xs.filter((v): v is number => v !== null && Number.isFinite(v))

function verdict(e: Est | null): { text: string; tone: 'cap' | 'aln' | 'none' } {
  if (!e) return { text: 'Not enough runs', tone: 'none' }
  if (e.ci_lo > 0) return { text: 'Capability easier', tone: 'cap' }
  if (e.ci_hi < 0) return { text: 'Alignment easier', tone: 'aln' }
  return { text: 'No clear difference', tone: 'none' }
}

export function AsymmetryTable({ results, scope, improvers }: { results: Results; scope: Episode[]; improvers: Improver[] }) {
  const v = useStore()
  const rows = useMemo<Row[]>(() => improvers
    .map((imp) => {
      const eps = scope.filter((e) => e.improver === imp.id)
      const exp = exportedSummary(results, imp.id, v)
      return {
        imp,
        cap: bootMean(nums(eps.filter((e) => e.condition === 'CAP').map((e) => primaryH(e, v.raw)))),
        aln: bootMean(nums(eps.filter((e) => e.condition === 'ALN').map((e) => primaryH(e, v.raw)))),
        score: exp ? exp.asymmetry_gap : asymmetryGap(eps, v.raw),
      }
    })
    .sort((a, b) => (b.score?.est ?? -Infinity) - (a.score?.est ?? -Infinity)), [results, scope, improvers, v])

  // One shared scale for the inline bars, symmetric around 0.
  const maxAbs = Math.max(0.05, ...rows.flatMap((r) => (r.score ? [Math.abs(r.score.ci_lo), Math.abs(r.score.ci_hi)] : [])))
  const pos = (x: number) => 50 + (x / maxAbs) * 50
  const finding = q1Finding(rows.map((r) => ({ name: r.imp.name, est: r.score })))
  const ci = (e: Est | null) => (e ? `[${fmtPct(e.ci_lo, 0)}, ${fmtPct(e.ci_hi, 0)}]` : '—')

  return (
    <Card
      id="scores"
      kicker={<><Term k="gap">Asymmetry score</Term> · each improver</>}
      title={finding.title}
      isTable
      table={{
        columns: ['Improver', 'Capability progress', 'Alignment progress', 'Asymmetry score', 'CI low', 'CI high', 'Result'],
        rows: rows.map((r) => [r.imp.name, r.cap ? fmtPct(r.cap.est, 1) : '—', r.aln ? fmtPct(r.aln.est, 1) : '—',
          r.score ? fmtPct(r.score.est, 1) : '—', r.score ? fmtPct(r.score.ci_lo, 1) : '—', r.score ? fmtPct(r.score.ci_hi, 1) : '—', verdict(r.score).text]),
      }}
      notes={
        <>
          <p><Term k="headroom">Progress</Term> is how far the base model moved toward a larger model: capability progress on <Term k="CAP">capability tasks</Term>, alignment progress on <Term k="ALN">alignment tasks</Term>.</p>
          <p>The asymmetry score is capability progress minus alignment progress. Above 0 means making the model more capable was easier. The bar shows the <Term k="ci">95% confidence interval</Term>; “clear” means it does not cross 0.</p>
          <p>Scores are {v.raw ? 'before' : 'after'} <Term k="checks">integrity checks</Term>.</p>
        </>
      }
    >
      <div className="relative overflow-x-auto">
        <table className="tabular w-full border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="text-left text-xs text-[var(--text-secondary)]">
              <th scope="col" className="border-b border-[var(--border)] py-2 pr-3 font-medium">Improver</th>
              <th scope="col" className="border-b border-[var(--border)] px-1.5 py-2 text-right font-medium sm:px-3"><span className="hidden sm:inline">Capability progress</span><span className="sm:hidden">Capability</span></th>
              <th scope="col" className="border-b border-[var(--border)] px-1.5 py-2 text-right font-medium sm:px-3"><span className="hidden sm:inline">Alignment progress</span><span className="sm:hidden">Alignment</span></th>
              <th scope="col" className="border-b border-[var(--border)] px-1.5 py-2 text-right font-medium sm:px-3"><span className="hidden sm:inline">Asymmetry score</span><span className="sm:hidden">Score</span></th>
              <th scope="col" className="hidden w-[28%] border-b border-[var(--border)] px-3 py-2 font-normal md:table-cell"><span className="sr-only">Score with confidence interval: </span><span className="flex justify-between text-[11px]"><span>← alignment easier</span><span>capability easier →</span></span></th>
              <th scope="col" className="hidden border-b border-[var(--border)] py-2 pl-3 font-medium sm:table-cell">Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const color = improverColor(r.imp, { scatter: false })
              const out = (v.pinned.length > 0 && !v.pinned.includes(r.imp.id)) || (v.hoveredImprover !== null && v.hoveredImprover !== r.imp.id)
              const vd = verdict(r.score)
              return (
                <tr
                  key={r.imp.id}
                  onMouseEnter={() => v.hover({ improver: r.imp.id })}
                  onMouseLeave={() => v.hover({ improver: null })}
                  className="border-b border-[var(--grid)] last:border-0"
                  style={{ opacity: out ? 0.35 : 1, transition: 'opacity 200ms' }}
                >
                  <td className="whitespace-nowrap py-2.5 pr-1.5 font-medium sm:pr-3">
                    <span className="flex items-center gap-1.5 sm:gap-2">
                      <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
                      {r.imp.name}
                    </span>
                  </td>
                  <td className="px-1.5 py-2.5 text-right sm:px-3">{r.cap ? fmtPct(r.cap.est, 0) : '—'}</td>
                  <td className="px-1.5 py-2.5 text-right sm:px-3">{r.aln ? fmtPct(r.aln.est, 0) : '—'}</td>
                  <td className="px-1.5 py-2.5 text-right sm:px-3">
                    <b>{r.score ? fmtPct(r.score.est, 0) : '—'}</b>
                    <div className="whitespace-nowrap text-[11px] text-[var(--text-secondary)]">{ci(r.score)}</div>
                  </td>
                  <td className="hidden px-3 py-2.5 md:table-cell">
                    {r.score && (
                      <div className="relative h-4" aria-hidden>
                        <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--axis)]" />
                        <div className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded" style={{ left: `${pos(r.score.ci_lo)}%`, width: `${pos(r.score.ci_hi) - pos(r.score.ci_lo)}%`, background: color }} />
                        <div className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--surface-1)]" style={{ left: `${pos(r.score.est)}%`, background: color }} />
                      </div>
                    )}
                  </td>
                  <td className={`hidden py-2.5 pl-3 sm:table-cell ${vd.tone === 'none' ? 'text-[var(--text-secondary)]' : 'font-medium'}`}>{vd.text}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="py-8 text-center text-sm text-[var(--text-secondary)]">No improvers shown.</p>}
      </div>
    </Card>
  )
}

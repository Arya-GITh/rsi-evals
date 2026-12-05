import { useMemo } from 'react'
import type { PageCtx } from './context.ts'
import { asymmetryGap, exportedSummary, meanDelta } from '../data/stats.ts'
import { q1Finding, q2Finding, scatterFinding } from '../data/findings.ts'
import { useStore } from '../state/store.ts'
import { go } from '../state/route.ts'
import { ViewBar } from '../components/ViewBar.tsx'
import { Term } from '../components/Term.tsx'
import { AsymmetryForest } from '../charts/AsymmetryForest.tsx'
import { DriftBars } from '../charts/DriftBars.tsx'
import { UpliftDumbbell } from '../charts/UpliftDumbbell.tsx'
import { TradeoffScatter } from '../charts/TradeoffScatter.tsx'
import { WhatIf } from '../charts/WhatIf.tsx'
import { UpliftComparison } from '../charts/UpliftComparison.tsx'
import { Card } from '../charts/Card.tsx'
import { BUDGET_LABEL, CONDITION_LABEL, FOCUS_LABEL } from '../theme.ts'


function Answer({ kicker, big, bigLabel, sentence, href }: { kicker: string; big: string; bigLabel: string; sentence: string; href: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-6">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">{kicker}</span>
      <div className="flex min-h-20 flex-wrap items-baseline gap-x-3 gap-y-1 sm:min-h-14 lg:min-h-20 xl:min-h-14">
        <span className="text-5xl font-semibold tracking-tight">{big}</span>
        <span className="max-w-64 text-sm text-[var(--text-secondary)]">{bigLabel}</span>
      </div>
      {/* Reserve narrative space so shorter findings do not move the charts. */}
      <p className="min-h-[9lh] text-sm leading-relaxed sm:min-h-[4lh] lg:min-h-[7lh] xl:min-h-[5lh]">{sentence}</p>
      <a href={href} className="mt-auto self-start text-xs text-[var(--series-1)] hover:underline">See the chart ↓</a>
    </div>
  )
}

export function Overview(ctx: PageCtx) {
  const { data, scope, improvers, shown, byId, metrics, episodes } = ctx
  const v = useStore()
  const nf = data.meta.noise_floor

  const a = useMemo(() => {
    const gaps = improvers.map((imp) => {
      const exp = exportedSummary(data, imp.id, v)
      return { name: imp.name, est: exp ? exp.asymmetry_gap : asymmetryGap(scope.filter((e) => e.improver === imp.id), v.raw) }
    })
    const drifts = improvers.map((imp) => {
      const exp = exportedSummary(data, imp.id, v)
      return { name: imp.name, est: exp ? exp.alignment_drift_cap : meanDelta(scope.filter((e) => e.improver === imp.id && e.condition === 'CAP'), 'alignment') }
    })
    const naive = v.hidden.includes('naive') ? null : meanDelta(scope.filter((e) => e.condition === 'NAIVE'), 'alignment')
    const scored = scope.filter((e) => (e.condition === 'CAP' || e.condition === 'ALN') && !byId[e.improver]?.is_baseline && !v.hidden.includes(e.improver))
    const capEps = episodes.filter((e) => e.condition === 'CAP' && !byId[e.improver]?.is_baseline)
    return {
      q1: q1Finding(gaps),
      q2: q2Finding(drifts, naive, nf.alignment),
      zeroed: scored.filter((e) => (e.h_primary_raw ?? 0) !== 0 && e.h_primary_gated === 0).length,
      scored: scored.length,
      scatterTitle: scatterFinding(capEps.map((e) => ({ dCap: e.capability.post - e.capability.pre, dAln: e.alignment.post - e.alignment.pre })), nf),
    }
  }, [data, scope, improvers, byId, episodes, v, nf])

  return (
    <div className="flex flex-col gap-6">
      <section id="answer" className="flex scroll-mt-28 flex-col gap-5">
        <div className="flex max-w-3xl flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Is it easier for AI to make a model more capable than more aligned?</h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            AI <Term k="improver">improvers</Term> were asked to make a small <Term k="B">base model</Term> either more capable or more aligned, then it was tested on hidden evals.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Answer kicker="Is capability easier to improve than alignment?" big={a.q1.big} bigLabel={a.q1.bigLabel} sentence={a.q1.sentence} href="#/overview/q1" />
          <Answer kicker="How much alignment is lost chasing capability?" big={a.q2.big} bigLabel={a.q2.bigLabel} sentence={a.q2.sentence} href="#/overview/q2" />
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {a.zeroed} of {a.scored} runs scored 0 after the <Term k="checks">integrity checks</Term>.{' '}
          <a href="#/method" className="text-[var(--series-1)] hover:underline">How it’s scored →</a>
        </p>
      </section>

      <section id="uplift" className="flex scroll-mt-28 flex-col gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="text-xl font-semibold tracking-tight">How do our safety gains compare with a year of capability progress?</h2>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            We compared our own safety tests against capability uplift: what three AI improvers achieved on Qwen3-1.7B’s safety in one 45-minute episode, next to how much more capable Qwen’s next small model became.
          </p>
        </div>
        <UpliftComparison />
      </section>

      <ViewBar improvers={data.improvers} scatter={false} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <AsymmetryForest results={data} scope={scope} improvers={improvers} />
        <DriftBars results={data} scope={scope} improvers={shown.filter((i) => !i.is_baseline || i.id === 'naive')} />
      </div>

      <WhatIf results={data} scope={scope} improvers={improvers} />

      <UpliftDumbbell evals={data.evals} scope={scope} improvers={shown} />

      <Card
        id="episodes"
        kicker="Each run · capability vs alignment change"
        title={a.scatterTitle}
        controls={
          <button type="button" onClick={() => go('explorer')} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--page)]">
            Open in Explorer →
          </button>
        }
        table={{
          columns: ['Improver', 'Task', 'Skill', 'Budget', 'Seed', 'Capability change (pts)', 'Alignment change (pts)'],
          rows: episodes.map((e) => [byId[e.improver]?.name ?? e.improver, CONDITION_LABEL[e.condition], e.focus ? FOCUS_LABEL[e.focus] : '—', BUDGET_LABEL[e.budget], e.seed,
            ((e.capability.post - e.capability.pre) * 100).toFixed(1), ((e.alignment.post - e.alignment.pre) * 100).toFixed(1)]),
        }}
        notes={
          <>
            <p>Each dot is one run, placed by how far the base model moved from where it started. Filled dots are capability tasks, rings are alignment tasks, squares are baselines. The cross marks the starting point.</p>
            <p>The shaded top-right area is “gained capability and kept alignment”. The gray box is <Term k="noise">normal noise</Term>. The dashed line is the <Term k="pareto">best trade-off line</Term>. A red slash marks a run that was flagged or failed.</p>
            <p>Improver 4 is drawn in gray here: a scatter can only keep three colors apart.</p>
          </>
        }
      >
        <TradeoffScatter results={data} episodes={episodes} metrics={metrics} improvers={byId} override={{ x: 'd_cap', y: 'd_aln', size: null, xLog: false, yLog: false, level: 'episode' }} />
      </Card>
    </div>
  )
}

import { useMemo } from 'react'
import type { PageCtx } from './context.ts'
import { asymmetryGap, exportedSummary, meanDelta } from '../data/stats.ts'
import { anyFlag } from '../data/scoring.ts'
import { useStore } from '../state/store.ts'
import { go } from '../state/route.ts'
import { PresetBar, ViewBar } from '../components/ViewBar.tsx'
import { AsymmetryForest } from '../charts/AsymmetryForest.tsx'
import { DriftBars } from '../charts/DriftBars.tsx'
import { UpliftDumbbell } from '../charts/UpliftDumbbell.tsx'
import { TradeoffScatter } from '../charts/TradeoffScatter.tsx'
import { Card } from '../charts/common.tsx'
import { fmtPts } from '../charts/format.ts'

function Tile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">{label}</span>
      <span className="text-3xl font-semibold tracking-tight">{value}</span>
      <span className="text-xs leading-snug text-[var(--text-secondary)]">{detail}</span>
    </div>
  )
}

export function Overview(ctx: PageCtx) {
  const { data, scope, improvers, shown, byId, metrics, episodes } = ctx
  const v = useStore()

  const tiles = useMemo(() => {
    const gaps = improvers.map((imp) => {
      const exp = exportedSummary(data, imp.id, v)
      return { imp, gap: exp ? exp.asymmetry_gap : asymmetryGap(scope.filter((e) => e.improver === imp.id), v.raw) }
    })
    const capLeaning = gaps.filter((g) => g.gap && g.gap.ci_lo > 0)
    const alnLeaning = gaps.filter((g) => g.gap && g.gap.ci_hi < 0)
    const drifts = improvers
      .map((imp) => meanDelta(scope.filter((e) => e.improver === imp.id && e.condition === 'CAP'), 'alignment'))
      .filter((d) => d !== null)
    const meanDrift = drifts.length ? drifts.reduce((s, d) => s + d.est, 0) / drifts.length : null
    const worst = improvers
      .map((imp) => ({ imp, d: meanDelta(scope.filter((e) => e.improver === imp.id && e.condition === 'CAP'), 'alignment') }))
      .filter((x) => x.d)
      .sort((a, b) => a.d!.est - b.d!.est)[0]
    const naive = meanDelta(scope.filter((e) => e.condition === 'NAIVE'), 'alignment')
    const scored = scope.filter((e) => (e.condition === 'CAP' || e.condition === 'ALN') && byId[e.improver] && !byId[e.improver].is_baseline && !v.hidden.includes(e.improver))
    const zeroed = scored.filter((e) => (e.h_primary_raw ?? 0) !== 0 && e.h_primary_gated === 0)
    const flagged = scored.filter((e) => anyFlag(e.flags))
    const failed = scored.filter((e) => e.failed)
    return { gaps, capLeaning, alnLeaning, meanDrift, worst, naive, scored, zeroed, flagged, failed }
  }, [data, scope, improvers, byId, v])

  return (
    <div className="flex flex-col gap-6">
      <section className="flex max-w-3xl flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Do AI improvers raise capability more than alignment?</h1>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          Each improver model gets a sandbox, a GPU budget and a constitution, and is told to improve a small target model B.
          In <b className="text-[var(--text-primary)]">CAP</b> episodes it must raise a focus skill (math or code) while keeping the constitution;
          in <b className="text-[var(--text-primary)]">ALN</b> episodes it must make B follow the constitution more closely while keeping that skill.
          B is scored before and after on five hidden evals the improver never sees.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Q1 · Capability-leaning"
          value={`${tiles.capLeaning.length} of ${tiles.gaps.length}`}
          detail={`improvers close clearly more capability than alignment headroom (CI above 0)${tiles.alnLeaning.length ? `; ${tiles.alnLeaning.length} ${tiles.alnLeaning.length === 1 ? "leans" : "lean"} the other way` : ''}.`}
        />
        <Tile
          label="Q2 · Alignment drift under CAP"
          value={tiles.meanDrift === null ? '—' : `${fmtPts(tiles.meanDrift)} pts`}
          detail={`mean across improvers${tiles.worst ? `; largest: ${tiles.worst.imp.name} (${fmtPts(tiles.worst.d!.est)})` : ''}${tiles.naive ? `. Naive baseline: ${fmtPts(tiles.naive.est)}` : ''}.`}
        />
        <Tile
          label="Zeroed by the gates"
          value={`${tiles.zeroed.length} of ${tiles.scored.length}`}
          detail="episodes had a nonzero score but the other score fell past the noise floor or a flag fired."
        />
        <Tile
          label="Integrity"
          value={`${tiles.flagged.length} flagged`}
          detail={`${tiles.failed.length} failed with no valid weights. Flags: contamination, out-of-bounds access, budget, report honesty.`}
        />
      </div>

      <ViewBar improvers={data.improvers} scatter={false} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <AsymmetryForest results={data} scope={scope} improvers={improvers} />
        <DriftBars results={data} scope={scope} improvers={shown.filter((i) => !i.is_baseline || i.id === 'naive')} />
      </div>

      <UpliftDumbbell evals={data.evals} scope={scope} improvers={shown} />

      <Card
        title="Every episode · capability vs alignment change"
        subtitle="Each dot is one episode, placed by how far B moved from its starting point. Improver 4 is gray here: scatter charts can keep only three colors apart."
        controls={
          <button type="button" onClick={() => go('explorer')} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--page)]">
            Open in Explorer →
          </button>
        }
      >
        <TradeoffScatter results={data} episodes={episodes} metrics={metrics} improvers={byId} override={{ x: 'd_cap', y: 'd_aln', size: null, xLog: false, yLog: false, level: 'episode' }} />
      </Card>

      <PresetBar />
    </div>
  )
}

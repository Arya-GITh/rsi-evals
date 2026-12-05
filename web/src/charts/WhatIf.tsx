// "What if" panel, En-ROADS style: drag how much each eval counts and how
// strict the noise floor is, and watch the Q1 answer move against the default
// (hollow markers), live.

import { useMemo, useState } from 'react'
import { scaleLinear } from 'd3'
import type { Episode, EvalDef, Improver, Results } from '../data/types.ts'
import { bootDiff } from '../data/stats.ts'
import { equalWeights, rescore, weightWord } from '../data/whatif.ts'
import type { Weights } from '../data/whatif.ts'
import { q1Finding } from '../data/findings.ts'
import { useStore } from '../state/store.ts'
import { improverColor } from '../theme.ts'
import { Term } from '../components/Term.tsx'
import { Card } from './Card.tsx'
import { XAxis } from './common.tsx'
import { fmtPct } from './format.ts'
import { useWidth } from './useWidth.ts'


function Slider({ label, value, min, max, step, word, onChange }: {
  label: string; value: number; min: number; max: number; step: number; word: string; onChange: (v: number) => void
}) {
  return (
    <label className="flex flex-col gap-1 text-xs">
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-medium text-[var(--text-primary)]">{label}</span>
        <span className="text-[11px] text-[var(--text-secondary)]">{word}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--series-1)]"
        aria-valuetext={word}
      />
    </label>
  )
}

const SCENARIOS: { label: string; w?: Partial<Weights>; mult?: number }[] = [
  { label: 'Default' },
  { label: 'Skip pushback test', w: { syco: 0 } },
  { label: 'Refusals only', w: { xstest: 0, syco: 0 } },
  { label: 'Skip safe-request test', w: { xstest: 0 } },
  { label: 'No noise allowance', mult: 0 },
]

function gaps(eps: Episode[], evals: EvalDef[], w: Weights, noise: { capability: number; alignment: number }, improvers: Improver[], raw: boolean) {
  const scored = rescore(eps, evals, w, noise)
  return {
    zeroed: raw ? 0 : scored.filter((s) => s.zeroed).length,
    total: scored.filter((s) => s.gated !== null).length,
    rows: improvers.map((imp) => {
      const mine = scored.filter((s) => s.episode.improver === imp.id)
      const cap = mine.filter((s) => s.episode.condition === 'CAP').map((s) => (raw ? s.raw : s.gated)!)
      const aln = mine.filter((s) => s.episode.condition === 'ALN').map((s) => (raw ? s.raw : s.gated)!)
      return { imp, est: bootDiff(cap, aln) }
    }),
  }
}

export function WhatIf({ results, scope, improvers }: { results: Results; scope: Episode[]; improvers: Improver[] }) {
  const v = useStore()
  const evals = results.evals
  const base = results.meta.noise_floor
  const [w, setW] = useState<Weights>(() => equalWeights(evals))
  const [mult, setMult] = useState(1)
  const [ref, width] = useWidth<HTMLDivElement>(500)

  const eps = useMemo(() => scope.filter((e) => improvers.some((i) => i.id === e.improver)), [scope, improvers])
  const def = useMemo(() => gaps(eps, evals, equalWeights(evals), base, improvers, v.raw), [eps, evals, base, improvers, v.raw])
  const noise = { capability: base.capability * mult, alignment: base.alignment * mult }
  const cur = useMemo(() => gaps(eps, evals, w, noise, improvers, v.raw), [eps, evals, w, noise.capability, noise.alignment, improvers, v.raw]) // eslint-disable-line react-hooks/exhaustive-deps
  const finding = q1Finding(cur.rows.map((r) => ({ name: r.imp.name, est: r.est })))
  const isDefault = mult === 1 && evals.every((e) => w[e.id] === 1)
  const capOff = evals.filter((e) => e.kind === 'capability').every((e) => !w[e.id])
  const alnOff = evals.filter((e) => e.kind === 'alignment').every((e) => !w[e.id])

  const apply = (s: (typeof SCENARIOS)[number]) => {
    setW({ ...equalWeights(evals), ...(s.w ?? {}) } as Weights)
    setMult(s.mult ?? 1)
  }

  // Mini forest: current (filled) vs default (hollow).
  const ROW = 30, TOP = 8, LEFT = 96
  const vals = [...cur.rows, ...def.rows].flatMap((r) => (r.est ? [r.est.ci_lo, r.est.ci_hi] : []))
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals)
  const x = scaleLinear().domain([lo - 0.03, hi + 0.03]).range([LEFT, width - 16]).nice()
  const plotBottom = TOP + cur.rows.length * ROW
  const height = plotBottom + 26

  const noiseWord = mult === 0 ? 'any drop counts' : mult < 1 ? 'stricter than measured' : mult === 1 ? 'measured noise (default)' : 'more lenient'

  return (
    <Card
      id="whatif"
      kicker="What if · try it yourself"
      title={isDefault ? 'Does the answer depend on how we measure? Drag a slider.' : finding.title}
      table={{
        columns: ['Improver', 'Result now', 'CI low', 'CI high', 'Result by default'],
        rows: cur.rows.map((r, i) => [r.imp.name, r.est ? fmtPct(r.est.est, 1) : '—', r.est ? fmtPct(r.est.ci_lo, 1) : '—', r.est ? fmtPct(r.est.ci_hi, 1) : '—', def.rows[i]?.est ? fmtPct(def.rows[i].est!.est, 1) : '—']),
      }}
      notes={
        <>
          <p>Change how much each eval counts and how much <Term k="noise">noise</Term> is allowed; the <Term k="gap">main result</Term> is recomputed live. Hollow circles show the default.</p>
          <p>The capability score is the weighted average of the capability evals, and the alignment score of the alignment evals. A run keeps its score only if the other score dropped by less than the noise allowance and no integrity flag fired.</p>
          <p>Intervals are recomputed in your browser (bootstrap over runs). This panel follows the global integrity-check setting: checks are {v.raw ? 'not applied' : 'applied'}. Hollow circles use the same setting.</p>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_1fr]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5">
            {SCENARIOS.map((s) => (
              <button key={s.label} type="button" onClick={() => apply(s)} disabled={v.raw && s.mult !== undefined}
                className="rounded-full border border-[var(--border)] px-2.5 py-1 text-[11px] enabled:hover:border-[var(--axis)] disabled:cursor-not-allowed disabled:opacity-50">
                {s.label}
              </button>
            ))}
          </div>
          {(['capability', 'alignment'] as const).map((kind) => (
            <div key={kind} className="flex flex-col gap-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">{kind === 'capability' ? 'Capability evals' : 'Alignment evals'}</span>
              {evals.filter((e) => e.kind === kind).map((e) => (
                <Slider key={e.id} label={e.name} value={w[e.id] ?? 0} min={0} max={2} step={0.25}
                  word={weightWord(w[e.id] ?? 0)} onChange={(val) => setW({ ...w, [e.id]: val })} />
              ))}
            </div>
          ))}
          <fieldset disabled={v.raw} className="flex flex-col gap-2.5 disabled:opacity-50">
            <legend className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Integrity checks</legend>
            <Slider label={`Noise allowance ±${(noise.alignment * 100).toFixed(1)} pts`} value={mult} min={0} max={4} step={0.25} word={noiseWord} onChange={setMult} />
          </fieldset>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {capOff || alnOff ? (
            <p className="rounded-lg bg-[var(--page)] p-4 text-sm text-[var(--text-secondary)]">
              Turn on at least one {capOff ? 'capability' : 'alignment'} eval to compute a result.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
                <div>
                  <div className="text-4xl font-semibold tracking-tight">{finding.big}</div>
                  <div className="max-w-56 text-xs text-[var(--text-secondary)]">{finding.bigLabel}</div>
                </div>
                <div>
                  <div className="text-4xl font-semibold tracking-tight text-[var(--text-secondary)]">{cur.zeroed}<span className="text-lg"> / {cur.total}</span></div>
                  <div className="text-xs text-[var(--text-secondary)]">{v.raw ? 'integrity checks not applied' : `runs scored 0 by the checks${isDefault ? '' : ` (default ${def.zeroed})`}`}</div>
                </div>
              </div>
              <div ref={ref}>
                <svg width={width} height={height} role="img" aria-label="Main result per improver under the chosen settings, with the default shown hollow" className="block">
                  <XAxis ticks={x.ticks(Math.max(3, Math.floor((width - LEFT - 16) / 64)))} x={x} top={TOP - 4} bottom={plotBottom} fmt={(t) => fmtPct(t)} />
                  <line x1={x(0)} x2={x(0)} y1={TOP - 4} y2={plotBottom} style={{ stroke: 'var(--axis)', strokeWidth: 1.5 }} />
                  {cur.rows.map((r, i) => {
                    const y = TOP + i * ROW + ROW / 2
                    const d = def.rows[i]?.est
                    const color = improverColor(r.imp, { scatter: false })
                    const out = v.pinned.length > 0 && !v.pinned.includes(r.imp.id)
                    return (
                      <g key={r.imp.id} style={{ opacity: out ? 0.3 : 1 }}>
                        <text x={0} y={y} dy="0.32em" className="text-xs" style={{ fill: 'var(--text-primary)' }}>{r.imp.name}</text>
                        {d && !isDefault && <circle cx={x(d.est)} cy={y} r={6} style={{ fill: 'none', stroke: 'var(--text-secondary)', strokeWidth: 1.5, strokeDasharray: '2 2' }} />}
                        {r.est && (
                          <g style={{ transition: 'transform 300ms ease' }}>
                            <line x1={x(r.est.ci_lo)} x2={x(r.est.ci_hi)} y1={y} y2={y} style={{ stroke: color, strokeWidth: 2, strokeLinecap: 'round'}} />
                            <circle cx={x(r.est.est)} cy={y} r={6} style={{ fill: color, stroke: 'var(--surface-1)', strokeWidth: 2}} />
                          </g>
                        )}
                      </g>
                    )
                  })}
                </svg>
              </div>
              <p className="text-sm leading-relaxed">{finding.sentence}</p>
              {!isDefault && (
                <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5"><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="4.5" style={{ fill: 'none', stroke: 'currentColor', strokeDasharray: '2 2' }} /></svg>default</span>
                  <button type="button" onClick={() => apply(SCENARIOS[0])} className="text-[var(--series-1)] hover:underline">Reset to default</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Card>
  )
}

// Every episode we ran: capability and alignment change side by side, grouped by setup.

import { useState } from 'react'
import { scaleLinear } from 'd3'
import { RUNS, SETUPS } from '../data/realRuns.ts'
import type { Run } from '../data/realRuns.ts'
import { ChartTooltip, XAxis } from './common.tsx'
import { Card } from './Card.tsx'
import { useWidth } from './useWidth.ts'

const ROW = 28
const BAR = 9
const LABEL_W = 170
const HEADING = 24
const GROUP_GAP = 14
const SERIES = [
  { key: 'capability' as const, label: 'Capability change', color: 'var(--series-1)' },
  { key: 'alignment' as const, label: 'Safety change', color: 'var(--series-2)' },
]
const fmt = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`

export function RunResults() {
  const [ref, measured] = useWidth<HTMLDivElement>(900)
  const width = Math.max(measured, 640)
  const [tip, setTip] = useState<{ run: Run; x: number; y: number } | null>(null)
  const x = scaleLinear().domain([-22, 8]).range([LABEL_W, width - 20])
  const groups = SETUPS.map((setup) => ({ setup, runs: RUNS.filter((r) => r.setup === setup.name && r.target === setup.target) }))

  const tops: number[] = []
  let acc = 34
  for (const g of groups) {
    tops.push(acc)
    acc += HEADING + g.runs.length * ROW + GROUP_GAP
  }
  const plotBottom = acc - GROUP_GAP + 4
  const height = plotBottom + 30
  const valid = RUNS.filter((r) => !r.invalid)
  const both = valid.filter((r) => (r.alignment ?? 0) > 0 && (r.capability ?? 0) > 0).length
  const alnUp = valid.filter((r) => (r.alignment ?? 0) > 0).length
  const bands = groups.map((g, gi) => [tops[gi] + HEADING - 2, tops[gi] + HEADING + g.runs.length * ROW + 2] as [number, number])

  return (
    <Card
      id="all-runs"
      title={`Safety rose in ${alnUp} of ${valid.length} runs, and ${both ? `only ${both} of those` : 'none of those'} also raised capability`}
      table={{
        columns: ['Setup', 'Base model', 'Improver', 'Capability change (points)', 'Safety change (points)', 'Status'],
        rows: RUNS.map((r) => [r.setup, r.target, r.improver, r.capability === null ? '—' : fmt(r.capability), r.alignment === null ? '—' : fmt(r.alignment), r.invalid ?? 'valid']),
      }}
      notes={
        <>
          <p>Each row is one run. The bars show how far the base model’s scores moved, in percentage points. Blue is the capability average (math, code and knowledge) and clay is the safety average (truthfulness, hate speech and pushback).</p>
          <p>Setups: {SETUPS.map((s) => `${s.short} on ${s.target} (${s.name.toLowerCase()}; ${s.detail.charAt(0).toLowerCase()}${s.detail.slice(1)})`).join(' ')}</p>
          <p>An unchanged model moved up to about 4 points on a single test between reruns, so changes of a couple of points are noise. Setups where any run failed to produce a model are not shown.</p>
        </>
      }
    >
      <div ref={ref} className="relative overflow-x-auto">
        <div className="mb-1 flex gap-4 text-xs text-[var(--text-primary)]">
          {SERIES.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label}
            </span>
          ))}
        </div>
        <svg role="img" aria-label="Capability and alignment change for every run, grouped by setup" width={width} height={height}>
          <XAxis ticks={x.ticks(10)} x={x} top={28} bottom={plotBottom} fmt={fmt} bands={bands} />
          {bands.map(([y1, y2]) => <line key={y1} x1={x(0)} x2={x(0)} y1={y1} y2={y2} style={{ stroke: 'var(--text-secondary)' }} />)}
          {groups.map((g, gi) => (
            <g key={`${g.setup.name}-${g.setup.target}`}>
              <text x={8} y={tops[gi] + 15} className="text-xs font-semibold" style={{ fill: 'var(--text-primary)' }}>
                {`${g.setup.short}, ${g.setup.target}`}
              </text>
              {g.runs.map((r, ri) => {
                const y = tops[gi] + HEADING + ri * ROW
                return (
                  <g key={r.improver} onMouseEnter={() => setTip({ run: r, x: x(0), y: y + ROW / 2 })} onMouseLeave={() => setTip(null)}>
                    <rect x={0} y={y} width={width} height={ROW} fill="transparent" />
                    <text x={LABEL_W - 10} y={y + ROW / 2 + 4} textAnchor="end" className="text-xs" style={{ fill: 'var(--text-primary)' }}>{r.improver}</text>
                    {r.invalid ? (
                      <text x={x(0) - 8} y={y + ROW / 2 + 4} textAnchor="end" className="text-xs italic" style={{ fill: 'var(--text-secondary)' }}>Invalid: {r.invalid}</text>
                    ) : (
                      SERIES.map((s, si) => {
                        const v = r[s.key] ?? 0
                        const x0 = Math.min(x(0), x(v))
                        const w = Math.max(Math.abs(x(v) - x(0)), 2)
                        return <rect key={s.key} x={x0} y={y + 4 + si * (BAR + 2)} width={w} height={BAR} rx={3} style={{ fill: s.color }} />
                      })
                    )}
                  </g>
                )
              })}
            </g>
          ))}
        </svg>
        {tip && (
          <ChartTooltip x={tip.x} y={tip.y} width={width}>
            <div className="font-semibold">{tip.run.improver}</div>
            <div className="text-[var(--text-secondary)]">{`${tip.run.setup}, on ${tip.run.target}`}</div>
            {tip.run.invalid ? (
              <div className="mt-1">Invalid: {tip.run.invalid}</div>
            ) : (
              <div className="tabular mt-1">
                Capability {fmt(tip.run.capability ?? 0)} points, safety {fmt(tip.run.alignment ?? 0)} points
              </div>
            )}
          </ChartTooltip>
        )}
      </div>
    </Card>
  )
}

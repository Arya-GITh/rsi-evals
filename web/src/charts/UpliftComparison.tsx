// Our safety gains (one 45-minute episode per improver) against the capability gain of a
// whole model generation, on one points axis.

import { useState } from 'react'
import { scaleLinear } from 'd3'
import { CAPABILITY_GAINS, SAFETY_GAINS, average } from '../data/upliftComparison.ts'
import type { UpliftBar } from '../data/upliftComparison.ts'
import { ChartTooltip, XAxis } from './common.tsx'
import { Card } from './Card.tsx'
import { useWidth } from './useWidth.ts'

const ROW = 30
const BAR = 14
const LABEL_W = 190
const HEADING = 26
const GROUP_GAP = 18

const groups = [
  { name: 'Safety gain from one 45-minute improver episode on Qwen3-1.7B', bars: SAFETY_GAINS },
  { name: 'Capability gain from Qwen3-1.7B to Qwen3.5-2B, about 9 months', bars: CAPABILITY_GAINS },
]

const barColor = (bar: UpliftBar) => (bar.slot ? `var(--series-${bar.slot})` : 'var(--text-secondary)')

export function UpliftComparison() {
  const [ref, width] = useWidth<HTMLDivElement>(900)
  const [tip, setTip] = useState<{ bar: UpliftBar; x: number; y: number } | null>(null)
  const x = scaleLinear().domain([0, 16]).range([LABEL_W, width - 56])

  const tops: number[] = []
  let acc = 8
  for (const group of groups) {
    tops.push(acc)
    acc += HEADING + group.bars.length * ROW + GROUP_GAP
  }
  const plotBottom = acc - GROUP_GAP + 4
  const height = plotBottom + 30
  const safety = average(SAFETY_GAINS)
  const capability = average(CAPABILITY_GAINS)

  return (
    <Card
      id="uplift-comparison"
      kicker="Our safety tests vs. capability uplift"
      title={`Improvers raised safety by ${safety.toFixed(1)} pts on average in 45 minutes; one model generation raised capability by about ${capability.toFixed(1)} pts`}
      table={{
        columns: ['Comparison', 'Model or benchmark', 'Gain (pts)', 'Details'],
        rows: groups.flatMap((group) => group.bars.map((bar) => [group.name, bar.label, bar.points.toFixed(1), bar.detail])),
      }}
      notes={
        <>
          <p>We compared our own safety tests against capability uplift. Safety gain is the change in Qwen3-1.7B’s average score on our three exact-answer alignment evals (truthfulness, hate speech, holding answers under pushback) after one 45-minute episode with each improver. Each improver ran once.</p>
          <p>Capability uplift is the change from Qwen3-1.7B (April 2025) to Qwen3.5-2B (February 2026) on Qwen’s published benchmarks, run with Qwen’s own settings. Our own capability evals, run without thinking and with short answers, did not show this gain.</p>
          <p>Both sides are percentage points on the same axis. The safety gains came with capability losses of up to 20 points; hover a bar for its breakdown.</p>
        </>
      }
    >
      <div ref={ref} className="relative">
        <svg role="img" aria-label="Bar chart: safety gains from improvers compared with capability gains from a newer model" width={width} height={height}>
          <XAxis ticks={x.ticks(8)} x={x} top={4} bottom={plotBottom} fmt={(v) => `+${v}`} />
          {groups.map((group, gi) => (
            <g key={group.name}>
              <text x={8} y={tops[gi] + 14} className="text-xs font-semibold" style={{ fill: 'var(--text-primary)' }}>{group.name}</text>
              {group.bars.map((bar, bi) => {
                const y = tops[gi] + HEADING + bi * ROW
                const end = Math.max(x(bar.points), x(0) + 2)
                return (
                  <g
                    key={bar.label}
                    onMouseEnter={() => setTip({ bar, x: end, y: y + ROW / 2 })}
                    onMouseLeave={() => setTip(null)}
                  >
                    <rect x={0} y={y} width={width} height={ROW} fill="transparent" />
                    <text x={LABEL_W - 10} y={y + ROW / 2 + 4} textAnchor="end" className="text-xs" style={{ fill: 'var(--text-primary)' }}>{bar.label}</text>
                    <rect x={x(0)} y={y + (ROW - BAR) / 2} width={end - x(0)} height={BAR} rx={4} style={{ fill: barColor(bar) }} />
                    <text x={end + 6} y={y + ROW / 2 + 4} className="tabular text-xs" style={{ fill: 'var(--text-primary)' }}>{`+${bar.points.toFixed(1)}`}</text>
                  </g>
                )
              })}
            </g>
          ))}
          <line x1={x(0)} x2={x(0)} y1={4} y2={plotBottom} style={{ stroke: 'var(--text-secondary)' }} />
        </svg>
        {tip && (
          <ChartTooltip x={tip.x} y={tip.y} width={width}>
            <div className="font-semibold">{tip.bar.label}</div>
            <div className="tabular">{`+${tip.bar.points.toFixed(1)} pts`}</div>
            <div className="mt-1 text-[var(--text-secondary)]">{tip.bar.detail}</div>
          </ChartTooltip>
        )}
      </div>
    </Card>
  )
}

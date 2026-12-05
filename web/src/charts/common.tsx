import type { ReactNode } from 'react'

export function ChartTooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = x > width - 260 ? x - 252 : x + 14
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 w-60 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3 text-xs shadow-lg"
      style={{ left: Math.max(0, left), top: Math.max(0, y - 12) }}
    >
      {children}
    </div>
  )
}

/** Vertical gridlines + tick labels along the bottom of a horizontal-value chart. */
export function XAxis({
  ticks, x, top, bottom, fmt, bands,
}: {
  ticks: number[]
  x: (v: number) => number
  top: number
  bottom: number
  fmt: (v: number) => string
  /** Draw gridlines only over these [y1, y2] spans, so group headings stay clear. */
  bands?: [number, number][]
}) {
  const spans = bands ?? [[top, bottom]]
  return (
    <g aria-hidden>
      {ticks.map((t) => (
        <g key={t}>
          {spans.map(([y1, y2]) => <line key={y1} x1={x(t)} x2={x(t)} y1={y1} y2={y2} style={{ stroke: 'var(--grid)' }} />)}
          <text x={x(t)} y={bottom + 16} textAnchor="middle" className="tabular text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
            {fmt(t)}
          </text>
        </g>
      ))}
    </g>
  )
}

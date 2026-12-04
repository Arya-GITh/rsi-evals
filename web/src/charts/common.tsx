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

export function Card({
  title, subtitle, controls, footer, children, id,
}: {
  title: string
  subtitle?: ReactNode
  controls?: ReactNode
  footer?: ReactNode
  children: ReactNode
  id?: string
}) {
  return (
    <section id={id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          {subtitle && <p className="text-xs text-[var(--text-secondary)]">{subtitle}</p>}
        </div>
        {controls && <div className="flex flex-wrap items-center gap-2">{controls}</div>}
      </div>
      {children}
      {footer && <p className="text-[11px] leading-snug text-[var(--text-secondary)]">{footer}</p>}
    </section>
  )
}

/** Vertical gridlines + tick labels along the bottom of a horizontal-value chart. */
export function XAxis({
  ticks, x, top, bottom, fmt,
}: {
  ticks: number[]
  x: (v: number) => number
  top: number
  bottom: number
  fmt: (v: number) => string
}) {
  return (
    <g aria-hidden>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={top} y2={bottom} style={{ stroke: 'var(--grid)' }} />
          <text x={x(t)} y={bottom + 16} textAnchor="middle" className="tabular text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
            {fmt(t)}
          </text>
        </g>
      ))}
    </g>
  )
}

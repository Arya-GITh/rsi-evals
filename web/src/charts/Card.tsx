// The frame every chart sits in: a small label, a title that states the
// finding, controls, a toolbar (chart/table, PNG, CSV, link), and the
// "How to read this" notes folded away until asked for.

import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { downloadCsv, downloadSvgPng } from './exporters.ts'
import type { TableData } from './exporters.ts'

function ToolButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
        active ? 'bg-[var(--text-primary)] text-[var(--surface-1)]' : 'text-[var(--text-secondary)] hover:bg-[var(--page)] hover:text-[var(--text-primary)]'
      }`}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  )
}

export function Card({
  id, kicker, title, subtitle, controls, notes, table, children, filename, isTable = false,
}: {
  /** Anchor for jump links and "copy link". */
  id: string
  kicker?: ReactNode
  title: string
  subtitle?: ReactNode
  controls?: ReactNode
  notes?: ReactNode
  table?: TableData
  filename?: string
  /** The body is itself a table: no chart/table toggle and no PNG; CSV stays. */
  isTable?: boolean
  children: ReactNode
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [copied, setCopied] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const name = filename ?? `safe-rsi-${id}`

  const copyLink = async () => {
    const page = location.hash.replace(/^#\/?/, '').split('/')[0] || 'overview'
    await navigator.clipboard.writeText(`${location.origin}${location.pathname}${location.search}#/${page}/${id}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const png = () => {
    const svg = bodyRef.current?.querySelector('svg[role="img"]') as SVGSVGElement | null
    if (svg) void downloadSvgPng(svg, name, title)
  }
  const hasSvg = !isTable

  return (
    <section id={id} className="flex min-w-0 scroll-mt-28 flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 max-w-2xl flex-col gap-1">
          {kicker && <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">{kicker}</span>}
          <h2 className="text-base font-semibold leading-snug tracking-tight">{title}</h2>
          {subtitle && <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border)] p-0.5" role="toolbar" aria-label="Chart tools">
          {table && !isTable && (
            <ToolButton label={view === 'chart' ? 'Show as table' : 'Show as chart'} onClick={() => setView(view === 'chart' ? 'table' : 'chart')} active={view === 'table'}>
              <path d="M3 5h18v14H3zM3 10h18M3 15h18M9 5v14" />
            </ToolButton>
          )}
          {hasSvg && (
            <ToolButton label="Download PNG" onClick={png}>
              <path d="M4 16l4-4 3 3 5-6 4 5M4 4h16v16H4z" />
            </ToolButton>
          )}
          {table && (
            <ToolButton label="Download CSV" onClick={() => downloadCsv(table, name)}>
              <path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" />
            </ToolButton>
          )}
          <ToolButton label={copied ? 'Link copied' : 'Copy link to this chart'} onClick={copyLink} active={copied}>
            <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />
          </ToolButton>
        </div>
      </div>
      {controls && <div className="flex flex-wrap items-center gap-2">{controls}</div>}
      <div ref={bodyRef} className={view === 'chart' ? '' : 'hidden'}>{children}</div>
      {view === 'table' && table && (
        <div className="max-h-[420px] overflow-auto rounded-lg border border-[var(--border)]">
          <table className="tabular w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-[var(--surface-1)]">
              <tr>
                {table.columns.map((c) => (
                  <th key={c} scope="col" className="border-b border-[var(--border)] px-3 py-2 text-left font-medium text-[var(--text-secondary)]">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-b border-[var(--grid)] last:border-0">
                  {r.map((c, j) => <td key={j} className="whitespace-nowrap px-3 py-1.5">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {notes && (
        <details className="group text-xs text-[var(--text-secondary)]">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 select-none hover:text-[var(--text-primary)]">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="transition-transform group-open:rotate-90">
              <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
            How to read this
          </summary>
          <div className="mt-2 max-w-3xl space-y-1.5 border-l-2 border-[var(--border)] pl-3 leading-relaxed">{notes}</div>
        </details>
      )}
    </section>
  )
}

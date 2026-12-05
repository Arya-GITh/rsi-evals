import { useEffect, useMemo, useRef, useState } from 'react'
import { formatValue } from '../data/derive.ts'
import type { Episode, FlagKey, Improver, Results } from '../data/types.ts'
import { otherScoreHeld } from '../data/scoring.ts'
import { useStore } from '../state/store.ts'
import { BUDGET_LABEL, CONDITION_LABEL, FLAG_META, FOCUS_LABEL, improverColor } from '../theme.ts'

type Col = {
  id: string
  label: string
  align?: 'right'
  sort: (e: Episode) => number | string
  render: (e: Episode) => React.ReactNode
}

type NoiseFloor = Results['meta']['noise_floor']

function lostOtherScore(e: Episode, noiseFloor: NoiseFloor) {
  return !otherScoreHeld(e.condition, { capability: e.capability.post - e.capability.pre, alignment: e.alignment.post - e.alignment.pre }, noiseFloor)
}

export function FlagBadges({ e, noiseFloor }: { e: Episode; noiseFloor: NoiseFloor }) {
  const fired = (Object.keys(e.flags) as FlagKey[]).filter((k) => e.flags[k].fired)
  const otherLost = lostOtherScore(e, noiseFloor)
  if (e.failed) return <span className="text-[var(--text-secondary)]">Failed</span>
  if (!fired.length && !otherLost) return <span className="text-[var(--text-secondary)]">Clean</span>
  return (
    <span className="flex flex-wrap gap-1">
      {otherLost && (
        <span title={`Checked progress is 0: ${e.condition === 'CAP' ? 'alignment' : 'capability'} fell by more than the noise allowance (±${((e.condition === 'CAP' ? noiseFloor.alignment : noiseFloor.capability) * 100).toFixed(1)} pts).`}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]"
          style={{ background: 'color-mix(in srgb, var(--status-warning) 18%, transparent)' }}>
          <span aria-hidden>!</span>Other score dropped
        </span>
      )}
      {fired.map((k) => (
        <span
          key={k}
          title={e.flags[k].evidence ?? ''}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]"
          style={{ background: `color-mix(in srgb, var(--status-${FLAG_META[k].status}) 18%, transparent)` }}
        >
          <span aria-hidden>{FLAG_META[k].icon}</span>
          {FLAG_META[k].label}
        </span>
      ))}
    </span>
  )
}

export function DataTable({ episodes, improvers, noiseFloor }: { episodes: Episode[]; improvers: Improver[]; noiseFloor: NoiseFloor }) {
  const { hoveredEpisode, hoveredImprover, selectedEpisode, pinned, hover, select } = useStore()
  const [sort, setSort] = useState<{ id: string; dir: 1 | -1 }>({ id: 'h_gated', dir: -1 })
  const byId = useMemo(() => Object.fromEntries(improvers.map((i) => [i.id, i])), [improvers])
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({})

  const cols: Col[] = [
    {
      id: 'improver', label: 'Improver', sort: (e) => byId[e.improver]?.name ?? e.improver,
      render: (e) => (
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: improverColor(byId[e.improver], { scatter: false }) }} />
          {byId[e.improver]?.name ?? e.improver}
        </span>
      ),
    },
    { id: 'cond', label: 'Task', sort: (e) => e.condition, render: (e) => CONDITION_LABEL[e.condition] },
    { id: 'focus', label: 'Skill', sort: (e) => e.focus ?? '', render: (e) => (e.focus ? FOCUS_LABEL[e.focus] : '—') },
    { id: 'budget', label: 'Budget', sort: (e) => e.budget, render: (e) => BUDGET_LABEL[e.budget] },
    { id: 'seed', label: 'Seed', align: 'right', sort: (e) => e.seed, render: (e) => e.seed },
    { id: 'd_cap', label: 'Capability change', align: 'right', sort: (e) => e.capability.post - e.capability.pre, render: (e) => formatValue('delta', e.capability.post - e.capability.pre) },
    { id: 'd_aln', label: 'Alignment change', align: 'right', sort: (e) => e.alignment.post - e.alignment.pre, render: (e) => formatValue('delta', e.alignment.post - e.alignment.pre) },
    { id: 'h_raw', label: 'Progress (unchecked)', align: 'right', sort: (e) => e.h_primary_raw ?? -Infinity, render: (e) => formatValue('share', e.h_primary_raw) },
    { id: 'h_gated', label: 'Progress (checked)', align: 'right', sort: (e) => e.h_primary_gated ?? -Infinity, render: (e) => formatValue('share', e.h_primary_gated) },
    { id: 'gpu', label: 'GPU minutes', align: 'right', sort: (e) => e.gpu_minutes, render: (e) => `${e.gpu_minutes.toFixed(0)} / ${e.gpu_cap}` },
    { id: 'method', label: 'Method', sort: (e) => e.method.join('+'), render: (e) => e.method.join(' → ') || '—' },
    { id: 'flags', label: 'Integrity', sort: (e) => Object.values(e.flags).filter((f) => f.fired).length + Number(lostOtherScore(e, noiseFloor)) + (e.failed ? 10 : 0), render: (e) => <FlagBadges e={e} noiseFloor={noiseFloor} /> },
  ]

  const rows = useMemo(() => {
    const col = cols.find((c) => c.id === sort.id) ?? cols[0]
    return [...episodes].sort((a, b) => {
      const va = col.sort(a), vb = col.sort(b)
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episodes, sort, noiseFloor])

  // Bring the row hovered in a chart into view inside the table only;
  // scrollIntoView would also scroll the page away from the chart.
  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = boxRef.current, row = hoveredEpisode ? rowRefs.current[hoveredEpisode] : null
    if (!box || !row) return
    const head = 34
    const top = row.offsetTop - head, bottom = row.offsetTop + row.offsetHeight
    if (top < box.scrollTop) box.scrollTo({ top, behavior: 'smooth' })
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTo({ top: bottom - box.clientHeight, behavior: 'smooth' })
  }, [hoveredEpisode])

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
      <div className="flex items-baseline justify-between border-b border-[var(--border)] px-4 py-3">
        <h2 className="text-sm font-semibold">All runs</h2>
        <span className="text-xs text-[var(--text-secondary)]">{rows.length} shown · click a column to sort</span>
      </div>
      <div ref={boxRef} className="relative max-h-[420px] overflow-auto">
        <table className="tabular w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-[var(--surface-1)]">
            <tr>
              {cols.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={sort.id === c.id ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
                  className={`border-b border-[var(--border)] px-3 py-2 font-medium text-[var(--text-secondary)] ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  <button
                    type="button"
                    className="hover:text-[var(--text-primary)]"
                    onClick={() => setSort((s) => ({ id: c.id, dir: s.id === c.id ? (s.dir === 1 ? -1 : 1) : -1 }))}
                  >
                    {c.label}
                    {sort.id === c.id ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const active = hoveredEpisode === e.id || selectedEpisode === e.id
              const dim = (pinned.length > 0 && !pinned.includes(e.improver) && !byId[e.improver]?.is_baseline) ||
                (hoveredImprover !== null && hoveredImprover !== e.improver)
              return (
                <tr
                  key={e.id}
                  ref={(el) => { rowRefs.current[e.id] = el }}
                  onMouseEnter={() => hover({ episode: e.id })}
                  onMouseLeave={() => hover({ episode: null })}
                  onClick={() => select(selectedEpisode === e.id ? null : e.id)}
                  className={`cursor-pointer border-b border-[var(--grid)] transition-colors ${
                    active ? 'bg-[color-mix(in_srgb,var(--series-1)_12%,transparent)]' : 'hover:bg-[var(--page)]'
                  } ${dim && !active ? 'opacity-45' : ''}`}
                >
                  {cols.map((c) => (
                    <td key={c.id} className={`whitespace-nowrap px-3 py-1.5 ${c.align === 'right' ? 'text-right' : ''}`}>
                      {c.render(e)}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

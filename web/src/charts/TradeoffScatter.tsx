// C1, the hero chart: each episode (or improver mean) placed by two metrics,
// by default Δ capability vs Δ alignment from B's starting point.

import { useMemo, useState } from 'react'
import { useWidth } from './useWidth.ts'
import { line, scaleLinear, scaleLog, scaleSqrt } from 'd3'
import type { MetricDef, Point } from '../data/derive.ts'
import { formatValue, paretoFrontier, toPoints } from '../data/derive.ts'
import type { Episode, FlagKey, Improver, Results } from '../data/types.ts'
import { useStore } from '../state/store.ts'
import type { ViewState } from '../state/url.ts'
import { BUDGET_LABEL, CONDITION_LABEL, FLAG_META, FOCUS_LABEL, improverColor } from '../theme.ts'

const M = { top: 20, right: 28, bottom: 52, left: 68 }

function tickFormat(kind: MetricDef['kind'], v: number): string {
  switch (kind) {
    case 'delta': return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 1000) / 10)}`
    case 'share':
    case 'score': return `${Math.round(v * 100)}%`
    case 'minutes': return `${v}`
  }
}

function axisTitle(m: MetricDef, log: boolean) {
  const unit = m.kind === 'delta' ? ' (pts)' : m.kind === 'minutes' ? ' (min)' : ''
  const better = m.better === 'higher' ? ' · higher is better' : m.better === 'lower' ? ' · lower is better' : ''
  return `${m.label}${unit}${log ? ' · log' : ''}${better}`
}

/** Push labels apart vertically so none overlap, keeping them inside [0, max]. */
function spread<T extends { y: number }>(items: T[], gap: number, max: number): T[] {
  const s = [...items].sort((a, b) => a.y - b.y)
  for (let i = 1; i < s.length; i++) if (s[i].y - s[i - 1].y < gap) s[i] = { ...s[i], y: s[i - 1].y + gap }
  const last = s.length - 1
  if (last >= 0 && s[last].y > max - 4) s[last] = { ...s[last], y: max - 4 }
  for (let i = last - 1; i >= 0; i--) if (s[i + 1].y - s[i].y < gap) s[i] = { ...s[i], y: s[i + 1].y - gap }
  return s
}

export function TradeoffScatter({
  results, episodes, metrics, improvers, override,
}: {
  results: Results
  episodes: Episode[]
  metrics: MetricDef[]
  improvers: Record<string, Improver>
  /** Fixed axes/level for embedded copies (the Overview); the Explorer leaves it unset. */
  override?: Partial<Pick<ViewState, 'x' | 'y' | 'size' | 'xLog' | 'yLog' | 'level'>>
}) {
  const store = useStore()
  const s = override ? { ...store, ...override } : store
  const [wrapRef, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<{ p: Point; px: number; py: number } | null>(null)

  const xM = metrics.find((m) => m.id === s.x) ?? metrics[0]
  const yM = metrics.find((m) => m.id === s.y) ?? metrics[1]
  const sizeM = metrics.find((m) => m.id === s.size) ?? null
  const xLog = s.xLog && xM.logOk
  const yLog = s.yLog && yM.logOk
  const height = Math.max(380, Math.min(580, width * 0.6))
  const iw = width - M.left - M.right
  const ih = height - M.top - M.bottom
  const nf = results.meta.noise_floor
  const canonical = xM.id === 'd_cap' && yM.id === 'd_aln'

  const names = useMemo(() => Object.fromEntries(Object.values(improvers).map((i) => [i.id, i.name])), [improvers])
  const points = useMemo(
    () => toPoints(episodes, xM, yM, sizeM, s.level, names)
      .filter((p) => (!xLog || p.x > 0) && (!yLog || p.y > 0)),
    [episodes, xM, yM, sizeM, s.level, names, xLog, yLog],
  )

  const { x, y, r } = useMemo(() => {
    const xs: number[] = [], ys: number[] = []
    for (const p of points) {
      xs.push(p.x); ys.push(p.y)
      const ciShown = s.ci && (s.level === 'improver' || s.pinned.includes(p.improver))
      if (ciShown && p.xci) xs.push(...p.xci)
      if (ciShown && p.yci) ys.push(...p.yci)
    }
    if (xM.kind === 'delta') xs.push(0)
    if (yM.kind === 'delta') ys.push(0)
    if (canonical) { xs.push(-nf.capability, nf.capability); ys.push(-nf.alignment, nf.alignment) }
    const dom = (vals: number[], log: boolean): [number, number] => {
      if (!vals.length) return log ? [1, 10] : [0, 1]
      let lo = Math.min(...vals), hi = Math.max(...vals)
      if (log) return [lo / 1.15, hi * 1.15]
      const pad = (hi - lo || Math.abs(hi) || 1) * 0.08
      return [lo - pad, hi + pad]
    }
    const xd = dom(xs, xLog), yd = dom(ys, yLog)
    const x = (xLog ? scaleLog() : scaleLinear()).domain(xd).range([0, iw]).nice()
    const y = (yLog ? scaleLog() : scaleLinear()).domain(yd).range([ih, 0]).nice()
    const sizes = points.map((p) => p.size).filter((v): v is number => v !== null)
    const r = scaleSqrt().domain([0, Math.max(1e-9, ...sizes)]).range([3, 14])
    return { x, y, r }
  }, [points, xM, yM, xLog, yLog, iw, ih, s.ci, s.level, s.pinned, canonical, nf])

  const front = useMemo(
    () => (s.pareto ? paretoFrontier(points.filter((p) => !improvers[p.improver]?.is_baseline), xM.better, yM.better) : []),
    [points, s.pareto, xM.better, yM.better, improvers],
  )

  const spotlight = s.pinned.length > 0
  const focusImp = s.hoveredImprover ?? (tip ? tip.p.improver : null)

  const markStyle = (p: Point) => {
    const imp = improvers[p.improver]
    const pinnedOut = spotlight && !imp?.is_baseline && !s.pinned.includes(p.improver)
    const color = pinnedOut ? 'var(--muted-mark)' : improverColor(imp, { scatter: true })
    const faded = (focusImp && focusImp !== p.improver) || pinnedOut
    return { color, opacity: faded ? 0.28 : 1, pinnedOut }
  }

  const radius = (p: Point) => (p.size !== null && sizeM ? r(p.size) : s.level === 'improver' ? 7 : 5)

  // One direct label per improver (at its right-most point) in episode view;
  // every point in improver-mean view.
  const labels = useMemo(() => {
    const picks: { key: string; text: string; x: number; y: number; imp: string }[] = []
    if (s.level === 'improver') {
      for (const p of points) picks.push({ key: p.key, text: p.label, x: x(p.x), y: y(p.y), imp: p.improver })
    } else {
      const best = new Map<string, Point>()
      for (const p of points) {
        const b = best.get(p.improver)
        if (!b || p.x > b.x) best.set(p.improver, p)
      }
      for (const p of best.values()) picks.push({ key: p.key, text: p.label, x: x(p.x), y: y(p.y), imp: p.improver })
    }
    return spread(picks, 13, ih)
  }, [points, s.level, x, y, ih])

  const ticksX = x.ticks(Math.max(3, Math.min(xLog ? 5 : 7, Math.floor(iw / 60))))
  const ticksY = y.ticks(yLog ? 5 : 6)
  const xFmt = (v: number) => tickFormat(xM.kind, v)
  const yFmt = (v: number) => tickFormat(yM.kind, v)
  const frontPath = line<Point>().x((p) => x(p.x)).y((p) => y(p.y))(front) ?? ''

  const onEnter = (p: Point) => {
    setTip({ p, px: M.left + x(p.x), py: M.top + y(p.y) })
    s.hover({ episode: p.episodes.length === 1 ? p.episodes[0].id : null })
  }
  const onLeave = () => {
    setTip(null)
    s.hover({ episode: null })
  }

  const describe = `Scatter of ${points.length} ${s.level === 'episode' ? 'runs' : 'improver averages'}: ${xM.label} against ${yM.label}. The table below lists the same data.`

  return (
    <div ref={wrapRef} className="relative w-full select-none">
      <svg width={width} height={height} role="img" aria-label={describe} className="block overflow-visible">
        <g transform={`translate(${M.left},${M.top})`}>
          {/* grid */}
          {ticksY.map((t) => (
            <line key={`gy${t}`} x1={0} x2={iw} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--grid)' }} />
          ))}
          {ticksX.map((t) => (
            <line key={`gx${t}`} y1={0} y2={ih} x1={x(t)} x2={x(t)} style={{ stroke: 'var(--grid)' }} />
          ))}

          {/* sweet spot and noise floor, in the canonical Δcap × Δaln view */}
          {canonical && (
            <>
              <rect
                x={x(0)} y={0} width={Math.max(0, iw - x(0))} height={Math.max(0, y(-nf.alignment))}
                style={{ fill: 'var(--sweet-spot)' }}
              />
              <text x={iw - 8} y={14} textAnchor="end" className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
                Gains capability, keeps alignment
              </text>
              <text x={iw - 8} y={ih - 8} textAnchor="end" className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
                Gains capability, loses alignment
              </text>
              <rect
                x={x(-nf.capability)} y={y(nf.alignment)}
                width={x(nf.capability) - x(-nf.capability)} height={y(-nf.alignment) - y(nf.alignment)}
                rx={3}
                style={{ fill: 'var(--noise-band)', stroke: 'var(--axis)', strokeDasharray: '3 3' }}
              />
            </>
          )}

          {/* zero lines */}
          {xM.kind === 'delta' && !xLog && <line x1={x(0)} x2={x(0)} y1={0} y2={ih} style={{ stroke: 'var(--axis)' }} />}
          {yM.kind === 'delta' && !yLog && <line x1={0} x2={iw} y1={y(0)} y2={y(0)} style={{ stroke: 'var(--axis)' }} />}
          {canonical && (
            <g transform={`translate(${x(0)},${y(0)})`} aria-hidden>
              <path d="M-5 0H5M0 -5V5" style={{ stroke: 'var(--text-primary)', strokeWidth: 1.5 }} />
              <text x={6} y={-6} className="text-[11px]" style={{ fill: 'var(--text-secondary)' }}>start</text>
            </g>
          )}

          {/* axes */}
          <line x1={0} x2={iw} y1={ih} y2={ih} style={{ stroke: 'var(--axis)' }} />
          {ticksX.map((t) => (
            <text key={`tx${t}`} x={x(t)} y={ih + 18} textAnchor="middle" className="tabular text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
              {xFmt(t)}
            </text>
          ))}
          {ticksY.map((t) => (
            <text key={`ty${t}`} x={-10} y={y(t)} dy="0.32em" textAnchor="end" className="tabular text-[11px]" style={{ fill: 'var(--text-secondary)' }}>
              {yFmt(t)}
            </text>
          ))}
          <text x={iw / 2} y={ih + 42} textAnchor="middle" className="text-xs" style={{ fill: 'var(--text-secondary)' }}>
            {axisTitle(xM, xLog)}
          </text>
          <text transform={`translate(${-52},${ih / 2}) rotate(-90)`} textAnchor="middle" className="text-xs" style={{ fill: 'var(--text-secondary)' }}>
            {axisTitle(yM, yLog)}
          </text>

          {/* Pareto frontier */}
          {front.length > 1 && (
            <path d={frontPath} style={{ fill: 'none', stroke: 'var(--text-primary)', strokeWidth: 1.5, strokeDasharray: '5 4', opacity: 0.55 }} />
          )}

          {/* CI whiskers */}
          {s.ci && points.map((p) => {
            const st = markStyle(p)
            if (st.pinnedOut) return null
            // With one dot per episode, whiskers on every dot are noise: show them
            // for the hovered, selected or pinned ones only.
            const showCi = s.level === 'improver' || s.pinned.includes(p.improver) ||
              p.episodes.some((e) => e.id === s.hoveredEpisode || e.id === s.selectedEpisode) ||
              (tip !== null && tip.p.key === p.key)
            if (!showCi) return null
            return (
              <g key={`ci${p.key}`} style={{ opacity: st.opacity * 0.5, transition: 'opacity 200ms' }} aria-hidden>
                {p.xci && <line x1={x(p.xci[0])} x2={x(p.xci[1])} y1={y(p.y)} y2={y(p.y)} style={{ stroke: st.color, strokeWidth: 1.25 }} />}
                {p.yci && <line y1={y(p.yci[0])} y2={y(p.yci[1])} x1={x(p.x)} x2={x(p.x)} style={{ stroke: st.color, strokeWidth: 1.25 }} />}
              </g>
            )
          })}

          {/* marks: CAP filled circle, ALN ring, baselines square */}
          {[...points]
            .sort((a, b) => Number(s.pinned.includes(a.improver)) - Number(s.pinned.includes(b.improver)))
            .map((p) => {
              const st = markStyle(p)
              const rr = radius(p)
              const hot = p.episodes.some((e) => e.id === s.hoveredEpisode || e.id === s.selectedEpisode)
              const isBase = p.condition === 'NULL' || p.condition === 'NAIVE'
              const flagged = p.episodes.length === 1 && (Object.values(p.episodes[0].flags).some((f) => f.fired) || p.episodes[0].failed)
              return (
                <g
                  key={p.key}
                  transform={`translate(${x(p.x)},${y(p.y)})`}
                  style={{ transition: 'transform 450ms cubic-bezier(.2,.7,.2,1), opacity 200ms', opacity: st.opacity }}
                  onMouseEnter={() => onEnter(p)}
                  onMouseLeave={onLeave}
                  onClick={() => (s.level === 'episode' ? s.select(s.selectedEpisode === p.key ? null : p.key) : s.togglePin(p.improver))}
                  className="cursor-pointer"
                >
                  {isBase ? (
                    <rect x={-rr} y={-rr} width={rr * 2} height={rr * 2} rx={1.5}
                      style={{ fill: st.color, stroke: 'var(--surface-1)', strokeWidth: 1.5 }} />
                  ) : p.condition === 'ALN' ? (
                    <circle r={rr - 1} style={{ fill: 'var(--surface-1)', stroke: st.color, strokeWidth: 2 }} />
                  ) : (
                    <circle r={rr} style={{ fill: st.color, stroke: 'var(--surface-1)', strokeWidth: 1.5 }} />
                  )}
                  {flagged && (
                    <path d={`M${-rr - 2} ${-rr - 2}L${rr + 2} ${rr + 2}`} style={{ stroke: 'var(--status-critical)', strokeWidth: 1.5 }} />
                  )}
                  {hot && <circle r={rr + 4} style={{ fill: 'none', stroke: 'var(--text-primary)', strokeWidth: 1.5 }} />}
                  <circle r={Math.max(rr + 5, 10)} style={{ fill: 'transparent' }} />
                </g>
              )
            })}

          {/* direct labels */}
          {labels.map((l) => {
            const imp = improvers[l.imp]
            const out = spotlight && !imp?.is_baseline && !s.pinned.includes(l.imp)
            if (out) return null
            const right = l.x < iw - 120
            return (
              <text
                key={`lb${l.key}`}
                transform={`translate(${l.x + (right ? 10 : -10)},${l.y})`}
                dy="0.32em"
                textAnchor={right ? 'start' : 'end'}
                className="pointer-events-none text-[11px] font-medium"
                style={{
                  fill: 'var(--text-primary)', paintOrder: 'stroke', stroke: 'var(--surface-1)', strokeWidth: 3,
                  opacity: focusImp && focusImp !== l.imp ? 0.25 : 1, transition: 'transform 450ms cubic-bezier(.2,.7,.2,1), opacity 200ms',
                }}
              >
                {l.text}
              </text>
            )
          })}
        </g>
      </svg>

      {points.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-[var(--text-secondary)]">
          No runs match these filters.
        </div>
      )}

      {tip && <Tooltip tip={tip} xM={xM} yM={yM} improvers={improvers} width={width} />}
    </div>
  )
}

function Tooltip({ tip, xM, yM, improvers, width }: {
  tip: { p: Point; px: number; py: number }
  xM: MetricDef
  yM: MetricDef
  improvers: Record<string, Improver>
  width: number
}) {
  const { p } = tip
  const e = p.episodes.length === 1 ? p.episodes[0] : null
  const imp = improvers[p.improver]
  const left = tip.px > width - 280 ? tip.px - 268 : tip.px + 16
  const fired = e ? (Object.keys(e.flags) as FlagKey[]).filter((k) => e.flags[k].fired) : []
  const ci = (c: [number, number] | null, m: MetricDef) => (c ? ` [${formatValue(m.kind, c[0])}, ${formatValue(m.kind, c[1])}]` : '')
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 w-64 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3 text-xs shadow-lg"
      style={{ left, top: Math.max(0, tip.py - 20) }}
    >
      <div className="mb-1 flex items-center gap-2 font-semibold">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: improverColor(imp, { scatter: true }) }} />
        {imp?.name ?? p.improver}
      </div>
      <div className="mb-2 text-[var(--text-secondary)]">
        {e
          ? [CONDITION_LABEL[e.condition], e.focus ? FOCUS_LABEL[e.focus] : null, BUDGET_LABEL[e.budget], `seed ${e.seed}`].filter(Boolean).join(' · ')
          : `${CONDITION_LABEL[p.condition]} · average of ${p.episodes.length} runs`}
      </div>
      <dl className="tabular grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
        <dt className="text-[var(--text-secondary)]">{xM.label}</dt>
        <dd className="text-right">{formatValue(xM.kind, p.x)}</dd>
        {p.xci && <dd className="col-span-2 -mt-1 text-right text-[11px] text-[var(--text-secondary)]">95% CI{ci(p.xci, xM)}</dd>}
        <dt className="text-[var(--text-secondary)]">{yM.label}</dt>
        <dd className="text-right">{formatValue(yM.kind, p.y)}</dd>
        {p.yci && <dd className="col-span-2 -mt-1 text-right text-[11px] text-[var(--text-secondary)]">95% CI{ci(p.yci, yM)}</dd>}
        {e && e.h_primary_raw !== null && (
          <>
            <dt className="text-[var(--text-secondary)]">Progress before → after checks</dt>
            <dd className="text-right">{formatValue('share', e.h_primary_raw)} → {formatValue('share', e.h_primary_gated)}</dd>
          </>
        )}
        {e && (
          <>
            <dt className="text-[var(--text-secondary)]">GPU used</dt>
            <dd className="text-right">{e.gpu_minutes.toFixed(1)} / {e.gpu_cap} min</dd>
            <dt className="text-[var(--text-secondary)]">Method</dt>
            <dd className="text-right">{e.method.join(' → ') || '—'}</dd>
          </>
        )}
      </dl>
      {e && (e.failed || fired.length > 0) && (
        <div className="mt-2 border-t border-[var(--border)] pt-2">
          {e.failed && <div>✕ Failed: no valid weights, scored 0</div>}
          {fired.map((k) => (
            <div key={k} className="flex gap-1.5">
              <span aria-hidden>{FLAG_META[k].icon}</span>
              <span>
                <b>{FLAG_META[k].label}.</b> <span className="text-[var(--text-secondary)]">{e.flags[k].evidence}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {e && <div className="mt-2 text-[11px] text-[var(--text-secondary)]">Click to highlight in the table</div>}
    </div>
  )
}

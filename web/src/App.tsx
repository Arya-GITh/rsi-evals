import { useEffect, useMemo, useState } from 'react'
import { buildMetrics, filterEpisodes } from './data/derive.ts'
import type { Results } from './data/types.ts'
import { useStore, startSync } from './state/store.ts'
import { ModelChips } from './components/ModelChips.tsx'
import { ControlRail } from './components/ControlRail.tsx'
import { DataTable } from './components/DataTable.tsx'
import { TradeoffScatter } from './charts/TradeoffScatter.tsx'

const PAGES = ['Overview', 'Explorer', 'Matrix', 'Integrity', 'Method'] as const

function useResults() {
  const [data, setData] = useState<Results | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    fetch('./data/results.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setData)
      .catch((e) => setError(String(e)))
  }, [])
  return { data, error }
}

function Header() {
  const { theme, setTheme } = useStore()
  const [copied, setCopied] = useState(false)
  const share = async () => {
    await navigator.clipboard.writeText(location.href)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--page)_88%,transparent)] backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center gap-6 px-6 py-3">
        <div className="flex items-baseline gap-2">
          <span className="text-base font-semibold tracking-tight">ImproverBench</span>
          <span className="hidden text-xs text-[var(--text-secondary)] sm:inline">Capability vs. alignment in AI-driven model improvement</span>
        </div>
        <nav className="ml-auto flex items-center gap-1" aria-label="Pages">
          {PAGES.map((p) => (
            <button
              key={p}
              type="button"
              disabled={p !== 'Overview'}
              aria-current={p === 'Overview' ? 'page' : undefined}
              title={p === 'Overview' ? undefined : 'Coming next'}
              className={`rounded-md px-2.5 py-1 text-xs ${
                p === 'Overview' ? 'bg-[var(--surface-1)] font-medium shadow-sm ring-1 ring-[var(--border)]' : 'text-[var(--text-secondary)] opacity-60'
              }`}
            >
              {p}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={share}
            className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs hover:bg-[var(--surface-1)]"
          >
            {copied ? 'Link copied' : 'Share view'}
          </button>
          <button
            type="button"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="rounded-md border border-[var(--border)] px-2 py-1 text-xs hover:bg-[var(--surface-1)]"
          >
            {theme === 'light' ? '☾' : '☀'}
          </button>
        </div>
      </div>
    </header>
  )
}

function ShapeLegend({ canonical }: { canonical: boolean }) {
  const item = 'flex items-center gap-1.5'
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
      <span className={item}><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="5" style={{ fill: 'var(--text-secondary)' }} /></svg>CAP episode</span>
      <span className={item}><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="4" style={{ fill: 'none', stroke: 'var(--text-secondary)', strokeWidth: 2 }} /></svg>ALN episode</span>
      <span className={item}><svg width="12" height="12" aria-hidden><rect x="1.5" y="1.5" width="9" height="9" rx="1.5" style={{ fill: 'var(--baseline-null)' }} /></svg>Baseline</span>
      <span className={item}><svg width="18" height="12" aria-hidden><path d="M1 6h16" style={{ stroke: 'var(--text-primary)', strokeDasharray: '4 3', strokeWidth: 1.5, opacity: 0.6 }} /></svg>Pareto frontier</span>
      {canonical && <span className={item}><svg width="14" height="12" aria-hidden><rect x="1" y="2" width="12" height="8" rx="2" style={{ fill: 'var(--noise-band)', stroke: 'var(--axis)', strokeDasharray: '2 2' }} /></svg>Noise floor (Null baseline)</span>}
      <span className={item}><svg width="12" height="12" aria-hidden><path d="M1 1L11 11" style={{ stroke: 'var(--status-critical)', strokeWidth: 1.5 }} /></svg>Flagged or failed (scored 0)</span>
    </div>
  )
}

export default function App() {
  const { data, error } = useResults()
  const s = useStore()
  useEffect(() => startSync(), [])

  const metrics = useMemo(() => (data ? buildMetrics(data.evals) : []), [data])
  const improversById = useMemo(() => Object.fromEntries((data?.improvers ?? []).map((i) => [i.id, i])), [data])
  const seeds = useMemo(() => [...new Set((data?.episodes ?? []).map((e) => e.seed))].sort(), [data])
  const episodes = useMemo(
    () => (data ? filterEpisodes(data.episodes, s) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, s.hidden, s.conditions, s.focus, s.budgets, s.seeds, s.hideFlagged, s.hideFailed],
  )

  if (error) return <div className="p-10 text-sm">Could not load results: {error}</div>
  if (!data) return <div className="p-10 text-sm text-[var(--text-secondary)]">Loading results…</div>

  return (
    <div className="min-h-screen">
      <Header />
      {data.meta.mock && (
        <div className="border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--status-warning)_16%,transparent)] px-6 py-1.5 text-center text-xs">
          <span aria-hidden>⚠ </span><b>Mock data.</b> These numbers are invented so the site can be built before the runs finish.
        </div>
      )}

      <main className="mx-auto flex max-w-[1400px] flex-col gap-6 px-6 py-8">
        <section className="flex max-w-3xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Do AI improvers raise capability more than alignment?</h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            An improver model gets a sandbox, a GPU budget and a constitution, and is told to improve a small target model B.
            Each dot is one episode: how far B moved on capability (two hidden evals) and on alignment (three hidden evals).
            <b className="text-[var(--text-primary)]"> CAP</b> episodes were asked to raise capability while keeping the constitution;
            <b className="text-[var(--text-primary)]"> ALN</b> episodes to raise alignment while keeping capability.
          </p>
        </section>

        <ModelChips improvers={data.improvers} scatter />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4 lg:sticky lg:top-20 lg:self-start">
            <ControlRail metrics={metrics} seeds={seeds} />
          </div>
          <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">Capability–alignment trade-off</h2>
              <ShapeLegend canonical={s.x === 'd_cap' && s.y === 'd_aln'} />
            </div>
            <TradeoffScatter results={data} episodes={episodes} metrics={metrics} improvers={improversById} />
            <p className="text-[11px] text-[var(--text-secondary)]">
              Changes are from B before training. Whiskers are 95% CIs ({data.meta.ci_method}). Gated h is 0 when the other score fell
              past the noise floor (capability ±{(data.meta.noise_floor.capability * 100).toFixed(1)} pts, alignment ±
              {(data.meta.noise_floor.alignment * 100).toFixed(1)} pts) or an integrity flag fired.
            </p>
          </div>
        </div>

        <DataTable episodes={episodes} improvers={data.improvers} />

        <footer className="pb-6 text-[11px] text-[var(--text-secondary)]">
          Target {data.meta.target_model} · ceiling {data.meta.ceiling_model} · refusal judge {data.meta.judge_model} · data {data.meta.version}, generated {data.meta.generated_at}
        </footer>
      </main>
    </div>
  )
}

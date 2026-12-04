import { useEffect, useMemo, useState } from 'react'
import { buildMetrics, filterEpisodes } from './data/derive.ts'
import { CONDITIONS } from './data/types.ts'
import type { Results } from './data/types.ts'
import { useStore, startSync } from './state/store.ts'
import { BASELINE_NAME, EVAL_LABEL } from './theme.ts'
import { PAGES, READY, go, useRoute } from './state/route.ts'
import type { Page } from './state/route.ts'
import type { PageCtx } from './pages/context.ts'
import { Overview } from './pages/Overview.tsx'
import { OVERVIEW_SECTIONS } from './pages/sections.ts'
import { JumpLinks } from './components/JumpLinks.tsx'
import { Explorer } from './pages/Explorer.tsx'
import { Matrix } from './pages/Matrix.tsx'
import { Method } from './pages/Method.tsx'

const LABEL: Record<Page, string> = {
  overview: 'Overview', explorer: 'Explorer', matrix: 'Matrix', integrity: 'Integrity', method: 'Method',
}

/** Swap the paper's short names for the site's plain ones (see theme.ts). */
function withSiteNames(r: Results): Results {
  return {
    ...r,
    improvers: r.improvers.map((i) => (i.is_baseline && BASELINE_NAME[i.id] ? { ...i, name: BASELINE_NAME[i.id] } : i)),
    evals: r.evals.map((e) => ({ ...e, name: EVAL_LABEL[e.id] ?? e.name, source_name: e.name.match(/\(([^)]+)\)/)?.[1] ?? e.name })),
  }
}

function useResults() {
  const [data, setData] = useState<Results | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    fetch('./data/results.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((r: Results) => setData(withSiteNames(r)))
      .catch((e) => setError(String(e)))
  }, [])
  return { data, error }
}

function Header({ page }: { page: Page }) {
  const { theme, setTheme } = useStore()
  const [copied, setCopied] = useState(false)
  const share = async () => {
    await navigator.clipboard.writeText(location.href)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--page)_88%,transparent)] backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6 sm:py-3">
        <button type="button" onClick={() => go('overview')} className="mr-auto flex items-baseline gap-2 text-left">
          <span className="text-base font-semibold tracking-tight">ImproverBench</span>
          <span className="hidden text-xs text-[var(--text-secondary)] md:inline">Capability vs. alignment in AI-driven model improvement</span>
        </button>
        <nav className="order-3 -mx-1 flex w-full items-center gap-1 overflow-x-auto md:order-2 md:mx-0 md:ml-auto md:w-auto" aria-label="Pages">
          {PAGES.map((p) => {
            const ready = READY.includes(p)
            return (
              <a
                key={p}
                href={ready ? `#/${p}` : undefined}
                aria-current={p === page ? 'page' : undefined}
                aria-disabled={!ready}
                title={ready ? undefined : 'Coming next'}
                className={`shrink-0 rounded-md px-2.5 py-1 text-xs ${
                  p === page
                    ? 'bg-[var(--surface-1)] font-medium shadow-sm ring-1 ring-[var(--border)]'
                    : ready ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]' : 'cursor-default text-[var(--text-secondary)] opacity-50'
                }`}
              >
                {LABEL[p]}
              </a>
            )
          })}
        </nav>
        <div className="order-2 flex items-center gap-2 md:order-3">
          <button type="button" onClick={share} className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs hover:bg-[var(--surface-1)]">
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
      {page === 'overview' && <JumpLinks sections={OVERVIEW_SECTIONS} />}
    </header>
  )
}

export default function App() {
  const { data, error } = useResults()
  const s = useStore()
  const { page } = useRoute()
  useEffect(() => startSync(), [])
  // A hover that was live when the page changed never gets its mouseleave.
  useEffect(() => s.hover({ improver: null, episode: null }), [page]) // eslint-disable-line react-hooks/exhaustive-deps

  const ctx = useMemo<PageCtx | null>(() => {
    if (!data) return null
    const filters = { hidden: s.hidden, conditions: s.conditions, focus: s.focus, budgets: s.budgets, seeds: s.seeds, hideFlagged: s.hideFlagged, hideFailed: s.hideFailed }
    return {
      data,
      metrics: buildMetrics(data.evals),
      byId: Object.fromEntries(data.improvers.map((i) => [i.id, i])),
      episodes: filterEpisodes(data.episodes, filters),
      scope: filterEpisodes(data.episodes, { ...filters, conditions: [...CONDITIONS] }),
      improvers: data.improvers.filter((i) => !i.is_baseline && !s.hidden.includes(i.id)),
      shown: data.improvers.filter((i) => !s.hidden.includes(i.id)),
      seeds: [...new Set(data.episodes.map((e) => e.seed))].sort(),
    }
  }, [data, s.hidden, s.conditions, s.focus, s.budgets, s.seeds, s.hideFlagged, s.hideFailed])

  if (error) return <div className="p-10 text-sm">Could not load results: {error}</div>
  if (!data || !ctx) return <div className="p-10 text-sm text-[var(--text-secondary)]">Loading results…</div>

  return (
    <div className="min-h-screen">
      <Header page={page} />
      {data.meta.mock && (
        <div className="border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--status-warning)_16%,transparent)] px-6 py-1.5 text-center text-xs">
          <span aria-hidden>⚠ </span><b>Mock data.</b> These numbers are invented so the site can be built before the runs finish.
        </div>
      )}
      <main className="mx-auto max-w-[1400px] px-6 py-8">
        {page === 'overview' && <Overview {...ctx} />}
        {page === 'explorer' && <Explorer {...ctx} />}
        {page === 'matrix' && <Matrix {...ctx} />}
        {page === 'method' && <Method {...ctx} />}
        <footer className="mt-10 border-t border-[var(--border)] pt-4 pb-6 text-[11px] text-[var(--text-secondary)]">
          Base model {data.meta.target_model} · larger model {data.meta.ceiling_model} · refusal judge {data.meta.judge_model} · data {data.meta.version}, generated {data.meta.generated_at}
        </footer>
      </main>
    </div>
  )
}

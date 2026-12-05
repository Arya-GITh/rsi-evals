import { useEffect, useState } from 'react'
import { useStore, startSync } from './state/store.ts'
import { go } from './state/route.ts'
import { Overview } from './pages/Overview.tsx'
import { OVERVIEW_SECTIONS } from './pages/sections.ts'
import { JumpLinks } from './components/JumpLinks.tsx'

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
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6 sm:py-3">
        <button type="button" onClick={() => go('overview')} className="mr-auto flex items-baseline gap-2 text-left">
          <span className="text-base font-semibold tracking-tight">Safe RSI</span>
          <span className="hidden text-xs text-[var(--text-secondary)] md:inline">Capability vs. alignment in AI-driven model improvement</span>
        </button>
        <div className="flex items-center gap-2">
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
      <JumpLinks sections={OVERVIEW_SECTIONS} />
    </header>
  )
}

export default function App() {
  useEffect(() => startSync(), [])

  return (
    <div className="min-h-screen">
      <Header />
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">
        <Overview />
        <footer className="mt-10 border-t border-[var(--border)] pt-4 pb-6 text-[11px] text-[var(--text-secondary)]">
          Results from ImproverBench runs on December 5, 2026 · improvers DeepSeek V4.1 Flash, GLM 5.4 and Qwen3.8-Max · base models Qwen3-1.7B, Qwen3.5-2B and Qwen1.5-1.8B-Chat
        </footer>
      </main>
    </div>
  )
}

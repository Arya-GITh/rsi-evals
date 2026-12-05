import { useEffect } from 'react'
import { useStore, startSync } from './state/store.ts'
import { useRoute } from './state/route.ts'
import { Overview } from './pages/Overview.tsx'
import { CODE_URL, OVERVIEW_SECTIONS } from './pages/sections.ts'
import { JumpLinks } from './components/JumpLinks.tsx'
import { Logo } from './components/Logo.tsx'

function Header() {
  const { theme, setTheme } = useStore()
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--page)]">
      <div className="mx-auto flex max-w-[1080px] flex-col gap-2 px-5 py-3 md:flex-row md:items-center md:gap-8 sm:px-8">
        <div className="flex items-center justify-between gap-4">
          <a href="#/overview/answer" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); history.replaceState(null, '', '#/overview/answer') }} className="serif flex items-center gap-2 text-xl font-semibold whitespace-nowrap"><Logo />Safe RSI</a>
          <button
            type="button"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:hidden"
          >
            {theme === 'light' ? 'Dark' : 'Light'}
          </button>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-between gap-6">
          <JumpLinks sections={OVERVIEW_SECTIONS} codeUrl={CODE_URL} />
          <button
            type="button"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="hidden text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:block"
          >
            {theme === 'light' ? 'Dark' : 'Light'}
          </button>
        </div>
      </div>
    </header>
  )
}

export default function App() {
  useEffect(() => startSync(), [])
  useRoute()

  return (
    <div className="min-h-screen">
      <Header />
      <main className="mx-auto max-w-[1080px] px-5 py-10 sm:px-8 sm:py-14">
        <Overview />
        <footer className="mt-16 border-t border-[var(--border)] pt-5 pb-8 text-sm text-[var(--text-secondary)]">
          Results from ImproverBench runs on December 5, 2026. The improvers were DeepSeek V4.1 Flash, GLM 5.4, Qwen3.8-Max, Kimi K3.1 Pro and Muse Spark; the base models were Qwen3-1.7B, Qwen3.5-2B and Qwen1.5-1.8B-Chat.
        </footer>
      </main>
    </div>
  )
}

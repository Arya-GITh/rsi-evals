import { useEffect, useState } from 'react'

/** The top bar's section links; the section in view is marked. */
export function JumpLinks({ sections, codeUrl }: { sections: { id: string; label: string }[]; codeUrl: string }) {
  const [active, setActive] = useState(sections[0]?.id)
  useEffect(() => {
    const seen = new Map<string, boolean>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting)
        const first = sections.find((s) => seen.get(s.id))
        if (first) setActive(first.id)
      },
      { rootMargin: '-80px 0px -55% 0px' },
    )
    const t = requestAnimationFrame(() => sections.forEach((s) => { const el = document.getElementById(s.id); if (el) io.observe(el) }))
    // The last section can't scroll to the top, so mark it once the page is at the bottom.
    const atEnd = () => {
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) setActive(sections[sections.length - 1]?.id)
    }
    window.addEventListener('scroll', atEnd, { passive: true })
    return () => { cancelAnimationFrame(t); io.disconnect(); window.removeEventListener('scroll', atEnd) }
  }, [sections])

  const link = 'whitespace-nowrap py-1 text-sm transition-colors'
  return (
    <nav aria-label="Sections" className="-mx-1 flex min-w-0 items-center gap-5 overflow-x-auto px-1">
      {sections.map((s) => (
        <a
          key={s.id}
          href={`#/overview/${s.id}`}
          onClick={(e) => {
            // Scroll here rather than relying on the hash router, so the link works even if the hash is unchanged.
            const el = document.getElementById(s.id)
            if (!el) return
            e.preventDefault()
            el.scrollIntoView({ behavior: 'smooth', block: 'start' })
            history.replaceState(null, '', `#/overview/${s.id}`)
            setActive(s.id)
          }}
          aria-current={active === s.id ? 'location' : undefined}
          className={`${link} ${active === s.id ? 'text-[var(--text-primary)] underline decoration-[var(--accent)] decoration-2 underline-offset-[6px]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}
        >
          {s.label}
        </a>
      ))}
      <a href={codeUrl} target="_blank" rel="noreferrer" className={`${link} text-[var(--text-secondary)] hover:text-[var(--text-primary)]`}>
        Code on GitHub
      </a>
    </nav>
  )
}

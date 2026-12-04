import { useEffect, useState } from 'react'

/** A row of section links under the header; the section in view is marked. */
export function JumpLinks({ sections }: { sections: { id: string; label: string }[] }) {
  const [active, setActive] = useState(sections[0]?.id)
  useEffect(() => {
    const seen = new Map<string, boolean>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting)
        const first = sections.find((s) => seen.get(s.id))
        if (first) setActive(first.id)
      },
      { rootMargin: '-110px 0px -55% 0px' },
    )
    // Sections render after data loads; look them up on the next frame.
    const t = requestAnimationFrame(() => sections.forEach((s) => { const el = document.getElementById(s.id); if (el) io.observe(el) }))
    return () => { cancelAnimationFrame(t); io.disconnect() }
  }, [sections])

  return (
    <nav aria-label="Sections on this page" className="border-t border-[var(--border)]">
      <div className="mx-auto flex max-w-[1400px] gap-1 overflow-x-auto px-6 py-1.5">
        {sections.map((s) => (
          <a
            key={s.id}
            href={`#/overview/${s.id}`}
            aria-current={active === s.id ? 'location' : undefined}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-xs transition-colors ${
              active === s.id ? 'bg-[var(--text-primary)] text-[var(--surface-1)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {s.label}
          </a>
        ))}
      </div>
    </nav>
  )
}

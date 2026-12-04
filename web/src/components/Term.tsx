import { useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { GLOSSARY } from '../glossary.ts'
import type { GlossaryKey } from '../glossary.ts'

/**
 * A term with a dotted underline; hover or focus shows its definition.
 * The popover is display:none when closed (so it never widens the page) and
 * is nudged left on open so it stays inside the viewport on narrow screens.
 */
export function Term({ k, children }: { k: GlossaryKey; children: ReactNode }) {
  const id = useId()
  const tip = useRef<HTMLSpanElement>(null)
  const [shift, setShift] = useState(0)
  const place = () => {
    const el = tip.current
    if (!el) return
    requestAnimationFrame(() => {
      const r = el.getBoundingClientRect()
      const over = r.right - shift - (document.documentElement.clientWidth - 8)
      setShift(over > 0 ? over : 0)
    })
  }
  return (
    <span className="group/term relative inline" onMouseEnter={place} onFocus={place}>
      <span
        tabIndex={0}
        aria-describedby={id}
        className="cursor-help underline decoration-[var(--axis)] decoration-dotted decoration-[1.5px] underline-offset-[3px] outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[var(--series-1)]"
      >
        {children}
      </span>
      <span
        ref={tip}
        id={id}
        role="tooltip"
        style={{ transform: shift ? `translateX(-${shift}px)` : undefined }}
        className="pointer-events-none absolute left-0 top-full z-40 mt-1.5 hidden w-64 max-w-[calc(100vw-1rem)] rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-2.5 text-left text-xs font-normal normal-case leading-snug tracking-normal text-[var(--text-primary)] shadow-lg group-hover/term:block group-focus-within/term:block"
      >
        {GLOSSARY[k]}
      </span>
    </span>
  )
}

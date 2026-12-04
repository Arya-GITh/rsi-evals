import type { Improver } from '../data/types.ts'
import { useStore } from '../state/store.ts'
import { MAX_PINNED } from '../state/url.ts'
import { improverColor } from '../theme.ts'

/**
 * The on/off bar for every model. Click toggles, Alt/Shift-click solos,
 * the pin button spotlights (up to 3). Doubles as the color legend.
 */
export function ModelChips({ improvers, scatter }: { improvers: Improver[]; scatter: boolean }) {
  const { hidden, pinned, toggleHidden, solo, togglePin, hover, hoveredImprover } = useStore()
  const all = improvers.map((i) => i.id)

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Models shown">
      {improvers.map((imp) => {
        const on = !hidden.includes(imp.id)
        const isPinned = pinned.includes(imp.id)
        const color = improverColor(imp, { scatter })
        const grayInScatter = scatter && !imp.is_baseline && (imp.slot ?? 0) > 3
        return (
          <div
            key={imp.id}
            onMouseEnter={() => hover({ improver: imp.id })}
            onMouseLeave={() => hover({ improver: null })}
            className={`group flex items-center rounded-full border text-xs transition-all ${
              on ? 'border-[var(--border)] bg-[var(--surface-1)]' : 'border-dashed border-[var(--axis)] opacity-50'
            } ${hoveredImprover === imp.id ? 'ring-2 ring-[var(--axis)]' : ''} ${isPinned ? 'ring-2 ring-[var(--text-primary)]' : ''}`}
          >
            <button
              type="button"
              aria-pressed={on}
              title={`${on ? 'Hide' : 'Show'} ${imp.name}. Alt- or Shift-click to show only this one.${grayInScatter ? ' Drawn in gray in scatter charts: only three colors stay distinguishable there.' : ''}`}
              onClick={(e) => (e.altKey || e.shiftKey ? solo(imp.id, all) : toggleHidden(imp.id))}
              className="flex items-center gap-2 py-1.5 pl-3 pr-2"
            >
              <svg width="12" height="12" aria-hidden>
                {imp.is_baseline ? (
                  <rect x="1.5" y="1.5" width="9" height="9" rx="1.5" style={{ fill: color }} />
                ) : (
                  <circle cx="6" cy="6" r="5" style={{ fill: color }} />
                )}
              </svg>
              <span className={on ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] line-through'}>{imp.name}</span>
              {!imp.is_baseline && <span className="text-[var(--text-secondary)]">{imp.provider}</span>}
            </button>
            {!imp.is_baseline && (
              <button
                type="button"
                aria-pressed={isPinned}
                aria-label={`${isPinned ? 'Unpin' : 'Pin'} ${imp.name}`}
                title={isPinned ? 'Unpin' : `Pin: spotlight this model and dim the rest (up to ${MAX_PINNED})`}
                onClick={() => togglePin(imp.id)}
                className={`mr-1 rounded-full px-1.5 py-1 transition-opacity ${
                  isPinned ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] opacity-0 group-hover:opacity-100 focus:opacity-100'
                }`}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden fill={isPinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                  <path d="M12 17v5M9 3h6l-1 7 4 3v2H6v-2l4-3z" />
                </svg>
              </button>
            )}
          </div>
        )
      })}
      <span
        tabIndex={0}
        title="Click a model to show or hide it. Alt- or Shift-click to show only that one. Hover and press the pin to spotlight it."
        aria-label="How to use the model buttons: click to show or hide, Alt- or Shift-click to show only one, pin to spotlight."
        className="ml-1 flex h-5 w-5 cursor-help items-center justify-center rounded-full border border-[var(--border)] text-[11px] text-[var(--text-secondary)]"
      >
        ?
      </span>
    </div>
  )
}

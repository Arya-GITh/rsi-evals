import type { ReactNode } from 'react'

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">{title}</h3>
      {children}
    </section>
  )
}

/** Multi-select chips for a filter. */
export function ChipGroup<T extends string | number>({
  options, selected, onToggle, label,
}: {
  options: { value: T; label: string }[]
  selected: T[]
  onToggle: (v: T) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = selected.includes(o.value)
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(o.value)}
            className={`rounded-md border px-2 py-1 text-xs transition-colors ${
              on
                ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--surface-1)]'
                : 'border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--axis)]'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Single-select segmented control. */
export function Segmented<T extends string>({
  options, value, onChange, label,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-[var(--border)] p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded px-2.5 py-1 text-xs transition-colors ${
            value === o.value
              ? 'bg-[var(--text-primary)] text-[var(--surface-1)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={`flex items-center justify-between gap-3 text-xs ${disabled ? 'opacity-40' : 'cursor-pointer'}`}>
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${checked ? 'bg-[var(--series-1)]' : 'bg-[var(--axis)]'}`}
      >
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${checked ? 'left-3.5' : 'left-0.5'}`} />
      </button>
    </label>
  )
}

export function Select({
  value, onChange, options, label,
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string; group?: string }[]
  label: string
}) {
  const groups = [...new Set(options.map((o) => o.group ?? ''))]
  return (
    <label className="flex flex-col gap-1 text-xs">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
      >
        {groups.map((g) =>
          g ? (
            <optgroup key={g} label={g}>
              {options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </optgroup>
          ) : (
            options.filter((o) => !o.group).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
          ),
        )}
      </select>
    </label>
  )
}

// One store for the whole site: the shareable view (mirrored to the URL) plus
// transient hover/selection state that every chart and the table share.

import { create } from 'zustand'
import { decodeState, encodeState, DEFAULTS, MAX_PINNED } from './url.ts'
import type { ViewState } from './url.ts'

type Theme = 'light' | 'dark'

interface Transient {
  hoveredEpisode: string | null
  hoveredImprover: string | null
  selectedEpisode: string | null
  theme: Theme
}

interface Actions {
  set: (patch: Partial<ViewState>) => void
  toggleIn: <K extends 'hidden' | 'conditions' | 'focus' | 'budgets' | 'seeds'>(key: K, value: ViewState[K][number]) => void
  toggleHidden: (id: string) => void
  solo: (id: string, all: string[]) => void
  togglePin: (id: string) => void
  hover: (h: { episode?: string | null; improver?: string | null }) => void
  select: (episode: string | null) => void
  reset: () => void
  setTheme: (t: Theme) => void
}

export type Store = ViewState & Transient & Actions

const initialTheme = (): Theme => {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('ib-theme') : null
  return saved === 'dark' ? 'dark' : 'light'
}

export const useStore = create<Store>((set, get) => ({
  ...decodeState(typeof location !== 'undefined' ? location.search : ''),
  hoveredEpisode: null,
  hoveredImprover: null,
  selectedEpisode: null,
  theme: initialTheme(),

  set: (patch) => set(patch),

  // List filters never go empty: removing the last value is a no-op.
  toggleIn: (key, value) => {
    const cur = get()[key] as unknown[]
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]
    if (key !== 'hidden' && next.length === 0) return
    set({ [key]: next } as Partial<ViewState>)
  },

  toggleHidden: (id) => {
    const { hidden, pinned } = get()
    const hiding = !hidden.includes(id)
    set({
      hidden: hiding ? [...hidden, id] : hidden.filter((h) => h !== id),
      pinned: hiding ? pinned.filter((p) => p !== id) : pinned,
    })
  },

  solo: (id, all) => {
    const { hidden } = get()
    const others = all.filter((a) => a !== id)
    const alreadySolo = others.every((o) => hidden.includes(o)) && !hidden.includes(id)
    set({ hidden: alreadySolo ? [] : others, pinned: [] })
  },

  // At most MAX_PINNED: pinning a fourth drops the oldest pin.
  togglePin: (id) => {
    const { pinned, hidden } = get()
    if (pinned.includes(id)) return set({ pinned: pinned.filter((p) => p !== id) })
    set({ pinned: [...pinned, id].slice(-MAX_PINNED), hidden: hidden.filter((h) => h !== id) })
  },

  hover: ({ episode, improver }) =>
    set({
      ...(episode !== undefined ? { hoveredEpisode: episode } : {}),
      ...(improver !== undefined ? { hoveredImprover: improver } : {}),
    }),

  select: (episode) => set({ selectedEpisode: episode }),

  reset: () => set({ ...DEFAULTS }),

  setTheme: (theme) => {
    localStorage.setItem('ib-theme', theme)
    set({ theme })
  },
}))

/** Keep the query string and the <html data-theme> attribute in step with the store. */
export function startSync() {
  const apply = (s: Store) => {
    const q = encodeState(s)
    const url = `${location.pathname}${q ? `?${q}` : ''}${location.hash}`
    if (url !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(null, '', url)
    document.documentElement.dataset.theme = s.theme
  }
  apply(useStore.getState())
  return useStore.subscribe(apply)
}

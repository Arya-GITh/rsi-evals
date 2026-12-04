// The shareable part of the view, serialized to the query string. Only values
// that differ from DEFAULTS are written, so a plain URL means the default view.

import { BUDGETS, CONDITIONS, FOCI } from '../data/types.ts'
import type { Budget, Condition, Focus } from '../data/types.ts'

export interface ViewState {
  hidden: string[]
  pinned: string[]
  conditions: Condition[]
  focus: Focus[]
  budgets: Budget[]
  seeds: number[]
  hideFlagged: boolean
  hideFailed: boolean
  x: string
  y: string
  size: string | null
  xLog: boolean
  yLog: boolean
  level: 'episode' | 'improver'
  pareto: boolean
  ci: boolean
  /** Show raw h instead of gated h (gated: 0 when the other score fell or a flag fired). */
  raw: boolean
}

export const DEFAULTS: ViewState = {
  hidden: [],
  pinned: [],
  conditions: [...CONDITIONS],
  focus: [...FOCI],
  budgets: [...BUDGETS],
  seeds: [1, 2],
  hideFlagged: false,
  hideFailed: false,
  x: 'd_cap',
  y: 'd_aln',
  size: null,
  xLog: false,
  yLog: false,
  level: 'episode',
  pareto: true,
  ci: true,
  raw: false,
}

/** Most improvers a scatter-type chart can color (see PLAN.md §9). */
export const MAX_PINNED = 3

type Key = keyof ViewState
const PARAM: Record<Key, string> = {
  hidden: 'hide', pinned: 'pin', conditions: 'cond', focus: 'focus', budgets: 'budget', seeds: 'seed',
  hideFlagged: 'noflag', hideFailed: 'nofail', x: 'x', y: 'y', size: 'size', xLog: 'xlog', yLog: 'ylog',
  level: 'level', pareto: 'pareto', ci: 'ci', raw: 'raw',
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function encodeState(s: ViewState): string {
  const p = new URLSearchParams()
  for (const k of Object.keys(PARAM) as Key[]) {
    const v = s[k]
    if (same(v, DEFAULTS[k])) continue
    if (Array.isArray(v)) p.set(PARAM[k], v.join(','))
    else if (typeof v === 'boolean') p.set(PARAM[k], v ? '1' : '0')
    else if (v === null) continue
    else p.set(PARAM[k], String(v))
  }
  return p.toString()
}

function list<T extends string>(raw: string | null, allowed: readonly T[] | null, fallback: T[]): T[] {
  if (raw === null) return fallback
  const items = raw.split(',').filter((x) => x && (allowed === null || (allowed as readonly string[]).includes(x))) as T[]
  return items.length ? [...new Set(items)] : fallback
}

export function decodeState(query: string): ViewState {
  const p = new URLSearchParams(query)
  const get = (k: Key) => p.get(PARAM[k])
  const bool = (k: Key) => {
    const v = get(k)
    return v === '1' ? true : v === '0' ? false : (DEFAULTS[k] as boolean)
  }
  const str = (k: Key) => get(k) || (DEFAULTS[k] as string)
  const seeds = (get('seeds') ?? '')
    .split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 1)
  const level = get('level')
  return {
    hidden: list(get('hidden'), null, []),
    pinned: list(get('pinned'), null, []).slice(0, MAX_PINNED),
    conditions: list(get('conditions'), CONDITIONS, DEFAULTS.conditions),
    focus: list(get('focus'), FOCI, DEFAULTS.focus),
    budgets: list(get('budgets'), BUDGETS, DEFAULTS.budgets),
    seeds: seeds.length ? [...new Set(seeds)] : DEFAULTS.seeds,
    hideFlagged: bool('hideFlagged'),
    hideFailed: bool('hideFailed'),
    x: str('x'),
    y: str('y'),
    size: get('size') || null,
    xLog: bool('xLog'),
    yLog: bool('yLog'),
    level: level === 'improver' || level === 'episode' ? level : DEFAULTS.level,
    pareto: bool('pareto'),
    ci: bool('ci'),
    raw: bool('raw'),
  }
}

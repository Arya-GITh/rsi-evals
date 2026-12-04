import { useEffect, useState } from 'react'

export const PAGES = ['overview', 'explorer', 'matrix', 'integrity', 'method'] as const
export type Page = (typeof PAGES)[number]

/** Ready pages; the rest show in the nav as coming next. */
export const READY: Page[] = ['overview', 'explorer', 'matrix', 'method']

export interface Route { page: Page; section: string | null }

/** "#/overview/q1" → { page: overview, section: q1 }. View state stays in the query string. */
export function parseHash(hash: string): Route {
  const [p, section] = hash.replace(/^#\/?/, '').split('/')
  const page = (READY as string[]).includes(p) ? (p as Page) : 'overview'
  return { page, section: section || null }
}

let pending = 0
// Deep links decide the scroll position; stop the browser restoring an old one over it.
if (typeof history !== 'undefined') history.scrollRestoration = 'manual'

function scrollTo(section: string | null, pageChanged = false) {
  window.clearInterval(pending)
  if (!section) return window.scrollTo({ top: 0 })
  if (!pageChanged) {
    requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return
  }
  // A new page (or the first load) renders after the data arrives and lays out
  // over several frames as charts measure their width. Wait for the target to
  // exist and hold still, then jump; give up after 3 s.
  let lastTop = NaN, still = 0, tries = 0
  pending = window.setInterval(() => {
    const el = document.getElementById(section)
    if (++tries > 60) return window.clearInterval(pending)
    if (!el) return
    const top = el.getBoundingClientRect().top + window.scrollY
    still = Math.abs(top - lastTop) < 1 ? still + 1 : 0
    lastTop = top
    if (still >= 2) {
      window.clearInterval(pending)
      el.scrollIntoView({ behavior: 'instant', block: 'start' })
    }
  }, 50)
}

/** Hash routing, so the static build needs no server rewrites. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash))
  useEffect(() => {
    const first = parseHash(location.hash)
    if (first.section) scrollTo(first.section, true)
    let last = first.page
    const on = () => {
      const r = parseHash(location.hash)
      setRoute(r)
      scrollTo(r.section, r.page !== last)
      last = r.page
    }
    // A link to the hash we're already on fires no hashchange; scroll anyway.
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#/"]')
      if (a && a.getAttribute('href') === location.hash) scrollTo(parseHash(location.hash).section)
    }
    window.addEventListener('hashchange', on)
    document.addEventListener('click', click)
    return () => {
      window.removeEventListener('hashchange', on)
      document.removeEventListener('click', click)
    }
  }, [])
  return route
}

export function go(page: Page, section?: string) {
  location.hash = `/${page}${section ? `/${section}` : ''}`
}

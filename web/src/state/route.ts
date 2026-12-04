import { useEffect, useState } from 'react'

export const PAGES = ['overview', 'explorer', 'matrix', 'integrity', 'method'] as const
export type Page = (typeof PAGES)[number]

/** Ready pages; the rest show in the nav as coming next. */
export const READY: Page[] = ['overview', 'explorer', 'matrix', 'method']

const parse = (): Page => {
  const p = location.hash.replace(/^#\/?/, '') as Page
  return READY.includes(p) ? p : 'overview'
}

/** Hash routing (#/explorer), so the static build needs no server rewrites. */
export function useRoute(): Page {
  const [page, setPage] = useState<Page>(parse)
  useEffect(() => {
    const on = () => {
      setPage(parse())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return page
}

export function go(page: Page) {
  location.hash = `/${page}`
}

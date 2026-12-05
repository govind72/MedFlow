'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

/** sessionStorage key holding the last query string of a list page, e.g. "?type=Hospital". */
const lastKey = (path: string) => `medflow:list:${path}`

/** Remember the page's current query so "Back to …" links can return to it. */
function remember(path: string) {
  try { sessionStorage.setItem(lastKey(path), window.location.search) } catch { /* private mode */ }
}

/** Put one value in the address bar (or take it out when it is the default), without a new history entry. */
function writeParam(key: string, value: string | null) {
  const url = new URL(window.location.href)
  if (value === null || value === '') url.searchParams.delete(key)
  else url.searchParams.set(key, value)
  const next = url.pathname + url.search + url.hash
  if (next !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(null, '', next)
  }
  remember(url.pathname)
}

/**
 * State that lives in the address bar, so a list's filters, search, tab and
 * page are still there after opening a record and coming back.
 *
 *   const [type, setType] = useUrlState('type', 'ALL')
 *
 * The default value is left out of the URL. Pass `allowed` to ignore values
 * that are not one of a fixed set (e.g. an old or hand-typed link).
 */
export function useUrlState<T extends string = string>(key: string, fallback: NoInfer<T>, allowed?: readonly NoInfer<T>[]): [T, (v: T) => void] {
  const params = useSearchParams()
  const [value, setValue] = useState<T>(() => {
    const raw = params.get(key)
    if (raw === null) return fallback
    if (allowed && !allowed.includes(raw as T)) return fallback
    return raw as T
  })
  useRememberListQuery()
  const set = useCallback((v: T) => {
    setValue(v)
    writeParam(key, v === fallback ? null : v)
  }, [key, fallback])
  return [value, set]
}

/** Same as useUrlState, for whole numbers such as the page or rows per page. */
export function useUrlNumber(key: string, fallback: number, opts: { min?: number; allowed?: readonly number[] } = {}): [number, (v: number) => void] {
  const params = useSearchParams()
  const { min = 1, allowed } = opts
  const [value, setValue] = useState<number>(() => {
    const n = Number(params.get(key))
    if (!params.has(key) || !Number.isInteger(n) || n < min) return fallback
    if (allowed && !allowed.includes(n)) return fallback
    return n
  })
  const set = useCallback((v: number) => {
    setValue(v)
    writeParam(key, v === fallback ? null : String(v))
  }, [key, fallback])
  return [value, set]
}

/** Same as useUrlState, for on/off switches. */
export function useUrlFlag(key: string, fallback = false): [boolean, (v: boolean) => void] {
  const [raw, setRaw] = useUrlState<string>(key, fallback ? '1' : '0', ['0', '1'])
  return [raw === '1', useCallback((v: boolean) => setRaw(v ? '1' : '0'), [setRaw])]
}

/**
 * The link back to a list page, with the filters it had when you left it.
 * Starts as the plain path (same on server and client) and picks up the
 * saved query after mount.
 */
export function useListHref(path: string): string {
  const [href, setHref] = useState(path)
  useEffect(() => {
    let saved: string | null = null
    try { saved = sessionStorage.getItem(lastKey(path)) } catch { /* private mode */ }
    if (saved) Promise.resolve().then(() => setHref(path + saved))
  }, [path])
  return href
}

/** Records a list page's query on arrival, so a Back link finds it even before any filter changes. */
export function useRememberListQuery() {
  const pathname = usePathname()
  const params = useSearchParams()
  const query = params.toString()
  useEffect(() => { remember(pathname) }, [pathname, query])
}

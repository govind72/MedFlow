'use client'

import { useEffect } from 'react'

/**
 * Opens something (e.g. the "new order" form) when the page is visited with
 * ?new=1, then removes the parameter so a reload doesn't open it again.
 * Used by the quick search's "New order / Add customer / Add product" actions.
 */
export function useOpenFromQuery(open: () => void, param = 'new') {
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get(param) !== '1') return
    url.searchParams.delete(param)
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
    open()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

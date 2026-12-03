'use client'

import { useEffect } from 'react'

/**
 * Shared behaviour for every popup and side panel:
 * Escape closes it, and the page behind it doesn't scroll while it's open.
 */
export function useModalA11y(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])
}

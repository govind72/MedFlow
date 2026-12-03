'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Loader2 } from 'lucide-react'
import { useModalA11y } from '@/hooks/useModalA11y'

/**
 * Small confirmation popup for deactivate / remove / discard.
 * Names the thing and the consequence; Cancel on the left, the action on the right.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  busyLabel,
  icon,
  tone = 'danger',
  loading = false,
  cancelLabel = 'Cancel',
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void | Promise<void>
  title: string
  description: ReactNode
  confirmLabel: string
  busyLabel?: string
  icon?: ReactNode
  tone?: 'danger' | 'primary'
  loading?: boolean
  /** Text of the button that closes without doing anything. */
  cancelLabel?: string
}) {
  const safeClose = () => { if (!loading) onClose() }
  useModalA11y(open, safeClose)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // Focus Cancel on open, give focus back to the opener on close.
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    cancelRef.current?.focus()
    return () => opener?.focus?.()
  }, [open])

  if (!open) return null

  // Keep Tab inside the dialog.
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== 'Tab' || !panelRef.current) return
    const items = panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  const danger = tone === 'danger'
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div aria-hidden="true" onClick={safeClose} className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.4)' }} />
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-desc"
        onKeyDown={onKeyDown}
        className="palette-enter relative w-full max-w-md rounded-2xl p-6 shadow-xl"
        style={{ background: 'var(--bg-card)' }}
      >
        <div className="flex items-start gap-4">
          {icon && (
            <span aria-hidden="true" className="flex items-center justify-center w-11 h-11 rounded-xl shrink-0"
              style={{ background: danger ? 'var(--danger-bg)' : 'var(--teal-50)', color: danger ? 'var(--danger)' : 'var(--teal-500)' }}>
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h2 id="confirm-title" className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
            <div id="confirm-desc" className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>{description}</div>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-between gap-3">
          <button ref={cancelRef} type="button" onClick={safeClose} disabled={loading} className="btn-outline">{cancelLabel}</button>
          <button
            type="button"
            onClick={() => onConfirm()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-sm font-bold text-white transition-colors disabled:opacity-70"
            style={{ background: danger ? 'var(--danger)' : 'var(--teal-500)' }}
          >
            {loading && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            {loading ? (busyLabel ?? 'Working…') : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

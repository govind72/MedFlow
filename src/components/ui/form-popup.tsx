'use client'

import { createPortal } from 'react-dom'
import type { ComponentProps, ReactNode } from 'react'
import { Loader2, X } from 'lucide-react'

/**
 * Centered popup for the add / edit forms. Wide enough for a multi-column
 * layout so the whole form fits on screen; it only scrolls on very small screens.
 */
export function FormPopup({
  open, onClose, title, subtitle, icon, width = 880, formId, submitLabel, submittingLabel, submitIcon, loading, footerNote, extraActions, cancelLabel = 'Cancel', children,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  icon?: ReactNode
  width?: number
  formId: string
  submitLabel: string
  submittingLabel?: string
  submitIcon?: ReactNode
  loading?: boolean
  footerNote?: ReactNode
  /** More buttons before Cancel, e.g. Back in a stepped form. */
  extraActions?: ReactNode
  cancelLabel?: string
  children: ReactNode
}) {
  if (!open) return null
  const titleId = `${formId}-title`
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.4)' }} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="palette-enter relative w-full flex flex-col overflow-hidden"
        style={{ maxWidth: width, maxHeight: 'calc(100dvh - 24px)', background: 'var(--bg-card)', borderRadius: 18, boxShadow: '0 32px 64px -16px rgba(15,28,46,0.4)' }}
      >
        <header className="flex items-center gap-3 px-6 py-4 shrink-0" style={{ borderBottom: '1px solid var(--border-color)' }}>
          {icon && (
            <span className="flex items-center justify-center w-10 h-10 rounded-xl shrink-0" style={{ background: 'var(--teal-50)', color: 'var(--teal-500)' }}>
              {icon}
            </span>
          )}
          <div className="flex-1 min-w-0">
            <h2 id={titleId} className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
            {subtitle && <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="form-popup-close flex items-center justify-center w-9 h-9 rounded-lg shrink-0">
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">{children}</div>

        <footer className="flex items-center gap-3 px-6 py-3.5 shrink-0" style={{ borderTop: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
          <div className="hidden sm:block flex-1 min-w-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>{footerNote}</div>
          <div className="ml-auto flex items-center gap-3">
            {extraActions}
            <button type="button" onClick={onClose} className="form-popup-cancel rounded-lg px-4 py-2.5 text-sm font-medium">{cancelLabel}</button>
          </div>
          <button
            type="submit"
            form={formId}
            disabled={loading}
            className="flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
            style={{ background: 'var(--teal-500)', color: '#fff', minWidth: 140, opacity: loading ? 0.7 : 1, cursor: loading ? 'not-allowed' : 'pointer' }}
          >
            {loading ? <Loader2 size={15} className="animate-spin" /> : submitIcon}
            {loading ? (submittingLabel ?? 'Saving…') : submitLabel}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  )
}

/** A labelled form field with its error message. */
export function Field({ label, required, error, hint, className, children }: {
  label: string
  required?: boolean
  error?: string
  hint?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <label className={`block min-w-0 ${className ?? ''}`}>
      <span className="block mb-1 text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
        {label}{required && <span style={{ color: 'var(--danger)' }}> *</span>}
      </span>
      {children}
      {error ? (
        <span role="alert" className="block mt-1 text-[12px]" style={{ color: 'var(--danger)' }}>{error}</span>
      ) : hint ? (
        <span className="block mt-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>{hint}</span>
      ) : null}
    </label>
  )
}

export function TextInput({ hasError, className, ...props }: ComponentProps<'input'> & { hasError?: boolean }) {
  return <input aria-invalid={hasError || undefined} className={`form-input${hasError ? ' has-error' : ''} ${className ?? ''}`} {...props} />
}

export function SelectInput({ hasError, className, ...props }: ComponentProps<'select'> & { hasError?: boolean }) {
  return <select aria-invalid={hasError || undefined} className={`form-input${hasError ? ' has-error' : ''} ${className ?? ''}`} {...props} />
}

export function TextArea({ hasError, className, ...props }: ComponentProps<'textarea'> & { hasError?: boolean }) {
  return <textarea aria-invalid={hasError || undefined} className={`form-input${hasError ? ' has-error' : ''} ${className ?? ''}`} {...props} />
}

/** Group heading inside a form. */
export function FormSection({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={`min-w-0 ${className ?? ''}`}>
      <legend className="mb-3 text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</legend>
      {children}
    </fieldset>
  )
}

/** Pill buttons for picking one option, e.g. customer type or category. */
export function ChoicePills<T extends string>({ options, value, onChange, label }: {
  options: { value: T; label: string; color: string; bg: string; text: string; icon?: ReactNode }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(o => {
        const selected = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium"
            style={{
              border: `1.5px solid ${selected ? o.color : 'var(--border-color)'}`,
              background: selected ? o.bg : 'var(--bg-card)',
              color: selected ? o.text : 'var(--text-secondary)',
              transition: 'background-color 120ms, border-color 120ms',
            }}
          >
            {o.icon ?? <span className="w-2 h-2 rounded-full" style={{ background: o.color }} />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** A compact on/off card, used for "order form received" etc. */
export function CheckCard({ checked, onChange, title, sub }: { checked: boolean; onChange: (v: boolean) => void; title: string; sub?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-start gap-3 w-full rounded-xl px-3.5 py-3 text-left"
      style={{ border: `1.5px solid ${checked ? 'var(--success)' : 'var(--border-color)'}`, background: checked ? 'var(--success-bg)' : 'var(--bg-card)', transition: 'background-color 120ms, border-color 120ms' }}
    >
      <span className="mt-0.5 flex items-center justify-center w-[18px] h-[18px] rounded-md shrink-0"
        style={{ border: `1.5px solid ${checked ? 'var(--success)' : 'var(--border-md)'}`, background: checked ? 'var(--success)' : 'var(--bg-card)', color: '#fff' }}>
        {checked && <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium" style={{ color: checked ? 'var(--success-text)' : 'var(--text-primary)' }}>{title}</span>
        {sub && <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>{sub}</span>}
      </span>
    </button>
  )
}

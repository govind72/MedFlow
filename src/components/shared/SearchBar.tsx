'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Search, X, SlidersHorizontal } from 'lucide-react'

/**
 * Pill search bar: teal icon tile, clear button, and an optional "Filters"
 * popover living inside the same bar.
 */
export function SearchBar({
  id,
  value,
  onChange,
  placeholder,
  label,
  filters,
  activeFilterCount = 0,
  className,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  /** Accessible name of the search box. */
  label: string
  /** Contents of the Filters popover. Leave out for a plain search. */
  filters?: ReactNode
  activeFilterCount?: number
  className?: string
}) {
  return (
    <div
      className={`flex items-center gap-1 rounded-2xl p-1.5 border border-[var(--border-color)] bg-[var(--bg-subtle)] transition-[background-color,box-shadow,border-color] duration-200 focus-within:bg-[var(--bg-card)] focus-within:border-[var(--teal-500)] focus-within:ring-4 focus-within:ring-primary/10 ${className ?? ''}`}
    >
      <span aria-hidden="true" className="flex items-center justify-center w-9 h-9 rounded-xl shrink-0" style={{ background: 'var(--teal-50)', color: 'var(--teal-500)' }}>
        <Search size={16} />
      </span>
      <input
        id={id}
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex-1 min-w-0 h-9 bg-transparent px-2 text-sm outline-none [&::-webkit-search-cancel-button]:appearance-none placeholder:text-[var(--text-muted)]"
        style={{ color: 'var(--text-primary)' }}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          title="Clear search"
          className="row-icon-btn shrink-0"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
      {filters && <FilterPopover count={activeFilterCount}>{filters}</FilterPopover>}
    </div>
  )
}

function FilterPopover({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus() }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={btnRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 h-9 rounded-xl px-3 text-sm font-semibold transition-colors hover:bg-[var(--teal-50)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        style={{ color: count > 0 ? 'var(--teal-500)' : 'var(--text-secondary)' }}
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
        <span className="hidden sm:inline">Filters</span>
        {count > 0 && (
          <span className="flex items-center justify-center min-w-5 h-5 px-1 rounded-full text-[11px] font-bold tabular-nums" style={{ background: 'var(--teal-500)', color: '#fff' }}>
            <span className="sr-only">Active filters: </span>{count}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Filters"
          className="palette-enter absolute right-0 top-full z-30 mt-2 w-[min(320px,calc(100vw-32px))] rounded-2xl p-4 shadow-lg"
          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
        >
          {children}
        </div>
      )}
    </div>
  )
}

/** One labelled group inside the Filters popover. */
export function FilterGroup({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="mb-3 last:mb-0">
      <label htmlFor={htmlFor} className="micro-label block mb-1.5">{label}</label>
      {children}
    </div>
  )
}

/** Small removable chip showing an active filter. */
export function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full pl-3 pr-1 py-0.5 text-[12px] font-medium" style={{ background: 'var(--teal-50)', color: 'var(--teal-text)' }}>
      {label}
      <button type="button" onClick={onRemove} aria-label={`Remove filter: ${label}`} className="flex items-center justify-center w-6 h-6 rounded-full hover:bg-white/70">
        <X size={12} aria-hidden="true" />
      </button>
    </span>
  )
}

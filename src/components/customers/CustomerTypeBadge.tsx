'use client'

import { useLookups } from '@/contexts/LookupsContext'
import type { CustomerType } from '@/lib/utils/format'

interface CustomerTypeBadgeProps {
  type: CustomerType
  size?: 'sm' | 'md'
}

/** Customer type as a small tinted pill with a coloured dot and the type's name. */
export function CustomerTypeBadge({ type, size = 'md' }: CustomerTypeBadgeProps) {
  const cfg = useLookups().getCustomerType(type)
  return (
    <span
      className={`inline-flex items-center gap-[5px] font-medium whitespace-nowrap rounded-full ${size === 'sm' ? 'text-[11px] px-2 py-0.5' : 'text-[12px] px-2.5 py-[3px]'}`}
      style={{ background: cfg.bg, color: cfg.text }}
    >
      <span aria-hidden="true" className="rounded-full shrink-0 inline-block" style={{ width: 6, height: 6, background: cfg.dot }} />
      {cfg.label}
    </span>
  )
}

/** Active / Inactive pill. Inactive is the one worth noticing, so Active stays quiet. */
export function CustomerStatusBadge({ status }: { status: 'Active' | 'Inactive' }) {
  const active = status === 'Active'
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase whitespace-nowrap"
      style={{
        letterSpacing: '0.04em',
        background: active ? 'var(--success-bg)' : 'var(--bg-subtle)',
        color: active ? 'var(--success-text)' : 'var(--text-secondary)',
        border: `1px solid ${active ? 'color-mix(in srgb, var(--success) 30%, transparent)' : 'var(--border-color)'}`,
      }}
    >
      {status}
    </span>
  )
}

/** Initials tile tinted in the customer type's colour. */
export function CustomerAvatar({ name, type, size = 40 }: { name: string; type: string; size?: number }) {
  const cfg = useLookups().getCustomerType(type)
  const initials = name.trim().split(/\s+/).map((p) => p[0] ?? '').join('').toUpperCase().slice(0, 2)
  return (
    <span
      aria-hidden="true"
      className="flex items-center justify-center rounded-xl shrink-0 font-bold"
      style={{ width: size, height: size, background: cfg.bg, color: cfg.text, fontSize: size * 0.36 }}
    >
      {initials || '?'}
    </span>
  )
}

'use client'

import { Users } from 'lucide-react'
import { useLookups } from '@/contexts/LookupsContext'
import { customerTypeIcon } from './customerTypeIcons'

interface CustomerTypeTabsProps {
  activeType: string
  onTypeChange: (type: string) => void
  counts: Record<string, number>
  loading: boolean
}

/** Customer-type count cards that double as the filter for the list (same look as Products and Orders). */
export function CustomerTypeTabs({ activeType, onTypeChange, counts, loading }: CustomerTypeTabsProps) {
  const { activeCustomerTypes, getCustomerType } = useLookups()
  // Active types, plus any switched-off type that still has customers.
  const visible = [
    ...activeCustomerTypes.map((t) => t.code),
    ...Object.keys(counts).filter(
      (code) => code !== 'all' && counts[code] > 0 && !activeCustomerTypes.some((t) => t.code === code)
    ),
  ]
  const cards = [
    { key: 'ALL', label: 'All customers', hint: 'Show every customer', color: 'var(--navy-700)', count: counts.all ?? 0, Icon: Users, all: true },
    ...visible.map((code) => {
      const t = getCustomerType(code)
      return { key: code, label: t.label, hint: t.subtitle ? `${t.label}: ${t.subtitle}` : t.label, color: t.dot, count: counts[code] ?? 0, Icon: customerTypeIcon(code), all: false }
    }),
  ]

  return (
    <div role="group" aria-label="Filter by customer type" className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
      {cards.map((c) => {
        const active = activeType === c.key
        return (
          <button
            key={c.key}
            id={`customer-type-${c.key.toLowerCase()}`}
            type="button"
            onClick={() => onTypeChange(c.key)}
            aria-pressed={active}
            title={c.hint}
            className="relative flex flex-col gap-1 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            style={{
              background: active ? `color-mix(in srgb, ${c.color} 10%, var(--bg-card))` : 'var(--bg-card)',
              borderRadius: 16,
              border: `1px solid ${active ? c.color : 'var(--border-color)'}`,
              borderLeft: `3px solid ${c.color}`,
              boxShadow: active ? `0 0 0 3px color-mix(in srgb, ${c.color} 18%, transparent)` : 'none',
              padding: '12px 16px',
              transition: 'all 150ms',
            }}
          >
            <span className="truncate text-[11px] font-semibold uppercase" style={{ letterSpacing: '0.07em', color: active ? 'var(--text-primary)' : 'var(--text-muted)', paddingRight: 26 }}>
              {c.label}
            </span>
            {loading ? (
              <span className="skeleton block rounded-md" style={{ width: 44, height: 24, margin: '2px 0' }} />
            ) : (
              <span className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.1, color: 'var(--text-primary)' }}>
                {c.count.toLocaleString('en-IN')}
              </span>
            )}
            <span aria-hidden="true" style={{ position: 'absolute', right: 14, bottom: 12, color: c.color, opacity: active ? 0.8 : 0.45 }}>
              <c.Icon size={20} />
            </span>
          </button>
        )
      })}
    </div>
  )
}

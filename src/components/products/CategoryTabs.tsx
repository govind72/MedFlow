'use client'

import { Boxes, Pill } from 'lucide-react'
import { useLookups } from '@/contexts/LookupsContext'

interface CategoryTabsProps {
  activeCategory: string
  onCategoryChange: (category: string) => void
  counts: Record<string, number>
  loading: boolean
}

/** Category count cards that double as the filter for the list below (same look as the Orders cards). */
export function CategoryTabs({ activeCategory, onCategoryChange, counts, loading }: CategoryTabsProps) {
  const { activeCategories, getCategory } = useLookups()
  // Active categories, plus any switched-off one that still has products.
  const visible = [
    ...activeCategories.map((c) => c.code),
    ...Object.keys(counts).filter(
      (code) => code !== 'all' && counts[code] > 0 && !activeCategories.some((c) => c.code === code)
    ),
  ]
  const cards = [
    { key: 'ALL', label: 'All products', hint: 'Show every product', color: 'var(--navy-700)', count: counts.all ?? 0, all: true },
    ...visible.map((code) => {
      const d = getCategory(code)
      return { key: code, label: d.label, hint: d.subtitle ? `${d.label}: ${d.subtitle}` : d.label, color: d.dot, count: counts[code] ?? 0, all: false }
    }),
  ]

  return (
    <div role="group" aria-label="Filter by category" className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
      {cards.map((c) => {
        const active = activeCategory === c.key
        const Icon = c.all ? Boxes : Pill
        return (
          <button
            key={c.key}
            id={`category-tab-${c.key.toLowerCase()}`}
            type="button"
            onClick={() => onCategoryChange(c.key)}
            aria-pressed={active}
            title={c.hint}
            className="relative flex flex-col gap-1 text-left min-w-0"
            style={{
              background: active ? `color-mix(in srgb, ${c.color} 10%, var(--bg-card))` : 'var(--bg-card)',
              borderRadius: 16,
              border: `1px solid ${active ? c.color : 'var(--border-color)'}`,
              borderLeft: `3px solid ${c.color}`,
              boxShadow: active ? `0 0 0 3px color-mix(in srgb, ${c.color} 18%, transparent)` : 'none',
              padding: '14px 18px',
              transition: 'all 150ms',
            }}
          >
            <span className="truncate text-[11px] font-semibold uppercase" style={{ letterSpacing: '0.07em', color: active ? c.color : 'var(--text-muted)', paddingRight: 26 }}>
              {c.label}
            </span>
            {loading ? (
              <span className="block rounded-md" style={{ width: 48, height: 26, margin: '2px 0', background: 'var(--bg-subtle)' }} />
            ) : (
              <span className="tabular-nums" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1, color: c.all ? 'var(--text-primary)' : c.color }}>
                {c.count.toLocaleString('en-IN')}
              </span>
            )}
            <span aria-hidden="true" style={{ position: 'absolute', right: 16, bottom: 14, color: c.color, opacity: active ? 0.7 : 0.35 }}>
              <Icon size={20} />
            </span>
          </button>
        )
      })}
    </div>
  )
}

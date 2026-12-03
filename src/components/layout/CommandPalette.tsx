'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  LayoutDashboard, Package, Users, ShoppingCart, BarChart3, Settings, UserCircle,
  Plus, UserPlus, PackagePlus, Search, Building2, CornerDownLeft,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'

interface Item {
  id: string
  group: 'Actions' | 'Pages' | 'Customers'
  label: string
  hint?: string
  icon: typeof Package
  href: string
  keywords?: string
}

const PAGES: Item[] = [
  { id: 'p-dash', group: 'Pages', label: 'Dashboard', icon: LayoutDashboard, href: '/', keywords: 'home overview' },
  { id: 'p-orders', group: 'Pages', label: 'Orders', icon: ShoppingCart, href: '/orders', keywords: 'bills pending delivery' },
  { id: 'p-customers', group: 'Pages', label: 'Customers', icon: Users, href: '/customers', keywords: 'clients pharmacy hospital' },
  { id: 'p-products', group: 'Pages', label: 'Products', icon: Package, href: '/products', keywords: 'medicines catalog stock' },
  { id: 'p-reports', group: 'Pages', label: 'Reports', icon: BarChart3, href: '/reports', keywords: 'revenue analytics' },
  { id: 'p-profile', group: 'Pages', label: 'My profile', icon: UserCircle, href: '/profile', keywords: 'password account' },
]

const ACTIONS: Item[] = [
  { id: 'a-order', group: 'Actions', label: 'New order', icon: Plus, href: '/orders?new=1', keywords: 'create bill' },
  { id: 'a-customer', group: 'Actions', label: 'Add customer', icon: UserPlus, href: '/customers?new=1', keywords: 'create client' },
  { id: 'a-product', group: 'Actions', label: 'Add product', icon: PackagePlus, href: '/products?new=1', keywords: 'create medicine' },
]

interface CustomerHit { id: string; business_name: string; city: string | null; customer_type: string }

function matches(item: Item, q: string) {
  if (!q) return true
  const hay = `${item.label} ${item.hint ?? ''} ${item.keywords ?? ''}`.toLowerCase()
  return q.split(/\s+/).every(word => hay.includes(word))
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter()
  const { businessId, userRole } = useBusinessContext()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [customers, setCustomers] = useState<CustomerHit[] | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  const isAdmin = userRole === 'owner' || userRole === 'admin'

  // Load customers the first time the search opens.
  useEffect(() => {
    if (!open || customers) return
    const supabase = createClient()
    supabase
      .from('customers')
      .select('id, business_name, city, customer_type')
      .eq('business_id', businessId)
      .order('business_name')
      .then(({ data }) => setCustomers((data ?? []) as CustomerHit[]))
  }, [open, customers, businessId])

  useEffect(() => {
    if (!open) return
    Promise.resolve().then(() => { setQuery(''); setActive(0) })
    const t = setTimeout(() => inputRef.current?.focus(), 10)
    return () => clearTimeout(t)
  }, [open])

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pages = [...PAGES, ...(isAdmin ? [{ id: 'p-settings', group: 'Pages' as const, label: 'Customisation', icon: Settings, href: '/settings', keywords: 'settings delivery partners services order steps categories customer types business profile' }] : [])]
    const customerItems: Item[] = (customers ?? []).map(c => ({
      id: `c-${c.id}`,
      group: 'Customers',
      label: c.business_name,
      hint: [c.city, c.customer_type].filter(Boolean).join(', '),
      icon: Building2,
      href: `/customers/${c.id}`,
    }))
    return [
      ...ACTIONS.filter(i => matches(i, q)),
      ...pages.filter(i => matches(i, q)),
      // Customers only show once you start typing, so the list stays short.
      ...(q ? customerItems.filter(i => matches(i, q)).slice(0, 8) : []),
    ]
  }, [query, customers, isAdmin])

  const safeActive = Math.min(active, Math.max(items.length - 1, 0))

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${safeActive}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [safeActive])

  if (!open) return null

  function go(item: Item) {
    onClose()
    router.push(item.href)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(safeActive + 1, items.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(safeActive - 1, 0)) }
    else if (e.key === 'Enter' && items[safeActive]) { e.preventDefault(); go(items[safeActive]) }
    else if (e.key === 'Escape') { e.preventDefault(); onClose() }
  }

  let lastGroup = ''

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4" style={{ paddingTop: '12vh' }}>
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.4)' }} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick search"
        className="palette-enter relative w-full overflow-hidden"
        style={{ maxWidth: 560, background: 'var(--bg-card)', borderRadius: 14, border: '1px solid var(--border-color)', boxShadow: '0 24px 48px -12px rgba(15,28,46,0.35)' }}
      >
        <div className="flex items-center gap-3 px-4" style={{ borderBottom: '1px solid var(--border-color)' }}>
          <Search size={18} style={{ color: 'var(--text-muted)' }} />
          <input
            ref={inputRef}
            value={query}
            onChange={e => { setQuery(e.target.value); setActive(0) }}
            onKeyDown={onKeyDown}
            placeholder="Search customers, pages or actions"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[safeActive] ? `palette-${items[safeActive].id}` : undefined}
            className="flex-1 bg-transparent outline-none text-[15px]"
            style={{ height: 52, color: 'var(--text-primary)' }}
          />
          <kbd className="hidden sm:inline text-[11px] px-1.5 py-0.5 rounded-md" style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>Esc</kbd>
        </div>

        <ul id="palette-list" ref={listRef} role="listbox" className="overflow-y-auto py-2" style={{ maxHeight: '52vh' }}>
          {items.length === 0 && (
            <li className="px-4 py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              {customers === null ? 'Loading customers…' : `Nothing matches “${query}”.`}
            </li>
          )}
          {items.map((item, index) => {
            const header = item.group !== lastGroup ? item.group : null
            lastGroup = item.group
            const Icon = item.icon
            const selected = index === safeActive
            return (
              <li key={item.id} role="presentation">
                {header && (
                  <p className="px-4 pt-2 pb-1 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>{header}</p>
                )}
                <div
                  id={`palette-${item.id}`}
                  role="option"
                  aria-selected={selected}
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onClick={() => go(item)}
                  className="mx-2 flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer"
                  style={{ background: selected ? 'var(--teal-50)' : 'transparent' }}
                >
                  <Icon size={17} style={{ color: selected ? 'var(--teal-500)' : 'var(--text-muted)', flexShrink: 0 }} />
                  <span className="flex-1 min-w-0 truncate text-sm" style={{ color: 'var(--text-primary)', fontWeight: selected ? 500 : 400 }}>
                    {item.label}
                    {item.hint && <span className="ml-2 text-xs" style={{ color: 'var(--text-muted)' }}>{item.hint}</span>}
                  </span>
                  {selected && <CornerDownLeft size={14} style={{ color: 'var(--teal-500)' }} />}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

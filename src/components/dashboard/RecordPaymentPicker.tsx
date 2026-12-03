'use client'

import { useMemo, useState } from 'react'
import { Search, X, IndianRupee, ChevronRight } from 'lucide-react'
import type { OrderManagement } from '@/lib/types/database'
import { formatCurrency, formatDate } from '@/lib/utils/format'
import { useModalA11y } from '@/hooks/useModalA11y'

/**
 * Step 1 of "Record payment" from the dashboard: pick the bill the money is for.
 * Step 2 is the existing bill settlement popup.
 */
export function RecordPaymentPicker({ open, onClose, orders, onPick }: {
  open: boolean
  onClose: () => void
  orders: OrderManagement[]
  onPick: (order: OrderManagement) => void
}) {
  useModalA11y(open, onClose)
  const [query, setQuery] = useState('')

  const unpaid = useMemo(() => {
    const q = query.trim().toLowerCase()
    return orders
      .filter(o => (o.balance_due ?? 0) > 0)
      .filter(o => !q || o.customer_name.toLowerCase().includes(q) || (o.bill_number ?? '').toLowerCase().includes(q) || (o.customer_city ?? '').toLowerCase().includes(q))
      .sort((a, b) => a.order_date.localeCompare(b.order_date))
  }, [orders, query])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-6">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0" style={{ background: 'rgba(15,28,46,0.45)' }} />
      <div role="dialog" aria-modal="true" aria-labelledby="record-payment-title"
        className="palette-enter relative w-full flex flex-col overflow-hidden"
        style={{ maxWidth: 520, maxHeight: '85vh', background: 'var(--bg-card)', borderRadius: 16, boxShadow: '0 24px 48px -12px rgba(15,28,46,0.35)' }}>
        <header className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: '1px solid var(--border-color)' }}>
          <span className="flex items-center justify-center w-9 h-9 rounded-xl" style={{ background: 'var(--success-bg)', color: 'var(--success)' }}><IndianRupee size={18} /></span>
          <div className="flex-1">
            <h2 id="record-payment-title" className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>Record payment</h2>
            <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Choose the bill this payment is for</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex items-center justify-center w-8 h-8 rounded-lg" style={{ color: 'var(--text-muted)' }}><X size={18} /></button>
        </header>
        <div className="px-5 pt-4">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by customer, city or bill number"
              className="w-full outline-none text-sm" style={{ padding: '10px 12px 10px 36px', border: '1px solid var(--border-color)', borderRadius: 10, background: 'var(--bg-card)', color: 'var(--text-primary)' }} />
          </div>
        </div>
        <ul className="flex-1 overflow-y-auto px-3 py-3">
          {unpaid.length === 0 ? (
            <li className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              {query ? `No unpaid bill matches “${query}”.` : 'No unpaid bills. Everything is collected.'}
            </li>
          ) : unpaid.map(o => (
            <li key={o.order_id}>
              <button type="button" onClick={() => onPick(o)} className="waiting-row w-full flex items-center gap-3 rounded-lg px-2 py-2.5 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{o.customer_name}</span>
                  <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>{o.bill_number || 'No bill no.'}, {formatDate(o.order_date)}</span>
                </span>
                <span className="text-right">
                  <span className="tabular block text-sm font-semibold" style={{ color: 'var(--danger)' }}>{formatCurrency(o.balance_due)}</span>
                  <span className="tabular block text-[11px]" style={{ color: 'var(--text-muted)' }}>of {formatCurrency(o.total_amount)}</span>
                </span>
                <ChevronRight size={16} style={{ color: 'var(--text-muted)' }} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

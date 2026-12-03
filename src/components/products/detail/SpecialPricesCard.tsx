'use client'

import Link from 'next/link'
import { Tag } from 'lucide-react'
import { CustomerTypeBadge } from '@/components/customers/CustomerTypeBadge'
import type { CustomerType } from '@/lib/utils/format'
import { formatCurrency, formatDateLong, formatNumber } from '@/lib/utils/format'

export type SpecialPriceRow = {
  id: string
  special_price: number
  moq: number
  created_at: string
  customer: { id: string; business_name: string; city: string | null; customer_type: string; status: string } | null
}

/** Customers who buy this medicine at their own price. */
export function SpecialPricesCard({ rows, sellingPrice, loading }: { rows: SpecialPriceRow[]; sellingPrice: number; loading: boolean }) {
  return (
    <section className="rounded-2xl overflow-hidden min-w-0" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }} aria-labelledby="special-prices-title">
      <header className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
        <Tag size={14} aria-hidden="true" style={{ color: 'var(--teal-500)' }} />
        <h2 id="special-prices-title" className="text-[13px] font-bold uppercase" style={{ letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>Special prices</h2>
        {!loading && <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{rows.length === 1 ? '1 customer' : `${rows.length} customers`}</span>}
      </header>

      {loading ? (
        <div className="grid gap-2 p-5">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 40 }} />)}</div>
      ) : rows.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>No special prices</p>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-muted)' }}>Every customer pays the normal selling price. Set a special price from a customer&apos;s Medicine Prices tab.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" style={{ minWidth: 520 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                <th scope="col" className="micro-label px-5 py-2.5 text-left">Customer</th>
                <th scope="col" className="micro-label px-4 py-2.5 text-right">Their price</th>
                <th scope="col" className="micro-label px-4 py-2.5 text-right">Min. order</th>
                <th scope="col" className="micro-label px-5 py-2.5 text-right">Since</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const diff = sellingPrice > 0 ? Math.round(((r.special_price - sellingPrice) / sellingPrice) * 1000) / 10 : 0
                return (
                  <tr key={r.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td className="px-5 py-3">
                      {r.customer ? (
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CustomerTypeBadge type={r.customer.customer_type as CustomerType} size="sm" />
                          <div className="min-w-0">
                            <Link href={`/customers/${r.customer.id}`} className="product-link block truncate text-[14px] font-semibold">{r.customer.business_name}</Link>
                            <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                              {r.customer.city || '—'}{r.customer.status === 'Inactive' ? ' · Inactive' : ''}
                            </p>
                          </div>
                        </div>
                      ) : <span style={{ color: 'var(--text-muted)' }}>Removed customer</span>}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <p className="text-[14px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>{formatCurrency(r.special_price)}</p>
                      {diff !== 0 && (
                        <p className="text-[12px] tabular-nums" style={{ color: diff < 0 ? 'var(--warning-text)' : 'var(--success-text)' }}>
                          {Math.abs(diff)}% {diff < 0 ? 'below' : 'above'} selling
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>{formatNumber(r.moq)}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap text-[13px]" style={{ color: 'var(--text-muted)' }}>{formatDateLong(r.created_at)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

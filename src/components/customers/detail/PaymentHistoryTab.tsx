'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { CreditCard } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { Payment } from '@/lib/types/database'
import { formatCurrency, formatDateShort } from '@/lib/utils/format'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { EmptyState } from '@/components/shared/EmptyState'

type PaymentWithBill = Payment & { bill_number: string | null }

const PAGE = 15

export function PaymentHistoryTab({ customerId, onCount }: { customerId: string; onCount?: (n: number) => void }) {
  const { businessId } = useBusinessContext()
  const [payments, setPayments] = useState<PaymentWithBill[]>([])
  const [loading, setLoading] = useState(true)
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => {
    let cancelled = false
    createClient()
      .from('payments')
      .select('*, orders(bill_number)')
      .eq('customer_id', customerId)
      .eq('business_id', businessId)
      .order('payment_date', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        if (cancelled) return
        const rows = (data ?? []).map((p) => ({
          ...(p as Payment),
          bill_number: (p as { orders?: { bill_number?: string | null } | null }).orders?.bill_number ?? null,
        }))
        setPayments(rows)
        setLoading(false)
        onCount?.(rows.length)
      })
    return () => { cancelled = true }
  }, [customerId, businessId, onCount])

  if (loading) return <div className="grid gap-2 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
  if (payments.length === 0) {
    return <EmptyState icon={CreditCard} title="No payments yet" description="Payments you record against this customer's bills will show here." />
  }

  const total = payments.reduce((s, p) => s + Number(p.amount), 0)
  const shown = payments.slice(0, limit)
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse" style={{ minWidth: 600 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
              <th scope="col" className="micro-label pl-5 pr-4 py-2.5 text-left">Date</th>
              <th scope="col" className="micro-label px-4 py-2.5 text-left">Against bill</th>
              <th scope="col" className="micro-label px-4 py-2.5 text-left">Type</th>
              <th scope="col" className="micro-label px-4 py-2.5 text-left">Note</th>
              <th scope="col" className="micro-label pl-4 pr-5 py-2.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const full = p.payment_type === 'Full'
              return (
                <tr key={p.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td className="pl-5 pr-4 py-3 text-[14px] whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{formatDateShort(p.payment_date)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {p.bill_number
                      ? <Link href={`/orders?q=${encodeURIComponent(p.bill_number)}`} className="product-link font-mono text-[13.5px] font-semibold">{p.bill_number}</Link>
                      : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
                      style={{ background: full ? 'var(--success-bg)' : 'var(--warning-bg)', color: full ? 'var(--success-text)' : 'var(--warning-text)' }}>
                      {full ? 'Full payment' : 'Part payment'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[13px] max-w-[240px] truncate" style={{ color: 'var(--text-secondary)' }} title={p.notes ?? undefined}>{p.notes || '—'}</td>
                  <td className="pl-4 pr-5 py-3 text-right text-[14px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--success-text)' }}>{formatCurrency(Number(p.amount))}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} className="pl-5 pr-4 py-3 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                {payments.length === 1 ? '1 payment' : `${payments.length} payments`} received in total
              </td>
              <td className="pl-4 pr-5 py-3 text-right text-[14px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{formatCurrency(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {payments.length > limit && (
        <div className="flex justify-center px-5 pb-4">
          <button type="button" className="btn-outline" onClick={() => setLimit((l) => l + PAGE)}>
            Show {Math.min(PAGE, payments.length - limit)} more
          </button>
        </div>
      )}
    </div>
  )
}

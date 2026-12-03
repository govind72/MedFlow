'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { PackageSearch, ArrowUpRight, Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { OrderManagement, OrderStep } from '@/lib/types/database'
import { formatCurrency, formatDateShort } from '@/lib/utils/format'
import { isStepDone } from '@/lib/orderSteps'
import { useLookups } from '@/contexts/LookupsContext'
import { PaymentBadge } from '@/components/dashboard/PaymentBadge'
import { EmptyState } from '@/components/shared/EmptyState'

type Filter = 'All' | 'Pending' | 'Completed'

/** One dot per order step, filled when done, plus "2 of 4 done". */
function StepProgress({ order, steps }: { order: OrderManagement; steps: OrderStep[] }) {
  const done = steps.filter((s) => isStepDone(order, s))
  const missing = steps.filter((s) => !isStepDone(order, s)).map((s) => s.name)
  const label = missing.length === 0 ? 'All steps done' : `Waiting on: ${missing.join(', ')}`
  return (
    <div className="flex items-center gap-2" title={label}>
      <span className="flex items-center gap-1" aria-hidden="true">
        {steps.map((s) => {
          const ok = isStepDone(order, s)
          return (
            <span key={s.id} className="flex items-center justify-center rounded-full"
              style={{ width: 16, height: 16, background: ok ? s.color : 'transparent', border: `1.5px solid ${ok ? s.color : 'var(--border-md)'}`, color: '#fff' }}>
              {ok && <Check size={10} strokeWidth={3} />}
            </span>
          )
        })}
      </span>
      <span className="text-[12.5px] whitespace-nowrap" style={{ color: missing.length === 0 ? 'var(--success-text)' : 'var(--text-secondary)' }}>
        {done.length} of {steps.length} done
      </span>
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function OrderHistoryTab({ customerId, onCount }: { customerId: string; onCount?: (n: number) => void }) {
  const { activeOrderSteps } = useLookups()
  const [orders, setOrders] = useState<OrderManagement[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<Filter>('All')

  useEffect(() => {
    let cancelled = false
    async function load() {
      const supabase = createClient()
      const { data } = await supabase
        .from('v_order_management')
        .select('*')
        .eq('customer_id', customerId)
        .order('order_date', { ascending: false })
      const rows = (data ?? []) as OrderManagement[]
      // Ticks for steps a business added itself (missing before that migration: ignore quietly).
      if (rows.length > 0) {
        const { data: prog } = await supabase.from('order_step_progress').select('order_id, step_id, done').in('order_id', rows.map((o) => o.order_id))
        const map = new Map<string, Record<string, boolean>>()
        for (const p of (prog ?? []) as { order_id: string; step_id: string; done: boolean }[]) {
          map.set(p.order_id, { ...(map.get(p.order_id) ?? {}), [p.step_id]: p.done })
        }
        for (const o of rows) o.step_progress = map.get(o.order_id) ?? {}
      }
      if (cancelled) return
      setOrders(rows)
      setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [customerId])

  useEffect(() => { if (!loading) onCount?.(orders.length) }, [loading, orders.length, onCount])

  const counts = useMemo(() => ({
    All: orders.length,
    Pending: orders.filter((o) => o.order_status === 'Pending').length,
    Completed: orders.filter((o) => o.order_status === 'Completed').length,
  }), [orders])
  const shown = filter === 'All' ? orders : orders.filter((o) => o.order_status === filter)

  return (
    <div>
      <div role="group" aria-label="Show orders" className="flex flex-wrap gap-2 px-5 pt-4">
        {(['All', 'Pending', 'Completed'] as Filter[]).map((f) => {
          const on = filter === f
          return (
            <button key={f} type="button" aria-pressed={on} onClick={() => setFilter(f)}
              className="h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors"
              style={{ background: on ? 'var(--teal-500)' : 'var(--bg-subtle)', color: on ? '#fff' : 'var(--text-secondary)', border: `1px solid ${on ? 'var(--teal-500)' : 'var(--border-color)'}` }}>
              {f} <span className="tabular-nums" style={{ opacity: 0.85 }}>{counts[f]}</span>
            </button>
          )
        })}
      </div>

      {loading ? (
        <div className="grid gap-2 p-5">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title={orders.length === 0 ? 'No orders yet' : filter === 'Pending' ? 'No pending orders' : 'No completed orders yet'}
          description={orders.length === 0 ? 'Orders for this customer will show here once you create one.' : undefined}
        />
      ) : (
        <div className="overflow-x-auto mt-3">
          <table className="w-full border-collapse" style={{ minWidth: 720 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', borderTop: '1px solid var(--border-color)' }}>
                <th scope="col" className="micro-label pl-5 pr-4 py-2.5 text-left">Bill</th>
                <th scope="col" className="micro-label px-4 py-2.5 text-left">Progress</th>
                <th scope="col" className="micro-label px-4 py-2.5 text-right">Amount</th>
                <th scope="col" className="micro-label px-4 py-2.5 text-right">Balance</th>
                <th scope="col" className="micro-label px-4 py-2.5 text-left">Payment</th>
                <th scope="col" className="pl-4 pr-5 py-2.5"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.order_id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td className="pl-5 pr-4 py-3 whitespace-nowrap">
                    <p className="text-[14px] font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>{o.bill_number || 'No bill no.'}</p>
                    <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      {formatDateShort(o.order_date)}{o.logistics_company_name ? `, via ${o.logistics_company_name}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {o.order_status === 'Completed'
                      ? <span className="text-[12.5px] font-medium" style={{ color: 'var(--success-text)' }}>Completed {o.completed_at ? formatDateShort(o.completed_at) : ''}</span>
                      : <StepProgress order={o} steps={activeOrderSteps} />}
                  </td>
                  <td className="px-4 py-3 text-right text-[14px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{formatCurrency(o.total_amount)}</td>
                  <td className="px-4 py-3 text-right text-[14px] tabular-nums whitespace-nowrap" style={{ color: o.balance_due > 0 ? 'var(--danger-text)' : 'var(--text-muted)' }}>
                    {o.balance_due > 0 ? formatCurrency(o.balance_due) : '—'}
                  </td>
                  <td className="px-4 py-3"><PaymentBadge status={o.payment_status} /></td>
                  <td className="pl-4 pr-5 py-3 text-right">
                    <Link href={`/orders?q=${encodeURIComponent(o.bill_number || o.customer_name)}`} className="row-icon-btn" aria-label={`Open bill ${o.bill_number || ''} in Orders`} title="Open in Orders">
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

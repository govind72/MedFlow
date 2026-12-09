'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { PackageSearch, ArrowUpRight, CheckCircle2, Printer, FileSpreadsheet } from 'lucide-react'
import { toast } from 'sonner'
import { downloadCsv } from '@/lib/export/csv'
import { todayIso } from '@/lib/accounts'
import { attachStepProgress, orderExportHeader, orderExportRow } from '@/lib/orderExport'
import { createClient } from '@/lib/supabase/client'
import type { OrderManagement } from '@/lib/types/database'
import { formatCurrency, formatDateShort } from '@/lib/utils/format'
import { StepTrack } from '@/components/orders/StepTrack'
import { useUrlState } from '@/hooks/useUrlState'
import { useLookups } from '@/contexts/LookupsContext'
import { PaymentBadge } from '@/components/dashboard/PaymentBadge'
import { EmptyState } from '@/components/shared/EmptyState'

type Filter = 'All' | 'Pending' | 'Completed'

export function OrderHistoryTab({ customerId, onCount }: { customerId: string; onCount?: (n: number) => void }) {
  const { activeOrderSteps } = useLookups()
  const [orders, setOrders] = useState<OrderManagement[]>([])
  const [loading, setLoading] = useState(true)
  // Kept in the address bar with the rest of the customer page.
  const [filter, setFilter] = useUrlState<Filter>('orders', 'All', ['All', 'Pending', 'Completed'])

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
      // Ticks for steps a business added itself.
      await attachStepProgress(rows)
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

  /** The orders on screen (with the filter applied) as a spreadsheet. */
  function exportCsv() {
    const name = shown[0]?.customer_name ?? 'Customer'
    downloadCsv(`Orders ${name}${filter === 'All' ? '' : ` ${filter}`} ${todayIso()}.csv`, orderExportHeader(activeOrderSteps), shown.map(o => orderExportRow(o, activeOrderSteps)))
    toast.success(`Downloaded ${shown.length} ${shown.length === 1 ? 'order' : 'orders'}.`)
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
      <div role="group" aria-label="Show orders" className="flex flex-wrap gap-2">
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
        {!loading && shown.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-2" role="group" aria-label="Download these orders">
            <Link href={`/print/orders/${customerId}${filter === 'All' ? '' : `?status=${filter}`}`} target="_blank" className="btn-outline" style={{ height: 36 }}>
              <Printer size={15} aria-hidden="true" />Print / PDF
              <span className="sr-only">(opens in a new tab)</span>
            </Link>
            <button type="button" className="btn-outline" style={{ height: 36 }} onClick={exportCsv}>
              <FileSpreadsheet size={15} aria-hidden="true" />Excel
            </button>
          </div>
        )}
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
          <table className="w-full border-collapse" style={{ minWidth: 860 }}>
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
                  <td className="px-4 py-3" style={{ minWidth: 300 }}>
                    <StepTrack order={o} steps={activeOrderSteps} />
                    {o.order_status === 'Completed' && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium" style={{ color: 'var(--success-text)' }}>
                        <CheckCircle2 size={13} aria-hidden="true" />Completed{o.completed_at ? ` ${formatDateShort(o.completed_at)}` : ''}
                      </p>
                    )}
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

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useUrlState } from '@/hooks/useUrlState'
import Link from 'next/link'
import { BarChart2, Download, IndianRupee, Wallet, Percent, ShoppingCart, AlertCircle, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { CustomerFinancialSummary } from '@/lib/types/database'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { PageHeader } from '@/components/layout/PageHeader'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { DashCard } from '@/components/dashboard/DashCard'
import { RevenueChart } from '@/components/reports/RevenueChart'
import { OrderVolumeChart } from '@/components/reports/OrderVolumeChart'
import { PaymentStatusChart } from '@/components/reports/PaymentStatusChart'
import { TopCustomersTable } from '@/components/reports/TopCustomersTable'
import { formatCurrency, formatNumber } from '@/lib/utils/format'
import {
  PRESETS, presetRange, comparison, buildBuckets, topBuyers, pctChange, downloadCsv, formatDay, toIso,
  type RangePreset, type DateRange, type ReportOrder, type ReportPayment,
} from '@/lib/reports'

interface Loaded {
  orders: ReportOrder[]
  payments: ReportPayment[]
  prevBilled: number
  prevCollected: number
  prevOrders: number
  dues: CustomerFinancialSummary[]
}

const sum = (rows: { [k: string]: unknown }[] | null, key: string) =>
  (rows ?? []).reduce((acc, r) => acc + (Number(r[key]) || 0), 0)

export default function ReportsPage() {
  const { businessId, businessSlug } = useBusinessContext()
  // Kept in the address bar, so the range is still set after leaving the page and coming back.
  const [preset, setPreset] = useUrlState<RangePreset>('range', 'this_fy', ['this_month', 'last_month', 'last_30', 'this_quarter', 'this_fy', 'last_fy', 'custom'])
  const [defaultCustom] = useState<DateRange>(() => presetRange('last_30'))
  const [customFrom, setCustomFrom] = useUrlState('from', defaultCustom.from)
  const [customTo, setCustomTo] = useUrlState('to', defaultCustom.to)
  const custom = useMemo<DateRange>(() => ({ from: customFrom, to: customTo }), [customFrom, customTo])
  const range = useMemo(() => (preset === 'custom' ? custom : presetRange(preset)), [preset, custom])
  const rangeValid = range.from <= range.to

  const [data, setData] = useState<Loaded | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const load = useCallback(async () => {
    if (!rangeValid) return
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    const supabase = createClient()
    const prev = comparison(preset, range).range
    // Every query runs at the same time, and only the needed columns come back.
    const [ordersRes, paymentsRes, prevOrdersRes, prevPaymentsRes, duesRes] = await Promise.all([
      supabase.from('v_order_management')
        .select('order_date, total_amount, amount_received, payment_status, order_status, customer_id, customer_name, customer_city')
        .eq('business_id', businessId).gte('order_date', range.from).lte('order_date', range.to),
      // Collections = money actually received (receipts), not credit notes.
      supabase.from('receipts').select('payment_date:receipt_date, amount')
        .eq('business_id', businessId).eq('status', 'Active').gte('receipt_date', range.from).lte('receipt_date', range.to),
      supabase.from('orders').select('total_amount')
        .eq('business_id', businessId).gte('order_date', prev.from).lte('order_date', prev.to),
      supabase.from('receipts').select('amount')
        .eq('business_id', businessId).eq('status', 'Active').gte('receipt_date', prev.from).lte('receipt_date', prev.to),
      supabase.from('v_customer_financial_summary').select('customer_id, business_id, business_name, pending_amount, total_received, total_ordered, pending_orders, completed_orders')
        .eq('business_id', businessId).gt('pending_amount', 0).order('pending_amount', { ascending: false }).limit(8),
    ])
    if (id !== requestId.current) return // a newer range was picked meanwhile
    const firstError = [ordersRes, paymentsRes, prevOrdersRes, prevPaymentsRes, duesRes].find(r => r.error)?.error
    if (firstError) {
      setError(firstError.message)
      setLoading(false)
      return
    }
    setData({
      orders: (ordersRes.data ?? []) as ReportOrder[],
      payments: (paymentsRes.data ?? []) as ReportPayment[],
      prevBilled: sum(prevOrdersRes.data, 'total_amount'),
      prevCollected: sum(prevPaymentsRes.data, 'amount'),
      prevOrders: prevOrdersRes.data?.length ?? 0,
      dues: (duesRes.data ?? []) as CustomerFinancialSummary[],
    })
    setLoading(false)
  }, [businessId, range, rangeValid, preset])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  // ── Derived figures ───────────────────────────────────────────────────────
  const buckets = useMemo(() => (data && rangeValid ? buildBuckets(range, data.orders, data.payments) : []), [data, range, rangeValid])
  const totals = useMemo(() => buckets.reduce(
    (a, b) => ({ orders: a.orders + b.orders, billed: a.billed + b.billed, collected: a.collected + b.collected, outstanding: a.outstanding + b.outstanding }),
    { orders: 0, billed: 0, collected: 0, outstanding: 0 },
  ), [buckets])
  const status = useMemo(() => {
    const s = { paid: 0, partial: 0, unpaid: 0 }
    for (const o of data?.orders ?? []) {
      if (o.payment_status === 'Paid') s.paid++
      else if (o.payment_status === 'Partially Paid') s.partial++
      else s.unpaid++
    }
    return s
  }, [data])
  const buyers = useMemo(() => topBuyers(data?.orders ?? []), [data])

  const vsLabel = comparison(preset, range).label
  const collectionRate = totals.billed > 0 ? Math.round((totals.collected / totals.billed) * 1000) / 10 : 0
  const prevRate = data && data.prevBilled > 0 ? (data.prevCollected / data.prevBilled) * 100 : 0
  const avgBill = totals.orders > 0 ? totals.billed / totals.orders : 0
  const show = loading && !data

  function exportCsv() {
    downloadCsv(
      `medflow-report-${businessSlug}-${range.from}-to-${range.to}.csv`,
      ['Period', 'Orders', 'Billed (₹)', 'Collected (₹)', 'Still to collect on these bills (₹)'],
      [
        ...buckets.map(b => [b.label, b.orders, Math.round(b.billed), Math.round(b.collected), Math.round(b.outstanding)]),
        ['Total', totals.orders, Math.round(totals.billed), Math.round(totals.collected), Math.round(totals.outstanding)],
      ],
    )
  }

  return (
    <div className="space-y-6">
      <style>{`@keyframes rep-shimmer { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.9; } }`}</style>

      <PageHeader
        icon={BarChart2}
        title="Reports"
        subtitle={rangeValid ? `${formatDay(range.from)} to ${formatDay(range.to)}` : 'Pick a start date before the end date'}
        actions={
          <button type="button" onClick={exportCsv} disabled={!data || buckets.length === 0} className="btn-outline disabled:opacity-50">
            <Download size={16} aria-hidden="true" /> Download CSV
          </button>
        }
      />

      {/* ── Period picker ───────────────────────────────────────────── */}
      <div className="rounded-2xl p-3 shadow-sm flex flex-wrap items-center gap-2" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
        <div role="radiogroup" aria-label="Report period" className="flex flex-wrap gap-1.5">
          {PRESETS.map(p => {
            const active = preset === p.id
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setPreset(p.id)}
                className="rounded-xl px-3.5 h-9 text-[13px] font-semibold"
                style={{
                  background: active ? 'var(--teal-500)' : 'transparent',
                  color: active ? '#fff' : 'var(--text-secondary)',
                  transition: 'background-color 200ms, color 200ms',
                }}
              >
                {p.label}
              </button>
            )
          })}
        </div>
        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <label className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              From
              <input type="date" className="form-input" style={{ width: 160 }} value={custom.from} max={toIso(new Date())}
                onChange={e => e.target.value && setCustomFrom(e.target.value)} />
            </label>
            <label className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              To
              <input type="date" className="form-input" style={{ width: 160 }} value={custom.to} max={toIso(new Date())}
                onChange={e => e.target.value && setCustomTo(e.target.value)} />
            </label>
          </div>
        )}
        {loading && data && (
          <span className="ml-auto text-[12px] flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }} aria-live="polite">
            <RefreshCw size={13} className="animate-spin" aria-hidden="true" /> Updating…
          </span>
        )}
      </div>

      {!rangeValid && (
        <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
          The start date is after the end date. Change one of them to see the report.
        </p>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl p-4" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)' }}>
          <AlertCircle size={18} className="shrink-0 mt-0.5" style={{ color: 'var(--danger)' }} aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium" style={{ color: 'var(--danger-text)' }}>Couldn&apos;t load the report</p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--danger-text)' }}>{error}</p>
          </div>
          <button type="button" onClick={load} className="btn-outline" style={{ height: 32 }}>
            <RefreshCw size={13} aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      {/* ── KPIs ────────────────────────────────────────────────────── */}
      <div className="grid gap-2.5 grid-cols-2 xl:grid-cols-4" style={{ opacity: loading && data ? 0.6 : 1, transition: 'opacity 200ms' }}>
        <KpiCard title="Billed" value={formatCurrency(totals.billed)} subtitle="Total of bills raised" icon={<IndianRupee size={18} />}
          loading={show} trend={data ? pctChange(totals.billed, data.prevBilled) : null} trendLabel={vsLabel} />
        <KpiCard title="Collected" value={formatCurrency(totals.collected)} subtitle="Payments received" icon={<Wallet size={18} />}
          accent="var(--success)" accentBg="var(--success-bg)" loading={show}
          trend={data ? pctChange(totals.collected, data.prevCollected) : null} trendLabel={vsLabel} />
        <KpiCard title="Collection rate" value={`${collectionRate}%`} subtitle={`${formatCurrency(totals.outstanding)} still due on these bills`} icon={<Percent size={18} />}
          accent="var(--warning)" accentBg="var(--warning-bg)" loading={show}
          trend={data && prevRate ? Math.round((collectionRate - prevRate) * 10) / 10 : null} trendUnit=" pts" trendLabel={vsLabel} />
        <KpiCard title="Orders" value={formatNumber(totals.orders)} subtitle={`Average bill ${formatCurrency(avgBill)}`} icon={<ShoppingCart size={18} />}
          accent="var(--info)" accentBg="var(--info-bg)" loading={show}
          trend={data ? pctChange(totals.orders, data.prevOrders) : null} trendLabel={vsLabel} />
      </div>

      {/* ── Money over time + bill status ───────────────────────────── */}
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2 min-w-0">
          <RevenueChart loading={show} data={buckets.map(b => ({ label: b.label, revenue: b.billed, received: b.collected, pending: b.outstanding }))} />
        </div>
        <PaymentStatusChart loading={show} paid={status.paid} partiallyPaid={status.partial} unpaid={status.unpaid} />
      </div>

      {/* ── Orders over time + biggest buyers ───────────────────────── */}
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2 min-w-0">
          <OrderVolumeChart loading={show} data={buckets.map(b => ({ label: b.label, pending: b.pendingOrders, completed: b.completedOrders }))} />
        </div>
        <DashCard title="Biggest buyers" description="Customers billed the most in this period">
          {show ? (
            <div className="space-y-3 animate-pulse">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-9 rounded-lg" style={{ background: 'var(--bg-subtle)' }} />)}</div>
          ) : buyers.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>No orders in this period.</p>
          ) : (
            <ol className="space-y-1">
              {buyers.map((b, i) => {
                const share = totals.billed > 0 ? (b.billed / totals.billed) * 100 : 0
                return (
                  <li key={b.customer_id}>
                    <Link href={`/customers/${b.customer_id}`} className="waiting-row block rounded-xl px-2 py-2">
                      <div className="flex items-baseline gap-2">
                        <span className="w-5 text-[12px] font-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>{i + 1}</span>
                        <span className="flex-1 min-w-0 truncate text-sm font-semibold" style={{ color: 'var(--teal-500)' }}>{b.name}</span>
                        <span className="text-sm font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>{formatCurrency(b.billed)}</span>
                      </div>
                      <div className="mt-1 ml-7 flex items-center gap-2">
                        <span className="h-1.5 flex-1 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
                          <span className="block h-full rounded-full" style={{ width: `${share}%`, background: 'var(--viz-blue)' }} />
                        </span>
                        <span className="text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {Math.round(share)}% · {b.orders} {b.orders === 1 ? 'order' : 'orders'}
                        </span>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ol>
          )}
        </DashCard>
      </div>

      {/* ── Who owes the most (all time) ────────────────────────────── */}
      <TopCustomersTable
        loading={show}
        customers={(data?.dues ?? []).map(c => ({
          customer_id: c.customer_id,
          customer_name: c.business_name,
          city: null,
          total_ordered: c.total_ordered,
          amount_received: c.total_received,
          pending_amount: c.pending_amount,
          order_count: c.pending_orders + c.completed_orders,
        }))}
      />
    </div>
  )
}

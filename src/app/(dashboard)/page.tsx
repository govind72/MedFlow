'use client'

import { PageHeader } from '@/components/layout/PageHeader'
import { useEffect, useCallback, useRef, useState } from 'react'
import { LayoutDashboard, IndianRupee, Package, CheckCircle, TrendingUp, AlertCircle, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import type { DashboardSummary, OrderManagement } from '@/lib/types/database'
import { formatCurrency } from '@/lib/utils/format'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useOrders } from '@/hooks/useOrders'
import { useCustomers } from '@/hooks/useCustomers'
import { useProducts } from '@/hooks/useProducts'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { RecentPaymentsSection } from '@/components/dashboard/RecentPaymentsSection'
import { QuickActions, type QuickAction } from '@/components/dashboard/QuickActions'
import { StuckPipeline } from '@/components/dashboard/StuckPipeline'
import { AgeingCard, CollectionTargetCard, TopDuesCard } from '@/components/dashboard/MoneyCards'
import { RecordPaymentPicker } from '@/components/dashboard/RecordPaymentPicker'
import { CreateOrderModal, type CreateOrderFormData } from '@/components/orders/CreateOrderModal'
import { BillSettlementModal } from '@/components/orders/BillSettlementModal'
import { AddEditCustomerModal, type CustomerFormData } from '@/components/customers/AddEditCustomerModal'
import { AddEditProductModal, productPayload, type ProductFormData } from '@/components/products/AddEditProductModal'

function greeting(date: Date) {
  const h = date.getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

const EMPTY_SUMMARY: DashboardSummary = {
  business_id: '',
  total_outstanding: 0,
  pending_orders_count: 0,
  completed_orders_count: 0,
  collected_revenue: 0,
  total_revenue: 0,
}

export default function DashboardPage() {
  const { businessId, userId, fullName } = useBusinessContext()
  const [now] = useState(() => new Date())
  const firstName = fullName.split(' ')[0]

  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [collectedThisMonth, setCollectedThisMonth] = useState(0)
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Popups
  const [popup, setPopup] = useState<QuickAction | null>(null)
  const [settleOrder, setSettleOrder] = useState<OrderManagement | null>(null)
  const [saving, setSaving] = useState(false)

  // Orders (pending list, create, payments) come from the same hook as the Orders page.
  const { pendingOrders, loading: ordersLoading, fetchOrders, createOrder, recordPayment } = useOrders('Pending', '')
  const { addCustomer } = useCustomers('ALL', '', '', '', { autoLoad: false })
  const { addProduct } = useProducts('ALL', '', { autoLoad: false })

  const summaryLoaded = useRef(false)
  const fetchSummary = useCallback(async () => {
    // Skeleton only on the first load; live refreshes update the numbers in place.
    if (!summaryLoaded.current) setSummaryLoading(true)
    setError(null)
    const supabase = createClient()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const monthStartIso = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}-01`
    const [summaryRes, paymentsRes] = await Promise.all([
      supabase.from('v_dashboard_summary').select('*').eq('business_id', businessId).maybeSingle(),
      supabase.from('payments').select('amount').eq('business_id', businessId).gte('payment_date', monthStartIso),
    ])
    if (summaryRes.error) {
      setError(summaryRes.error.message)
      toast.error('Failed to load dashboard data')
    } else {
      setSummary((summaryRes.data as DashboardSummary | null) ?? EMPTY_SUMMARY)
      summaryLoaded.current = true
    }
    setCollectedThisMonth(((paymentsRes.data ?? []) as { amount: number }[]).reduce((s, p) => s + Number(p.amount), 0))
    setSummaryLoading(false)
  }, [businessId, now])

  useEffect(() => {
    Promise.resolve().then(fetchSummary)
    // One save can fire several events; refresh once after they settle.
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => { clearTimeout(timer); timer = setTimeout(fetchSummary, 400) }
    const supabase = createClient()
    const channel = supabase
      .channel('dashboard-summary')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `business_id=eq.${businessId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: `business_id=eq.${businessId}` }, refresh)
      .subscribe()
    return () => { clearTimeout(timer); supabase.removeChannel(channel) }
  }, [fetchSummary, businessId])

  // ── Popup handlers ───────────────────────────────────────────────────────
  async function handleCreateOrder(data: CreateOrderFormData) {
    setSaving(true)
    const { success, error: err } = await createOrder({
      ...data,
      bill_number: data.bill_number || null,
      logistics_company_id: data.logistics_company_id || null,
      courier_details: data.courier_details || null,
      business_id: businessId,
      created_by: userId,
    })
    if (success) { toast.success('Order created'); setPopup(null); fetchSummary() }
    else toast.error(err ?? 'Failed to create order')
    setSaving(false)
  }

  async function handleAddCustomer(data: CustomerFormData) {
    setSaving(true)
    const payload = {
      ...data,
      other_mobile: data.other_mobile || null,
      email: data.email || null,
      gst_number: data.gst_number || null,
      drug_license_no: data.drug_license_no || null,
    }
    const { success, error: err } = await addCustomer(payload as Parameters<typeof addCustomer>[0])
    if (success) { toast.success('Customer added'); setPopup(null) }
    else toast.error(err ?? 'Failed to add customer')
    setSaving(false)
  }

  async function handleAddProduct(data: ProductFormData) {
    setSaving(true)
    const { success, error: err } = await addProduct(productPayload(data, null))
    if (success) { toast.success('Product added'); setPopup(null) }
    else toast.error(err ?? 'Failed to add product')
    setSaving(false)
  }

  async function handleRecordPayment(type: 'Full' | 'Partial', amount: number) {
    if (!settleOrder) return
    setSaving(true)
    const paymentAmount = type === 'Full' ? settleOrder.total_amount - settleOrder.amount_received : amount
    const { success, error: err } = await recordPayment({
      order_id: settleOrder.order_id,
      business_id: businessId,
      customer_id: settleOrder.customer_id,
      payment_type: type,
      amount: paymentAmount,
      recorded_by: userId,
    })
    if (success) toast.success(type === 'Full' ? 'Full payment recorded' : 'Partial payment recorded')
    else toast.error(err ?? 'Failed to record payment')
    setSaving(false)
  }

  // ── KPIs ─────────────────────────────────────────────────────────────────
  const loading = summaryLoading
  const kpis = [
    { title: 'Total outstanding', value: summary ? formatCurrency(summary.total_outstanding) : '—', subtitle: 'Unpaid across all customers', icon: <IndianRupee size={18} />, accent: 'var(--danger)', accentBg: 'var(--danger-bg)' },
    { title: 'Pending orders', value: summary ? summary.pending_orders_count : '—', subtitle: 'Still waiting on a step', icon: <Package size={18} />, accent: 'var(--warning)', accentBg: 'var(--warning-bg)' },
    { title: 'Completed orders', value: summary ? summary.completed_orders_count : '—', subtitle: 'Delivered, signed and paid', icon: <CheckCircle size={18} />, accent: 'var(--success)', accentBg: 'var(--success-bg)' },
    { title: 'Collected in total', value: summary ? formatCurrency(summary.collected_revenue) : '—', subtitle: `${formatCurrency(collectedThisMonth)} this month`, icon: <TrendingUp size={18} />, accent: 'var(--teal-500)', accentBg: 'var(--teal-50)' },
  ]

  return (
    <div>
      {/* ── Greeting ─────────────────────────────────────────────── */}
      <PageHeader
        icon={LayoutDashboard}
        title={<>{greeting(now)}, {firstName}</>}
        subtitle={<>
          {new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(now)}.
          {' '}
          {ordersLoading ? 'Checking your orders…' : pendingOrders.length === 0
            ? 'No orders are waiting on anything.'
            : `${pendingOrders.length} ${pendingOrders.length === 1 ? 'order is' : 'orders are'} waiting on a step.`}
        </>}
      />

      {/* ── Quick actions (open as popups) ───────────────────────── */}
      <div className="mt-5">
        <QuickActions onAction={setPopup} />
      </div>

      {/* ── Error ────────────────────────────────────────────────── */}
      {error && (
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl p-4" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)' }}>
          <AlertCircle size={18} className="shrink-0 mt-0.5" style={{ color: 'var(--danger)' }} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium" style={{ color: 'var(--danger-text)' }}>Couldn&apos;t load the dashboard figures</p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--danger-text)', opacity: 0.8 }}>{error}</p>
          </div>
          <button type="button" onClick={fetchSummary} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium" style={{ background: 'var(--danger)', color: '#ffffff' }}>
            <RefreshCw size={12} /> Try again
          </button>
        </div>
      )}

      {/* ── KPIs ─────────────────────────────────────────────────── */}
      <div className="mt-5 grid gap-2.5 grid-cols-2 xl:grid-cols-4">
        {kpis.map(card => (
          <KpiCard
            key={card.title}
            title={card.title}
            value={card.value}
            subtitle={card.subtitle}
            icon={card.icon}
            accent={card.accent}
            accentBg={card.accentBg}
            loading={loading}
          />
        ))}
      </div>

      {/* ── Work + money ─────────────────────────────────────────── */}
      <div className="mt-5 grid gap-5 grid-cols-1 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <StuckPipeline orders={pendingOrders} loading={ordersLoading} />
        </div>
        <div className="grid gap-5 content-start">
          <CollectionTargetCard collected={collectedThisMonth} loading={summaryLoading} />
          <AgeingCard orders={pendingOrders} loading={ordersLoading} />
        </div>
      </div>

      <div className="mt-5 grid gap-5 grid-cols-1 xl:grid-cols-3">
        <TopDuesCard orders={pendingOrders} loading={ordersLoading} />
        <div className="xl:col-span-2">
          <RecentPaymentsSection embedded />
        </div>
      </div>

      {/* ── Popups ───────────────────────────────────────────────── */}
      <CreateOrderModal open={popup === 'order'} onClose={() => setPopup(null)} onSave={handleCreateOrder} loading={saving} />
      <AddEditCustomerModal open={popup === 'customer'} onClose={() => setPopup(null)} onSave={handleAddCustomer} customer={null} loading={saving} />
      <AddEditProductModal open={popup === 'product'} onClose={() => setPopup(null)} onSave={handleAddProduct} product={null} loading={saving} />
      <RecordPaymentPicker
        open={popup === 'payment'}
        onClose={() => setPopup(null)}
        orders={pendingOrders}
        onPick={order => { setPopup(null); setSettleOrder(order) }}
      />
      <BillSettlementModal
        open={!!settleOrder}
        onClose={() => setSettleOrder(null)}
        order={settleOrder ? (pendingOrders.find(o => o.order_id === settleOrder.order_id) ?? settleOrder) : null}
        onPaymentDone={() => { setSettleOrder(null); fetchOrders(); fetchSummary() }}
        loading={saving}
        onConfirm={handleRecordPayment}
      />
    </div>
  )
}

'use client'

import { PageHeader } from '@/components/layout/PageHeader'
import { useEffect, useState } from 'react'
import { Plus, ShoppingCart, CheckCircle2, ListOrdered } from 'lucide-react'
import { SearchBar } from '@/components/shared/SearchBar'
import { toast } from 'sonner'
import { useOpenFromQuery } from '@/hooks/useOpenFromQuery'
import { useOrders, type OrdersTab, type PendingFilter } from '@/hooks/useOrders'
import { useUrlState } from '@/hooks/useUrlState'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { OrderManagement } from '@/lib/types/database'
import { OrderStatCards } from '@/components/orders/OrderStatCards'
import { OrdersTable } from '@/components/orders/OrdersTable'
import { OrderFormModal, type OrderFormData } from '@/components/orders/OrderFormModal'
import { OrderWhatsAppDialog } from '@/components/orders/OrderWhatsAppDialog'
import { RecordReceiptModal } from '@/components/accounts/RecordReceiptModal'
import { DeleteOrderDialog } from '@/components/orders/DeleteOrderDialog'

export default function OrdersPage() {
  const { businessId, userId } = useBusinessContext()

  // Tabs & search
  // Kept in the address bar, so they are still set after opening a customer and coming back.
  // Dashboard links use them too, e.g. /orders?pending=delivery or /orders?tab=All&q=INV-204
  const [activeTab, setActiveTab] = useUrlState<OrdersTab>('tab', 'Pending', ['All', 'Pending', 'Completed'])
  const [pendingFilter, setPendingFilter] = useUrlState<PendingFilter>('pending', 'all')
  const [searchQuery, setSearchQuery] = useUrlState('q', '')

  // Modal state
  const [createModalOpen, setCreateModalOpen] = useState(false)
  // ?customer=<id> (from a customer's profile) picks that customer in the New Order form.
  const [initialCustomerId, setInitialCustomerId] = useState<string | null>(null)
  useOpenFromQuery(() => {
    const url = new URL(window.location.href)
    const cust = url.searchParams.get('customer')
    if (cust) {
      setInitialCustomerId(cust)
      url.searchParams.delete('customer')
      window.history.replaceState(null, '', url.pathname + url.search)
    }
    setCreateModalOpen(true)
  })
  // Old links: ?q=… alone (from a customer's order history) searches every order, not only pending ones.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    if (sp.get('q') && !sp.get('tab')) Promise.resolve().then(() => setActiveTab('All'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [settlementModalOpen, setSettlementModalOpen] = useState(false)
  const [selectedOrder, setSelectedOrder] = useState<OrderManagement | null>(null)
  const [saving, setSaving] = useState(false)
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null)
  // The order whose details are being sent on WhatsApp; justCreated after New Order.
  const [whatsApp, setWhatsApp] = useState<{ orderId: string; justCreated: boolean } | null>(null)

  const {
    filteredOrders,
    pendingOrders,
    completedOrders,
    orders,
    pendingBreakdown,
    loading,
    fetchOrders,
    createOrder,
    updateOrder,
    updateOrderFlag,
    completeOrder,
    deleteOrder,
    toggleStep,
    activeSteps,
  } = useOrders(activeTab, searchQuery, pendingFilter)

  // ── Handlers ───────────────────────────────────────────────────────────────
  async function handleCreateOrder(data: OrderFormData) {
    setSaving(true)
    const { success, error, orderId } = await createOrder({
      ...data,
      bill_number: data.bill_number || null,
      logistics_company_id: data.logistics_company_id || null,
      courier_details: data.courier_details || null,
      business_id: businessId,
      created_by: userId,
    })
    if (success) {
      toast.success('Order created.')
      setCreateModalOpen(false); setInitialCustomerId(null)
      // Offer to send the bill and tracking details to the customer straight away.
      if (orderId) setWhatsApp({ orderId, justCreated: true })
    } else {
      toast.error(error ?? 'Failed to create order')
    }
    setSaving(false)
  }

  async function handleUpdateOrder(data: OrderFormData) {
    if (!selectedOrder) return
    setSaving(true)
    // A completed order only takes its MR and commission.
    const { success, error } = selectedOrder.order_status === 'Completed'
      ? await updateOrder(selectedOrder.order_id, { staff_id: data.staff_id, commission_type: data.commission_type, commission_value: data.commission_value })
      : await updateOrder(selectedOrder.order_id, {
      ...data,
      bill_number: data.bill_number || null,
      logistics_company_id: data.logistics_company_id || null,
      // Only touch the service column when there is one to set or clear.
      logistics_service_id: data.logistics_service_id || (selectedOrder.logistics_service_id ? null : undefined),
      courier_details: data.courier_details || null,
    })
    if (success) {
      toast.success('Order updated.')
      setEditModalOpen(false)
      setSelectedOrder(null)
    } else {
      toast.error(error ?? 'Failed to update order')
    }
    setSaving(false)
  }

  async function handleToggleFlag(orderId: string, flag: string, value: boolean) {
    setUpdatingOrderId(orderId)
    const { error } = await updateOrderFlag(
      orderId,
      flag as 'order_form_received' | 'signed_bill_received' | 'delivered',
      value
    )
    if (error) {
      toast.error(`Failed to update ${flag.replace(/_/g, ' ')}`)
    }
    setUpdatingOrderId(null)
  }

  async function handleToggleStep(orderId: string, stepId: string, value: boolean) {
    setUpdatingOrderId(orderId)
    const { error } = await toggleStep(orderId, stepId, value)
    if (error) toast.error(error)
    setUpdatingOrderId(null)
  }


  async function handleCompleteOrder(order: OrderManagement) {
    if (!order.is_completable) return
    setUpdatingOrderId(order.order_id)
    const { success, error } = await completeOrder(order.order_id)
    if (success) {
      toast.success('Order completed.')
      fetchOrders()
    } else {
      toast.error(error ?? 'Failed to complete order')
    }
    setUpdatingOrderId(null)
  }

  async function handleDeleteOrder() {
    if (!selectedOrder) return
    setSaving(true)
    const { success, error } = await deleteOrder(selectedOrder.order_id)
    if (success) {
      toast.success('Order deleted.')
      setDeleteDialogOpen(false)
      setSelectedOrder(null)
    } else {
      toast.error(error ?? 'Failed to delete order')
    }
    setSaving(false)
  }

  const pendingCount = pendingOrders.length
  const completedCount = completedOrders.length
  const allCount = orders.length

  function selectTab(tab: OrdersTab) {
    setActiveTab(tab)
    if (tab !== 'Pending') setPendingFilter('all')
  }

  const TABS: { id: OrdersTab; label: string; count: number; color: string; icon: React.ReactNode }[] = [
    { id: 'All', label: 'All Orders', count: allCount, color: 'var(--teal-500)', icon: <ListOrdered size={16} /> },
    { id: 'Pending', label: 'Pending Orders', count: pendingCount, color: 'var(--warning)', icon: <ShoppingCart size={16} /> },
    { id: 'Completed', label: 'Completed Orders', count: completedCount, color: 'var(--success)', icon: <CheckCircle2 size={16} /> },
  ]
  const noun = filteredOrders.length === 1 ? 'order' : 'orders'

  return (
    <div>
      {/* Page header */}
      <PageHeader
        icon={ShoppingCart}
        title="Orders"
        subtitle="Track each order from order form to payment"
        actions={
          <button id="new-order-btn" type="button" onClick={() => setCreateModalOpen(true)} className="btn-primary shadow-md">
            <Plus size={18} aria-hidden="true" />
            New Order
          </button>
        }
      />

      {/* Tabs */}
      <div role="tablist" aria-label="Order status" style={{ display: 'flex', gap: '12px', marginTop: '24px', flexWrap: 'wrap' }}>
        {TABS.map(tab => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id.toLowerCase()}`}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(tab.id)}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', borderRadius: '12px', border: `1.5px solid ${active ? tab.color : 'var(--border-color)'}`, background: active ? `color-mix(in srgb, ${tab.color} 10%, var(--bg-card))` : 'var(--bg-card)', boxShadow: active ? `0 0 0 3px color-mix(in srgb, ${tab.color} 15%, transparent)` : 'none', color: active ? 'var(--text-primary)' : 'var(--text-secondary)', fontSize: '14px', fontWeight: active ? 700 : 500, cursor: 'pointer', transition: 'all 150ms' }}>
              {tab.icon}
              {tab.label} ({tab.count})
            </button>
          )
        })}
      </div>

      {/* Pending-on filters — only in the Pending tab */}
      {activeTab === 'Pending' && (
        <div style={{ marginTop: '20px' }}>
          <OrderStatCards
            steps={activeSteps}
            breakdown={pendingBreakdown}
            loading={loading}
            activeFilter={pendingFilter}
            onSelect={setPendingFilter}
          />
        </div>
      )}

      {/* Search + count */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginTop: '16px', flexWrap: 'wrap' }}>
        <SearchBar id="order-search" className="flex-1 min-w-[260px] max-w-[480px]" value={searchQuery} onChange={setSearchQuery}
          label="Search orders" placeholder="Search bill number or customer" />
        {!loading && (
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', flexShrink: 0 }}>
            {filteredOrders.length} {noun}
          </p>
        )}
      </div>

      {/* Table */}
      <div style={{ marginTop: '16px' }}>
        <OrdersTable
          orders={filteredOrders}
          loading={loading}
          activeTab={activeTab}
          pendingFilter={pendingFilter}
          onEdit={order => { setSelectedOrder(order); setEditModalOpen(true) }}
          onDelete={order => { setSelectedOrder(order); setDeleteDialogOpen(true) }}
          onSettlePayment={order => { setSelectedOrder(order); setSettlementModalOpen(true) }}
          onWhatsApp={order => setWhatsApp({ orderId: order.order_id, justCreated: false })}
          onToggleFlag={handleToggleFlag}
          onToggleStep={handleToggleStep}
          steps={activeSteps}
          onCompleteOrder={handleCompleteOrder}
          updatingOrderId={updatingOrderId}
        />
      </div>

      {/* Modals */}
      <OrderFormModal
        mode="create"
        open={createModalOpen}
        onClose={() => { setCreateModalOpen(false); setInitialCustomerId(null) }}
        onSave={handleCreateOrder}
        loading={saving}
        initialCustomerId={initialCustomerId}
      />
      <OrderFormModal
        mode="edit"
        open={editModalOpen}
        onClose={() => { setEditModalOpen(false); setSelectedOrder(null) }}
        onSave={handleUpdateOrder}
        order={selectedOrder}
        loading={saving}
      />
      <OrderWhatsAppDialog
        orderId={whatsApp?.orderId ?? null}
        justCreated={whatsApp?.justCreated}
        onClose={() => setWhatsApp(null)}
        onSent={fetchOrders}
      />
      <RecordReceiptModal
        open={settlementModalOpen}
        onClose={() => { setSettlementModalOpen(false); setSelectedOrder(null) }}
        customerId={selectedOrder?.customer_id ?? null}
        focusOrderId={selectedOrder?.order_id ?? null}
        onSaved={fetchOrders}
      />
      <DeleteOrderDialog
        open={deleteDialogOpen}
        onClose={() => { setDeleteDialogOpen(false); setSelectedOrder(null) }}
        onConfirm={handleDeleteOrder}
        order={selectedOrder}
        loading={saving}
      />
    </div>
  )
}

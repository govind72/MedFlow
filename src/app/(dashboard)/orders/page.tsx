'use client'

import { useEffect, useState } from 'react'
import { ShoppingCart, CheckCircle2, Search, XCircle, ListOrdered } from 'lucide-react'
import { toast } from 'sonner'
import { useOpenFromQuery } from '@/hooks/useOpenFromQuery'
import { useOrders, type OrdersTab, type PendingFilter } from '@/hooks/useOrders'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { OrderManagement } from '@/lib/types/database'
import type { CreateOrderFormData } from '@/components/orders/CreateOrderModal'
import type { EditOrderFormData } from '@/components/orders/EditOrderModal'
import { OrderStatCards } from '@/components/orders/OrderStatCards'
import { OrdersTable } from '@/components/orders/OrdersTable'
import { CreateOrderModal } from '@/components/orders/CreateOrderModal'
import { EditOrderModal } from '@/components/orders/EditOrderModal'
import { BillSettlementModal } from '@/components/orders/BillSettlementModal'
import { DeleteOrderDialog } from '@/components/orders/DeleteOrderDialog'

export default function OrdersPage() {
  const { businessId, userId } = useBusinessContext()

  // Tabs & search
  const [activeTab, setActiveTab] = useState<OrdersTab>('Pending')
  const [pendingFilter, setPendingFilter] = useState<PendingFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')

  // Modal state
  const [createModalOpen, setCreateModalOpen] = useState(false)
  useOpenFromQuery(() => setCreateModalOpen(true))
  // Dashboard links can open a specific "pending on" filter, e.g. /orders?pending=delivery
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get('pending')
    if (p && ['order_form', 'delivery', 'signed_bill', 'payment'].includes(p)) {
      Promise.resolve().then(() => { setActiveTab('Pending'); setPendingFilter(p as PendingFilter) })
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [settlementModalOpen, setSettlementModalOpen] = useState(false)
  const [selectedOrder, setSelectedOrder] = useState<OrderManagement | null>(null)
  const [saving, setSaving] = useState(false)
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null)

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
    recordPayment,
  } = useOrders(activeTab, searchQuery, pendingFilter)

  // ── Handlers ───────────────────────────────────────────────────────────────
  async function handleCreateOrder(data: CreateOrderFormData) {
    setSaving(true)
    const { success, error } = await createOrder({
      ...data,
      bill_number: data.bill_number || null,
      logistics_company_id: data.logistics_company_id || null,
      courier_details: data.courier_details || null,
      business_id: businessId,
      created_by: userId,
    })
    if (success) {
      toast.success('Order created successfully')
      setCreateModalOpen(false)
    } else {
      toast.error(error ?? 'Failed to create order')
    }
    setSaving(false)
  }

  async function handleUpdateOrder(data: EditOrderFormData) {
    if (!selectedOrder) return
    setSaving(true)
    const { success, error } = await updateOrder(selectedOrder.order_id, {
      ...data,
      bill_number: data.bill_number || null,
      logistics_company_id: data.logistics_company_id || null,
      courier_details: data.courier_details || null,
    })
    if (success) {
      toast.success('Order updated')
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

  async function handleRecordPayment(type: 'Full' | 'Partial', amount: number) {
    if (!selectedOrder) return
    setSaving(true)
    const paymentAmount = type === 'Full'
      ? selectedOrder.total_amount - selectedOrder.amount_received
      : amount
    const { success, error } = await recordPayment({
      order_id: selectedOrder.order_id,
      business_id: businessId,
      customer_id: selectedOrder.customer_id,
      payment_type: type,
      amount: paymentAmount,
      recorded_by: userId,
    })
    if (success) {
      toast.success(type === 'Full' ? '✅ Full payment recorded!' : '💰 Partial payment recorded')
    } else {
      toast.error(error ?? 'Failed to record payment')
    }
    setSaving(false)
  }

  function handlePaymentDone() {
    setSettlementModalOpen(false)
    setSelectedOrder(null)
    fetchOrders()
  }

  async function handleCompleteOrder(order: OrderManagement) {
    if (!order.is_completable) return
    setUpdatingOrderId(order.order_id)
    const { success, error } = await completeOrder(order.order_id)
    if (success) {
      toast.success('🎉 Order completed successfully!')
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
      toast.success('Order deleted')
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
    { id: 'All', label: 'All Orders', count: allCount, color: 'var(--navy-700)', icon: <ListOrdered size={16} /> },
    { id: 'Pending', label: 'Pending Orders', count: pendingCount, color: 'var(--danger)', icon: <ShoppingCart size={16} /> },
    { id: 'Completed', label: 'Completed Orders', count: completedCount, color: 'var(--success)', icon: <CheckCircle2 size={16} /> },
  ]
  const noun = filteredOrders.length === 1 ? 'order' : 'orders'

  return (
    <div>
      {/* Page header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Orders</h1>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginTop: '4px' }}>Track each order from order form to payment</p>
        </div>
        <button
          id="new-order-btn"
          type="button"
          onClick={() => setCreateModalOpen(true)}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', borderRadius: '10px', border: 'none', background: 'var(--teal-500)', color: '#ffffff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', flexShrink: 0 }}
          onMouseEnter={e => e.currentTarget.style.background = 'var(--teal-400)'}
          onMouseLeave={e => e.currentTarget.style.background = 'var(--teal-500)'}>
          <ShoppingCart size={18} />
          New Order
        </button>
      </div>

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
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', borderRadius: '12px', border: `1.5px solid ${active ? tab.color : 'var(--border-color)'}`, background: active ? tab.color : 'var(--bg-card)', color: active ? '#ffffff' : 'var(--text-secondary)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', transition: 'all 150ms' }}>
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
            breakdown={pendingBreakdown}
            loading={loading}
            activeFilter={pendingFilter}
            onSelect={setPendingFilter}
          />
        </div>
      )}

      {/* Search + count */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginTop: '16px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: '100%', maxWidth: '360px', flex: '1 1 260px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
          <input
            id="order-search"
            type="text"
            placeholder="Search by order ID, customer or bill..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full outline-none"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '10px 14px 10px 38px', fontSize: '14px', color: 'var(--text-primary)', width: '100%', boxSizing: 'border-box', paddingRight: searchQuery ? '36px' : '14px' }}
            onFocus={e => e.currentTarget.style.borderColor = 'var(--teal-500)'}
            onBlur={e => e.currentTarget.style.borderColor = 'var(--border-color)'}
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery('')}
              style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}>
              <XCircle size={16} />
            </button>
          )}
        </div>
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
          onToggleFlag={handleToggleFlag}
          onCompleteOrder={handleCompleteOrder}
          updatingOrderId={updatingOrderId}
        />
      </div>

      {/* Modals */}
      <CreateOrderModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSave={handleCreateOrder}
        loading={saving}
      />
      <EditOrderModal
        open={editModalOpen}
        onClose={() => { setEditModalOpen(false); setSelectedOrder(null) }}
        onSave={handleUpdateOrder}
        order={selectedOrder}
        loading={saving}
      />
      <BillSettlementModal
        open={settlementModalOpen}
        onClose={() => { setSettlementModalOpen(false); setSelectedOrder(null) }}
        order={selectedOrder}
        onPaymentDone={handlePaymentDone}
        loading={saving}
        onConfirm={handleRecordPayment}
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

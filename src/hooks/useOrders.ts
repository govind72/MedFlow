'use client'

import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { OrderManagement, OrdersSummaryCounts } from '@/lib/types/database'

// ── Types for create/update/payment inputs ────────────────────────────────────
export interface CreateOrderInput {
  business_id: string
  customer_id: string
  bill_number?: string | null
  order_date: string
  logistics_company_id?: string | null
  courier_details?: string | null
  total_amount: number
  order_form_received: boolean
  signed_bill_received: boolean
  created_by: string
}

export interface UpdateOrderInput {
  bill_number?: string | null
  order_date?: string
  logistics_company_id?: string | null
  courier_details?: string | null
  total_amount?: number
  order_form_received?: boolean
  signed_bill_received?: boolean
  delivered?: boolean
}

export interface RecordPaymentInput {
  order_id: string
  business_id: string
  customer_id: string
  payment_type: 'Full' | 'Partial'
  amount: number
  recorded_by: string
}

type OrderFlag = 'order_form_received' | 'signed_bill_received' | 'delivered'

export type OrdersTab = 'All' | 'Pending' | 'Completed'
export type PendingFilter = 'all' | 'order_form' | 'delivery' | 'signed_bill' | 'payment'

export interface PendingBreakdown {
  all: number
  order_form: number
  delivery: number
  signed_bill: number
  payment: number
}

/** True when the order is still waiting on the given step. */
export function isPendingOn(order: OrderManagement, filter: PendingFilter): boolean {
  switch (filter) {
    case 'order_form': return !order.order_form_received
    case 'delivery': return !order.delivered
    case 'signed_bill': return !order.signed_bill_received
    case 'payment': return !order.bill_cleared
    default: return true
  }
}

interface OperationResult {
  success: boolean
  error?: string
  orderId?: string
}

export function useOrders(
  activeTab: OrdersTab,
  searchQuery: string,
  pendingFilter: PendingFilter = 'all'
) {
  const { businessId } = useBusinessContext()
  const [orders, setOrders] = useState<OrderManagement[]>([])
  const [counts, setCounts] = useState<OrdersSummaryCounts | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null)

  // ── Fetch ─────────────────────────────────────────────────────────────────
  const hasLoaded = useRef(false)
  const fetchOrders = useCallback(async () => {
    await Promise.resolve()
    // Show the skeleton only on the first load; later refreshes swap data in quietly.
    if (!hasLoaded.current) setLoading(true)
    setError(null)
    const supabase = createClient()
    const [ordersRes, countsRes] = await Promise.all([
      supabase
        .from('v_order_management')
        .select('*')
        .eq('business_id', businessId)
        .order('order_date', { ascending: false }),
      supabase
        .from('v_orders_summary_counts')
        .select('*')
        .eq('business_id', businessId)
        .single(),
    ])
    if (ordersRes.error) {
      setError(ordersRes.error.message)
    } else {
      setOrders((ordersRes.data ?? []) as OrderManagement[])
      hasLoaded.current = true
    }
    if (!countsRes.error && countsRes.data) {
      setCounts(countsRes.data as OrdersSummaryCounts)
    }
    setLoading(false)
  }, [businessId])

  const fetchCounts = useCallback(async () => {
    const supabase = createClient()
    const { data } = await supabase
      .from('v_orders_summary_counts')
      .select('*')
      .eq('business_id', businessId)
      .single()
    if (data) setCounts(data as OrdersSummaryCounts)
  }, [businessId])

  // ── Realtime subscription ─────────────────────────────────────────────────
  useEffect(() => {
    Promise.resolve().then(() => {
      fetchOrders()
    })
    // A save can fire several change events at once (order + payment + trigger).
    // Wait for them to settle and refresh once instead of once per event.
    let timer: ReturnType<typeof setTimeout> | undefined
    const supabase = createClient()
    const channel = supabase
      .channel(`orders-${businessId}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `business_id=eq.${businessId}` },
        () => {
          clearTimeout(timer)
          timer = setTimeout(() => { fetchOrders() }, 400)
        }
      )
      .subscribe()
    channelRef.current = channel
    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [fetchOrders, businessId])

  // ── CRUD ──────────────────────────────────────────────────────────────────
  const createOrder = useCallback(async (data: CreateOrderInput): Promise<OperationResult> => {
    const supabase = createClient()
    const { data: created, error: err } = await supabase
      .from('orders')
      .insert({
        business_id: data.business_id,
        customer_id: data.customer_id,
        bill_number: data.bill_number || null,
        order_date: data.order_date,
        logistics_company_id: data.logistics_company_id || null,
        courier_details: data.courier_details || null,
        total_amount: data.total_amount,
        order_form_received: data.order_form_received,
        signed_bill_received: data.signed_bill_received,
        bill_cleared: false,
        delivered: false,
        payment_status: 'Unpaid',
        order_status: 'Pending',
        created_by: data.created_by,
      })
      .select()
      .single()
    if (err) return { success: false, error: err.message }
    await fetchOrders()
    return { success: true, orderId: (created as { id: string }).id }
  }, [fetchOrders])

  const updateOrder = useCallback(async (id: string, data: UpdateOrderInput): Promise<OperationResult> => {
    const supabase = createClient()
    const { error: err } = await supabase
      .from('orders')
      .update({
        ...(data.bill_number !== undefined && { bill_number: data.bill_number }),
        ...(data.order_date !== undefined && { order_date: data.order_date }),
        ...(data.logistics_company_id !== undefined && { logistics_company_id: data.logistics_company_id || null }),
        ...(data.courier_details !== undefined && { courier_details: data.courier_details || null }),
        ...(data.total_amount !== undefined && { total_amount: data.total_amount }),
        ...(data.order_form_received !== undefined && { order_form_received: data.order_form_received }),
        ...(data.signed_bill_received !== undefined && { signed_bill_received: data.signed_bill_received }),
        ...(data.delivered !== undefined && { delivered: data.delivered }),
      })
      .eq('id', id)
    if (err) return { success: false, error: err.message }
    await fetchOrders()
    return { success: true }
  }, [fetchOrders])

  const updateOrderFlag = useCallback(async (
    id: string,
    flag: OrderFlag,
    value: boolean
  ): Promise<OperationResult> => {
    // Optimistic update
    setOrders(prev =>
      prev.map(o => o.order_id === id ? { ...o, [flag]: value } : o)
    )
    const supabase = createClient()
    const { error: err } = await supabase
      .from('orders')
      .update({ [flag]: value })
      .eq('id', id)
    if (err) {
      // Revert
      setOrders(prev =>
        prev.map(o => o.order_id === id ? { ...o, [flag]: !value } : o)
      )
      return { success: false, error: err.message }
    }
    // Refetch the row (for computed is_completable) and the counts together
    const [{ data: fresh }] = await Promise.all([
      supabase.from('v_order_management').select('*').eq('order_id', id).single(),
      fetchCounts(),
    ])
    if (fresh) {
      setOrders(prev => prev.map(o => o.order_id === id ? fresh as OrderManagement : o))
    }
    return { success: true }
  }, [fetchCounts])

  const completeOrder = useCallback(async (id: string): Promise<OperationResult> => {
    const supabase = createClient()
    const { error: err } = await supabase
      .from('orders')
      .update({
        order_status: 'Completed',
        completed_at: new Date().toISOString(),
      })
      .eq('id', id)
    if (err) return { success: false, error: err.message }
    await fetchOrders()
    return { success: true }
  }, [fetchOrders])

  const deleteOrder = useCallback(async (id: string): Promise<OperationResult> => {
    const supabase = createClient()
    const { error: err } = await supabase
      .from('orders')
      .delete()
      .eq('id', id)
    if (err) return { success: false, error: err.message }
    setOrders(prev => prev.filter(o => o.order_id !== id))
    await fetchCounts()
    return { success: true }
  }, [fetchCounts])

  const recordPayment = useCallback(async (data: RecordPaymentInput): Promise<OperationResult> => {
    const supabase = createClient()

    // Insert the payment record
    const { error: payErr } = await supabase
      .from('payments')
      .insert({
        order_id: data.order_id,
        business_id: data.business_id,
        customer_id: data.customer_id,
        payment_type: data.payment_type,
        amount: data.amount,
        payment_date: new Date().toISOString().split('T')[0],
        recorded_by: data.recorded_by,
      })
      .select()
      .single()
    if (payErr) return { success: false, error: payErr.message }

    // Sum all payments for this order and read its total, both at once
    const [{ data: sumData }, { data: orderRow }] = await Promise.all([
      supabase.from('payments').select('amount').eq('order_id', data.order_id),
      supabase.from('orders').select('total_amount, amount_received').eq('id', data.order_id).single(),
    ])
    const totalReceived = (sumData ?? []).reduce((acc, p) => acc + (p.amount as number), 0)

    if (orderRow) {
      const total = (orderRow as { total_amount: number; amount_received: number }).total_amount
      const newPaymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid' =
        totalReceived >= total ? 'Paid' : totalReceived > 0 ? 'Partially Paid' : 'Unpaid'

      // The DB trigger may not be setting bill_cleared — do it explicitly here
      const patch: Record<string, unknown> = {
        amount_received: totalReceived,
        payment_status: newPaymentStatus,
      }
      if (totalReceived >= total) {
        patch.bill_cleared = true
      }

      await supabase.from('orders').update(patch).eq('id', data.order_id)
    }

    // Refetch the row (computed fields) and the counts together
    const [{ data: fresh }] = await Promise.all([
      supabase.from('v_order_management').select('*').eq('order_id', data.order_id).single(),
      fetchCounts(),
    ])

    if (fresh) {
      setOrders(prev =>
        prev.map(o => o.order_id === data.order_id ? fresh as OrderManagement : o)
      )
    }
    return { success: true }
  }, [fetchCounts])

  // ── Computed ──────────────────────────────────────────────────────────────
  const pendingOrders = useMemo(() => orders.filter(o => o.order_status === 'Pending'), [orders])
  const completedOrders = useMemo(() => orders.filter(o => o.order_status === 'Completed'), [orders])

  const pendingBreakdown = useMemo<PendingBreakdown>(() => ({
    all: pendingOrders.length,
    order_form: pendingOrders.filter(o => isPendingOn(o, 'order_form')).length,
    delivery: pendingOrders.filter(o => isPendingOn(o, 'delivery')).length,
    signed_bill: pendingOrders.filter(o => isPendingOn(o, 'signed_bill')).length,
    payment: pendingOrders.filter(o => isPendingOn(o, 'payment')).length,
  }), [pendingOrders])

  const filteredOrders = useMemo(() => {
    let source: OrderManagement[]
    if (activeTab === 'All') {
      source = orders
    } else if (activeTab === 'Completed') {
      source = completedOrders
    } else {
      source = pendingFilter === 'all'
        ? pendingOrders
        : pendingOrders.filter(o => isPendingOn(o, pendingFilter))
    }
    const q = searchQuery.trim().toLowerCase()
    if (!q) return source
    return source.filter(o =>
      o.bill_number?.toLowerCase().includes(q) ||
      o.customer_name?.toLowerCase().includes(q) ||
      o.customer_city?.toLowerCase().includes(q)
    )
  }, [activeTab, orders, pendingOrders, completedOrders, pendingFilter, searchQuery])

  return {
    orders,
    filteredOrders,
    pendingOrders,
    completedOrders,
    pendingBreakdown,
    counts,
    loading,
    error,
    fetchOrders,
    fetchCounts,
    createOrder,
    updateOrder,
    updateOrderFlag,
    completeOrder,
    deleteOrder,
    recordPayment,
  }
}

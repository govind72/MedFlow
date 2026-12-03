'use client'

import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { OrderManagement, OrdersSummaryCounts, OrderStep } from '@/lib/types/database'
import { useLookups } from '@/contexts/LookupsContext'
import { DEFAULT_ORDER_STEPS, allStepsDone, isStepDone, stepKey } from '@/lib/orderSteps'

// ── Types for create/update/payment inputs ────────────────────────────────────
export interface CreateOrderInput {
  business_id: string
  customer_id: string
  bill_number?: string | null
  order_date: string
  logistics_company_id?: string | null
  /** Leave out when no service is picked (keeps working before the services migration). */
  logistics_service_id?: string | null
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
  /** undefined = leave as is, null = clear. */
  logistics_service_id?: string | null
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
/** 'all', a built-in step key (order_form, delivery, signed_bill, payment) or a custom step id. */
export type PendingFilter = string

/** Number of pending orders waiting on each step, keyed like PendingFilter. */
export type PendingBreakdown = Record<string, number> & { all: number }

/** True when the order is still waiting on the given step. */
export function isPendingOn(order: OrderManagement, filter: PendingFilter, steps: OrderStep[] = DEFAULT_ORDER_STEPS): boolean {
  if (filter === 'all') return true
  const step = steps.find(s => stepKey(s) === filter)
  return step ? !isStepDone(order, step) : false
}

type OrderExtras = { logistics_company_id: string | null; logistics_service_id: string | null; logistics_service_name: string | null; step_progress: Record<string, boolean> }

/** Columns the order view doesn't have yet: partner and service ids, and custom step ticks. */
async function fetchOrderExtras(supabase: ReturnType<typeof createClient>, businessId: string, orderId?: string) {
  let ordersQ = supabase.from('orders').select('id, logistics_company_id, logistics_service_id').eq('business_id', businessId)
  let progressQ = supabase.from('order_step_progress').select('order_id, step_id, done').eq('business_id', businessId)
  if (orderId) { ordersQ = ordersQ.eq('id', orderId); progressQ = progressQ.eq('order_id', orderId) }
  const [ordersRes, servicesRes, progressRes] = await Promise.all([
    ordersQ,
    supabase.from('logistics_services').select('id, name').eq('business_id', businessId),
    progressQ,
  ])
  // Before the migration these tables/columns don't exist: fall back quietly.
  let rows = ordersRes.data as { id: string; logistics_company_id: string | null; logistics_service_id: string | null }[] | null
  if (ordersRes.error) {
    let q = supabase.from('orders').select('id, logistics_company_id').eq('business_id', businessId)
    if (orderId) q = q.eq('id', orderId)
    const { data } = await q
    rows = ((data ?? []) as { id: string; logistics_company_id: string | null }[]).map(r => ({ ...r, logistics_service_id: null }))
  }
  const serviceName = new Map(((servicesRes.data ?? []) as { id: string; name: string }[]).map(s => [s.id, s.name]))
  const progress = new Map<string, Record<string, boolean>>()
  for (const r of (progressRes.data ?? []) as { order_id: string; step_id: string; done: boolean }[]) {
    progress.set(r.order_id, { ...(progress.get(r.order_id) ?? {}), [r.step_id]: r.done })
  }
  const extras = new Map<string, OrderExtras>()
  for (const r of rows ?? []) {
    extras.set(r.id, {
      logistics_company_id: r.logistics_company_id,
      logistics_service_id: r.logistics_service_id,
      logistics_service_name: r.logistics_service_id ? serviceName.get(r.logistics_service_id) ?? null : null,
      step_progress: progress.get(r.id) ?? {},
    })
  }
  return extras
}

const withExtras = (o: OrderManagement, extras: Map<string, OrderExtras>): OrderManagement => ({ ...o, ...(extras.get(o.order_id) ?? {}) })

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
  const { orderSteps } = useLookups()
  const [rawOrders, setOrders] = useState<OrderManagement[]>([])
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
    const [ordersRes, countsRes, extras] = await Promise.all([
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
      fetchOrderExtras(supabase, businessId),
    ])
    if (ordersRes.error) {
      setError(ordersRes.error.message)
    } else {
      setOrders(((ordersRes.data ?? []) as OrderManagement[]).map(o => withExtras(o, extras)))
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'order_step_progress', filter: `business_id=eq.${businessId}` },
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
        ...(data.logistics_service_id ? { logistics_service_id: data.logistics_service_id } : {}),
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
        ...(data.logistics_service_id !== undefined && { logistics_service_id: data.logistics_service_id || null }),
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
      setOrders(prev => prev.map(o => o.order_id === id ? { ...o, ...(fresh as OrderManagement) } : o))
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
        prev.map(o => o.order_id === data.order_id ? { ...o, ...(fresh as OrderManagement) } : o)
      )
    }
    return { success: true }
  }, [fetchCounts])

  /** Tick or untick a custom order step. */
  const toggleStep = useCallback(async (orderId: string, stepId: string, done: boolean): Promise<OperationResult> => {
    const setDone = (value: boolean) => setOrders(prev => prev.map(o => o.order_id === orderId
      ? { ...o, step_progress: { ...(o.step_progress ?? {}), [stepId]: value } }
      : o))
    setDone(done)
    const supabase = createClient()
    const { error: err } = await supabase
      .from('order_step_progress')
      .upsert({ order_id: orderId, step_id: stepId, business_id: businessId, done }, { onConflict: 'order_id,step_id' })
    if (err) {
      setDone(!done)
      return { success: false, error: err.message }
    }
    return { success: true }
  }, [businessId])

  // ── Computed ──────────────────────────────────────────────────────────────
  // "Ready to complete" follows the business's own steps: every switched-on step is done.
  const activeSteps = useMemo(() => orderSteps.filter(st => st.is_active), [orderSteps])
  const orders = useMemo(
    () => rawOrders.map(o => ({ ...o, is_completable: o.order_status === 'Pending' && allStepsDone(o, activeSteps) })),
    [rawOrders, activeSteps]
  )
  const pendingOrders = useMemo(() => orders.filter(o => o.order_status === 'Pending'), [orders])
  const completedOrders = useMemo(() => orders.filter(o => o.order_status === 'Completed'), [orders])

  const pendingBreakdown = useMemo<PendingBreakdown>(() => {
    const out: PendingBreakdown = { all: pendingOrders.length }
    for (const st of activeSteps) out[stepKey(st)] = pendingOrders.filter(o => !isStepDone(o, st)).length
    return out
  }, [pendingOrders, activeSteps])

  const filteredOrders = useMemo(() => {
    let source: OrderManagement[]
    if (activeTab === 'All') {
      source = orders
    } else if (activeTab === 'Completed') {
      source = completedOrders
    } else {
      source = pendingFilter === 'all'
        ? pendingOrders
        : pendingOrders.filter(o => isPendingOn(o, pendingFilter, activeSteps))
    }
    const q = searchQuery.trim().toLowerCase()
    if (!q) return source
    return source.filter(o =>
      o.bill_number?.toLowerCase().includes(q) ||
      o.customer_name?.toLowerCase().includes(q) ||
      o.customer_city?.toLowerCase().includes(q)
    )
  }, [activeTab, orders, pendingOrders, completedOrders, pendingFilter, searchQuery, activeSteps])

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
    toggleStep,
    activeSteps,
  }
}

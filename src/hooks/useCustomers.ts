'use client'

import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { Customer } from '@/lib/types/database'

type CustomerInput = Omit<Customer, 'id' | 'business_id' | 'created_at' | 'updated_at'>

interface OperationResult {
  success: boolean
  error?: string
  id?: string
}

export type CustomerStatusFilter = 'Active' | 'Inactive' | 'All'

/** Lower-case text a customer can be found by. */
function haystack(c: Customer) {
  return [c.business_name, c.contact_person, c.incharge, c.mobile, c.other_mobile, c.city, c.district, c.state, c.pincode, c.email, c.gst_number, c.drug_license_no]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

export function useCustomers(
  activeType: string,
  searchQuery: string,
  activeState: string,
  activeDistrict: string,
  /**
   * autoLoad: set false when only the add/edit functions are needed, to skip loading the list.
   * status: which customers the list and counts cover (default Active).
   */
  options: { autoLoad?: boolean; status?: CustomerStatusFilter } = {}
) {
  const autoLoad = options.autoLoad ?? true
  const status = options.status ?? 'Active'
  const { businessId } = useBusinessContext()
  const [allCustomers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(autoLoad)
  const hasLoaded = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const fetchCustomers = useCallback(async () => {
    await Promise.resolve()
    // Skeleton only on the first load; later refreshes swap data in quietly.
    if (!hasLoaded.current) setLoading(true)
    setError(null)
    const supabase = createClient()
    const { data, error: fetchError } = await supabase
      .from('customers')
      .select('*')
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })

    if (fetchError) {
      setError(fetchError.message)
    } else {
      hasLoaded.current = true
      setCustomers((data ?? []) as Customer[])
    }
    setLoading(false)
  }, [businessId])

  useEffect(() => {
    if (!autoLoad) return
    Promise.resolve().then(() => {
      fetchCustomers()
    })
  }, [fetchCustomers, autoLoad])

  const addCustomer = useCallback(
    async (data: CustomerInput): Promise<OperationResult> => {
      const supabase = createClient()
      const { data: row, error: insertError } = await supabase
        .from('customers')
        .insert({ ...data, business_id: businessId })
        .select('id')
        .single()
      if (insertError) return { success: false, error: insertError.message }
      if (autoLoad) await fetchCustomers()
      return { success: true, id: (row as { id: string } | null)?.id }
    },
    [businessId, fetchCustomers, autoLoad]
  )

  const updateCustomer = useCallback(
    async (id: string, data: Partial<CustomerInput>): Promise<OperationResult> => {
      const supabase = createClient()
      const { error: updateError } = await supabase
        .from('customers')
        .update(data)
        .eq('id', id)
      if (updateError) return { success: false, error: updateError.message }
      if (autoLoad) await fetchCustomers()
      return { success: true }
    },
    [fetchCustomers, autoLoad]
  )

  /** Deactivate or reactivate. Customers are never deleted, so their orders and ledger stay intact. */
  const setCustomerStatus = useCallback(
    (id: string, next: 'Active' | 'Inactive') => updateCustomer(id, { status: next }),
    [updateCustomer]
  )

  /** Kept for older callers: deactivates the customer. */
  const deleteCustomer = useCallback((id: string) => setCustomerStatus(id, 'Inactive'), [setCustomerStatus])

  // ── Computed ────────────────────────────────────────────────────────────────
  const customers = useMemo(
    () => (status === 'All' ? allCustomers : allCustomers.filter((c) => c.status === status)),
    [allCustomers, status]
  )

  const statusCounts = useMemo(() => {
    let active = 0
    for (const c of allCustomers) if (c.status === 'Active') active++
    return { Active: active, Inactive: allCustomers.length - active, All: allCustomers.length }
  }, [allCustomers])

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: customers.length }
    for (const c of customers) result[c.customer_type] = (result[c.customer_type] ?? 0) + 1
    return result
  }, [customers])

  const states = useMemo(() => {
    const raw = customers.map((c) => c.state?.trim()).filter((s): s is string => !!s)
    return [...new Set(raw)].sort()
  }, [customers])

  const districts = useMemo(() => {
    const source = activeState ? customers.filter((c) => c.state?.trim() === activeState) : customers
    const raw = source.map((c) => c.district?.trim()).filter((d): d is string => !!d)
    return [...new Set(raw)].sort()
  }, [customers, activeState])

  const filteredCustomers = useMemo(() => {
    let result = customers
    if (activeType !== 'ALL') result = result.filter((c) => c.customer_type === activeType)
    if (activeState !== '') result = result.filter((c) => c.state?.trim() === activeState)
    if (activeDistrict !== '') result = result.filter((c) => c.district?.trim() === activeDistrict)
    const q = searchQuery.trim().toLowerCase()
    if (q.length > 0) {
      const digits = q.replace(/\D/g, '')
      result = result.filter((c) => {
        const h = haystack(c)
        return h.includes(q) || (digits.length >= 4 && h.replace(/\s/g, '').includes(digits))
      })
    }
    return result
  }, [customers, activeType, activeState, activeDistrict, searchQuery])

  return {
    customers,
    allCustomers,
    filteredCustomers,
    counts,
    statusCounts,
    states,
    districts,
    loading,
    error,
    fetchCustomers,
    addCustomer,
    updateCustomer,
    setCustomerStatus,
    deleteCustomer,
  }
}

'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { LookupItem, OrderStep } from '@/lib/types/database'
import { DEFAULT_ORDER_STEPS, sortSteps } from '@/lib/orderSteps'
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CUSTOMER_TYPES,
  toDisplay,
  unknownDisplay,
  type LookupDisplay,
} from '@/lib/utils/lookups'

interface LookupsContextValue {
  /** All categories, including switched-off ones, sorted. */
  categories: LookupItem[]
  /** All customer types, including switched-off ones, sorted. */
  customerTypes: LookupItem[]
  activeCategories: LookupItem[]
  activeCustomerTypes: LookupItem[]
  getCategory: (code: string) => LookupDisplay
  getCustomerType: (code: string) => LookupDisplay
  /** All order steps, including switched-off ones, sorted. */
  orderSteps: OrderStep[]
  /** Switched-on order steps, in order. */
  activeOrderSteps: OrderStep[]
  /** False until the order-steps migration has been run in Supabase. */
  stepsReady: boolean
  /** False until the Settings migration has been run in Supabase. */
  settingsReady: boolean
  loading: boolean
  refresh: () => Promise<void>
}

const LookupsContext = createContext<LookupsContextValue | null>(null)

function sortItems(items: LookupItem[]) {
  return [...items].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
}

export function LookupsProvider({ children }: { children: ReactNode }) {
  const { businessId } = useBusinessContext()
  const [categories, setCategories] = useState<LookupItem[]>(DEFAULT_CATEGORIES)
  const [customerTypes, setCustomerTypes] = useState<LookupItem[]>(DEFAULT_CUSTOMER_TYPES)
  const [orderSteps, setOrderSteps] = useState<OrderStep[]>(DEFAULT_ORDER_STEPS)
  const [stepsReady, setStepsReady] = useState(false)
  const [settingsReady, setSettingsReady] = useState(false)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const supabase = createClient()
    const [catRes, typeRes, stepRes] = await Promise.all([
      supabase.from('product_categories').select('*').eq('business_id', businessId),
      supabase.from('customer_types').select('*').eq('business_id', businessId),
      supabase.from('order_steps').select('*').eq('business_id', businessId),
    ])
    if (stepRes.error || !stepRes.data?.length) {
      setStepsReady(false)
    } else {
      setStepsReady(true)
      setOrderSteps(sortSteps(stepRes.data as OrderStep[]))
    }
    if (catRes.error || typeRes.error) {
      // Tables not created yet: keep the built-in lists so the app keeps working.
      setSettingsReady(false)
    } else {
      setSettingsReady(true)
      if (catRes.data.length) setCategories(sortItems(catRes.data as LookupItem[]))
      if (typeRes.data.length) setCustomerTypes(sortItems(typeRes.data as LookupItem[]))
    }
    setLoading(false)
  }, [businessId])

  useEffect(() => {
    Promise.resolve().then(refresh)
  }, [refresh])

  const value = useMemo<LookupsContextValue>(() => {
    const catMap = new Map(categories.map(c => [c.code, toDisplay(c)]))
    const typeMap = new Map(customerTypes.map(t => [t.code, toDisplay(t)]))
    return {
      categories,
      customerTypes,
      activeCategories: categories.filter(c => c.is_active),
      activeCustomerTypes: customerTypes.filter(t => t.is_active),
      getCategory: code => catMap.get(code) ?? unknownDisplay(code),
      getCustomerType: code => typeMap.get(code) ?? unknownDisplay(code),
      orderSteps,
      activeOrderSteps: orderSteps.filter(st => st.is_active),
      stepsReady,
      settingsReady,
      loading,
      refresh,
    }
  }, [categories, customerTypes, orderSteps, stepsReady, settingsReady, loading, refresh])

  return <LookupsContext.Provider value={value}>{children}</LookupsContext.Provider>
}

export function useLookups(): LookupsContextValue {
  const ctx = useContext(LookupsContext)
  if (!ctx) throw new Error('useLookups must be used within a LookupsProvider')
  return ctx
}

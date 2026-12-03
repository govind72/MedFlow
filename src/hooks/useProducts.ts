'use client'

import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { Product } from '@/lib/types/database'
import type { ProductCategory } from '@/lib/utils/format'

type ProductInput = Omit<
  Product,
  'id' | 'business_id' | 'is_active' | 'created_at' | 'updated_at'
>

interface OperationResult {
  success: boolean
  error?: string
}

export function useProducts(
  activeCategory: string,
  searchQuery: string,
  /** Set false when only the add/edit functions are needed, to skip loading the list. */
  options: { autoLoad?: boolean } = {}
) {
  const autoLoad = options.autoLoad ?? true
  const { businessId } = useBusinessContext()
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(autoLoad)
  const hasLoaded = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const fetchProducts = useCallback(async () => {
    await Promise.resolve()
    // Skeleton only on the first load; later refreshes swap data in quietly.
    if (!hasLoaded.current) setLoading(true)
    setError(null)
    const supabase = createClient()

    const { data, error: fetchError } = await supabase
      .from('products')
      .select('*')
      .eq('business_id', businessId)
      .eq('is_active', true)
      .order('created_at', { ascending: false })

    if (fetchError) {
      setError(fetchError.message)
    } else {
      hasLoaded.current = true
      setProducts((data ?? []) as Product[])
    }
    setLoading(false)
  }, [businessId])

  // Initial load
  useEffect(() => {
    if (!autoLoad) return
    Promise.resolve().then(() => {
      fetchProducts()
    })
  }, [fetchProducts, autoLoad])

  const addProduct = useCallback(
    async (data: ProductInput): Promise<OperationResult> => {
      const supabase = createClient()
      const { error: insertError } = await supabase
        .from('products')
        .insert({ ...data, business_id: businessId })
        .select()
        .single()

      if (insertError) return { success: false, error: insertError.message }
      if (autoLoad) await fetchProducts()
      return { success: true }
    },
    [businessId, fetchProducts, autoLoad]
  )

  const updateProduct = useCallback(
    async (id: string, data: Partial<ProductInput>): Promise<OperationResult> => {
      const supabase = createClient()
      const { error: updateError } = await supabase
        .from('products')
        .update(data)
        .eq('id', id)

      if (updateError) return { success: false, error: updateError.message }
      if (autoLoad) await fetchProducts()
      return { success: true }
    },
    [fetchProducts, autoLoad]
  )

  const deleteProduct = useCallback(
    async (id: string): Promise<OperationResult> => {
      const supabase = createClient()
      const { error: deleteError } = await supabase
        .from('products')
        .update({ is_active: false })
        .eq('id', id)

      if (deleteError) return { success: false, error: deleteError.message }
      if (autoLoad) await fetchProducts()
      return { success: true }
    },
    [fetchProducts, autoLoad]
  )

  // ── Computed values ────────────────────────────────────────────────────
  const counts = useMemo(() => {
    const result: Record<string, number> = { all: products.length }
    for (const p of products) result[p.category] = (result[p.category] ?? 0) + 1
    return result
  }, [products])

  const filteredProducts = useMemo(() => {
    let result = products

    // Category filter
    if (activeCategory !== 'ALL') {
      result = result.filter((p) => p.category === activeCategory)
    }

    // Search filter (client-side, instant)
    const q = searchQuery.trim().toLowerCase()
    if (q.length > 0) {
      result = result.filter(
        (p) =>
          p.product_name.toLowerCase().includes(q) ||
          (p.salt?.toLowerCase().includes(q) ?? false) ||
          (p.manufacturer?.toLowerCase().includes(q) ?? false) ||
          (p.company?.toLowerCase().includes(q) ?? false)
      )
    }

    return result
  }, [products, activeCategory, searchQuery])

  return {
    products,
    filteredProducts,
    counts,
    loading,
    error,
    fetchProducts,
    addProduct,
    updateProduct,
    deleteProduct,
  } as {
    products: Product[]
    filteredProducts: Product[]
    counts: Record<string, number>
    loading: boolean
    error: string | null
    fetchProducts: () => Promise<void>
    addProduct: (data: ProductInput) => Promise<OperationResult>
    updateProduct: (id: string, data: Partial<ProductInput>) => Promise<OperationResult>
    deleteProduct: (id: string) => Promise<OperationResult>
  }
}

export type { ProductCategory }

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { type ListItem, type ListSection, fetchItems, fetchSections, removeFromList } from '@/lib/catalogue'

/** Which products are in the shared product list, for the add / remove buttons. Owners and admins only. */
export function useProductList() {
  const { businessId, userRole } = useBusinessContext()
  const canEdit = userRole === 'owner' || userRole === 'admin'
  const [items, setItems] = useState<ListItem[]>([])
  const [sections, setSections] = useState<ListSection[]>([])
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    if (!canEdit || !businessId) return
    const [i, s] = await Promise.all([fetchItems(businessId), fetchSections(businessId)])
    // Before the database update the tables are missing: the buttons just stay hidden.
    setReady(!i.error && !s.error)
    setItems(i.data)
    setSections(s.data)
  }, [businessId, canEdit])
  useEffect(() => { Promise.resolve().then(refresh) }, [refresh])

  const listedIds = useMemo(() => new Set(items.map(i => i.product_id)), [items])
  const sectionName = useCallback((productId: string) => {
    const it = items.find(i => i.product_id === productId)
    if (!it) return null
    return sections.find(s => s.id === it.section_id)?.name ?? 'Other products'
  }, [items, sections])

  const remove = useCallback(async (product: { id: string; product_name: string }) => {
    const err = await removeFromList([product.id])
    if (err) { toast.error(err); return }
    toast.success(`${product.product_name} removed from the product list.`)
    refresh()
  }, [refresh])

  return { enabled: canEdit && ready, businessId, listedIds, sections, sectionName, refresh, remove }
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { signPhotoPaths } from '@/lib/productImages'

/**
 * Main-photo thumbnails for the products shown on screen.
 * Loads the list of main photos once, then signs links only for the visible products.
 */
export function useProductThumbs(visibleIds: string[]) {
  const { businessId } = useBusinessContext()
  const [paths, setPaths] = useState<Record<string, string> | null>(null) // product_id -> thumb path
  const [urls, setUrls] = useState<Record<string, string>>({})              // product_id -> signed link
  const signed = useRef(new Set<string>())

  useEffect(() => {
    let cancelled = false
    const supabase = createClient()
    supabase.from('product_images').select('product_id, storage_path, thumb_path').eq('business_id', businessId).eq('is_primary', true)
      .then(({ data, error }) => {
        if (cancelled) return
        // Before migration 0004 the table doesn't exist: show placeholders.
        if (error) { setPaths({}); return }
        const map: Record<string, string> = {}
        for (const r of (data ?? []) as { product_id: string; storage_path: string; thumb_path: string | null }[]) map[r.product_id] = r.thumb_path ?? r.storage_path
        signed.current.clear()
        setPaths(map)
      })
    return () => { cancelled = true }
  }, [businessId])

  const key = visibleIds.join(',')
  useEffect(() => {
    if (!paths) return
    const todo = key.split(',').filter(id => id && paths[id] && !signed.current.has(id))
    if (!todo.length) return
    const signedSet = signed.current
    todo.forEach(id => signedSet.add(id))
    let cancelled = false
    let done = false
    signPhotoPaths(createClient(), todo.map(id => paths[id])).then(links => {
      done = true
      if (cancelled) return
      setUrls(prev => {
        const next = { ...prev }
        for (const id of todo) if (links[paths[id]]) next[id] = links[paths[id]]
        return next
      })
    })
    return () => {
      cancelled = true
      if (!done) todo.forEach(id => signedSet.delete(id)) // sign again next time
    }
  }, [key, paths])

  return urls
}

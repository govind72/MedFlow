'use client'

import { useState } from 'react'
import { Pill } from 'lucide-react'
import { useLookups } from '@/contexts/LookupsContext'

/** Square product photo, or a tinted pill icon in the category's colour when there is no photo. */
export function ProductThumb({ url, category, size = 44, rounded = 12 }: { url?: string | null; category: string; size?: number; rounded?: number }) {
  const { getCategory } = useLookups()
  const [broken, setBroken] = useState(false)
  const cfg = getCategory(category)
  if (url && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- signed Supabase links, sizes vary
      <img src={url} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)}
        className="shrink-0 object-cover" style={{ width: size, height: size, borderRadius: rounded, border: '1px solid var(--border-color)', background: '#fff' }} />
    )
  }
  return (
    <span aria-hidden="true" className="shrink-0 flex items-center justify-center"
      style={{ width: size, height: size, borderRadius: rounded, background: cfg.bg, color: cfg.text }}>
      <Pill size={Math.round(size * 0.42)} />
    </span>
  )
}

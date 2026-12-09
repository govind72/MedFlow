'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'

/**
 * Whether ledger entries can be removed (Settings → Accounts). The database
 * enforces it too; this only decides what the screens offer.
 * null while loading, or when the setting doesn't exist yet.
 */
export function useLedgerEditable() {
  const { businessId } = useBusinessContext()
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [ready, setReady] = useState(true)
  const reload = useCallback(async () => {
    const { data, error } = await createClient().from('businesses').select('ledger_edit_allowed').eq('id', businessId).single()
    if (error) { setReady(false); setAllowed(null); return }
    setAllowed((data as { ledger_edit_allowed: boolean }).ledger_edit_allowed)
  }, [businessId])
  useEffect(() => { Promise.resolve().then(reload) }, [reload])
  return { allowed, ready, reload, setAllowed }
}

'use client'

import { useState } from 'react'
import { Lock, LockOpen } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useLedgerEditable } from '@/lib/ledgerLock'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Card, Toggle } from './ui'

/** Owners and admins choose whether customer ledger entries can still be removed, or the ledger is final. */
export function LedgerSettings() {
  const { businessId } = useBusinessContext()
  const { allowed, ready, setAllowed } = useLedgerEditable()
  const [confirmLock, setConfirmLock] = useState(false)
  const [saving, setSaving] = useState(false)

  async function save(next: boolean) {
    setSaving(true)
    const { error } = await createClient().from('businesses').update({ ledger_edit_allowed: next }).eq('id', businessId)
    setSaving(false)
    setConfirmLock(false)
    if (error) { toast.error(error.message); return }
    setAllowed(next)
    toast.success(next ? 'Ledger entries can be removed again.' : 'Ledger locked. Entries can no longer be removed.')
  }

  return (
    <Card title="Customer ledger" description="Decide whether entries in a customer’s ledger can still be removed, or the ledger is final.">
      {!ready ? (
        <p role="alert" className="px-5 py-4 text-[13px]" style={{ color: 'var(--warning-text)' }}>
          This needs the ledger lock database update (supabase/migrations/20261209000010_ledger_lock.sql). Run it, then reload this page.
        </p>
      ) : (
        <div className="flex items-start gap-4 px-5 py-4">
          <span aria-hidden="true" className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            style={{ background: allowed ? 'var(--warning-bg)' : 'var(--success-bg)', color: allowed ? 'var(--warning-text)' : 'var(--success-text)' }}>
            {allowed ? <LockOpen size={17} /> : <Lock size={17} />}
          </span>
          <div className="flex-1 min-w-0">
            <p id="ledger-edit-label" className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>Allow removing ledger entries</p>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--text-muted)' }}>
              {allowed === null ? 'Loading…' : allowed
                ? 'On. Owners and admins see a Remove button on each line of a customer’s ledger. Receipts and notes are cancelled with a reason, the opening balance is cleared, and a bill is deleted with its order.'
                : 'Off. The ledger is final: no receipt, note, opening balance or bill can be removed, from any screen. New bills, receipts and notes can still be added.'}
            </p>
          </div>
          <Toggle checked={!!allowed} disabled={allowed === null || saving} label="Allow removing ledger entries"
            onChange={(v) => (v ? save(true) : setConfirmLock(true))} />
        </div>
      )}
      <ConfirmDialog open={confirmLock} onClose={() => setConfirmLock(false)} onConfirm={() => save(false)} loading={saving} icon={<Lock size={20} />}
        title="Lock the ledger?"
        description="Receipts, notes, opening balances and bills can no longer be removed or cancelled. You can switch this back on here later."
        confirmLabel="Lock Ledger" busyLabel="Locking…" tone="primary" />
    </Card>
  )
}

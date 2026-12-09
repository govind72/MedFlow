'use client'

import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { type LedgerEntry, ENTRY_LABEL, cancelCustomerNote, cancelReceipt, fmtDate, money, setOpeningBalance, todayIso } from '@/lib/accounts'

/**
 * Remove one line from a customer's ledger. Receipts and notes are cancelled
 * (kept on record with the reason); the opening balance is cleared; a bill is
 * deleted with its order. The database refuses all of it when the ledger is locked.
 */
export function RemoveLedgerEntryDialog({ entry, onClose, onDone }: { entry: LedgerEntry | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (entry) Promise.resolve().then(() => setReason('')) }, [entry])
  if (!entry) return null
  const e = entry
  const amount = e.debit || e.credit
  const name = e.entry_type === 'opening' ? 'the opening balance' : `${ENTRY_LABEL[e.entry_type].toLowerCase()} ${e.doc_no ?? ''}`.trim()
  const needsReason = e.entry_type === 'receipt' || e.entry_type === 'credit_note' || e.entry_type === 'debit_note'

  async function confirm() {
    if (needsReason && !reason.trim()) { toast.error('Write why you’re removing it.'); return }
    setBusy(true)
    let error: string | undefined
    if (e.entry_type === 'receipt') error = (await cancelReceipt(e.ref_id, reason)).error
    else if (e.entry_type === 'credit_note' || e.entry_type === 'debit_note') error = (await cancelCustomerNote(e.ref_id, reason)).error
    else if (e.entry_type === 'opening') error = (await setOpeningBalance(e.customer_id, 0, todayIso())).error
    else {
      const res = await createClient().from('orders').delete().eq('id', e.ref_id)
      error = res.error?.message
    }
    setBusy(false)
    if (error !== undefined) { toast.error(error); return }
    toast.success(e.entry_type === 'bill' ? `Bill ${e.doc_no ?? ''} deleted.` : e.entry_type === 'opening' ? 'Opening balance cleared.' : `${e.doc_no} cancelled.`)
    onDone()
  }

  const what = e.entry_type === 'bill'
    ? `The bill and its order are deleted for good, with any receipts set against it. Those receipts stay and their money becomes the customer’s advance.`
    : e.entry_type === 'opening'
      ? `The opening balance of ${money(amount)} is cleared from this customer’s account.`
      : `It stays in Receipts & Notes marked Cancelled, and the customer’s balance changes by ${money(amount)}.`

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={`Remove ${name}?`}
      description={
        <span className="grid gap-3">
          <span>{fmtDate(e.entry_date)}, {money(amount)}. {what}</span>
          {needsReason && (
            <input className="form-input" value={reason} onChange={ev => setReason(ev.target.value)} placeholder="Reason, e.g. Entered against the wrong customer" aria-label="Reason for removing" />
          )}
        </span>
      }
      confirmLabel={e.entry_type === 'bill' ? 'Delete Bill' : 'Remove'}
      busyLabel="Removing…"
      icon={<Trash2 size={20} />}
      loading={busy}
      cancelLabel="Keep It"
    />
  )
}

'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { HandCoins } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, FormSection } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useModalA11y } from '@/hooks/useModalA11y'
import { RECEIPT_MODES, money, todayIso } from '@/lib/accounts'
import { type Staff, staffError } from '@/lib/staff'

/** Pay a staff member: any amount, any day. Their balance goes down by it. */
export function StaffPaymentModal({ open, onClose, staff, balance, onSaved }: {
  open: boolean; onClose: () => void; staff: Staff | null; balance: number; onSaved: () => void
}) {
  const { businessId } = useBusinessContext()
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayIso())
  const [mode, setMode] = useState<string>('Cash')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useModalA11y(open, close)

  useEffect(() => {
    if (!open) return
    Promise.resolve().then(() => {
      setAmount(balance > 0 ? String(balance) : '')
      setDate(todayIso()); setMode('Cash'); setReference(''); setNotes(''); setErrors({})
    })
  }, [open, balance])

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (!staff) return
    const e: Record<string, string> = {}
    const a = Number(amount)
    if (amount.trim() === '' || Number.isNaN(a) || a <= 0) e.amount = 'Enter an amount more than ₹0.'
    if (!date) e.date = 'Enter the date you paid.'
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    const { error } = await createClient().from('staff_payments').insert({
      business_id: businessId, staff_id: staff.id, amount: Math.round(a * 100) / 100, paid_on: date,
      mode, reference: reference.trim() || null, notes: notes.trim() || null,
    })
    setSaving(false)
    if (error) { toast.error(staffError(error.message)); return }
    toast.success(`${money(a)} paid to ${staff.name}.`)
    onSaved()
    onClose()
  }

  const a = Number(amount)
  const after = Number.isFinite(a) ? Math.round((balance - a) * 100) / 100 : balance

  return (
    <FormPopup open={open} onClose={close} title="Pay staff" subtitle={staff ? staff.name : undefined} icon={<HandCoins size={20} />} width={600}
      formId="staff-payment-form" submitLabel="Save Payment" submittingLabel="Saving…" loading={saving}
      footerNote={<>Balance now {money(balance)}{amount.trim() !== '' && Number.isFinite(a) ? <>, after this {after < 0 ? `${money(-after)} paid in advance` : money(after)}</> : null}</>}>
      <form id="staff-payment-form" noValidate onSubmit={submit} className="grid gap-5">
        <FormSection title="Payment">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Amount" required error={errors.amount} hint={balance > 0 ? `Commission still owed: ${money(balance)}` : 'Nothing is owed right now. A payment now counts as an advance.'}>
              <div className="relative">
                <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>₹</span>
                <TextInput type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" hasError={!!errors.amount} style={{ paddingLeft: 28 }} autoFocus />
              </div>
            </Field>
            <Field label="Paid on" required error={errors.date}>
              <TextInput type="date" value={date} max={todayIso()} onChange={e => setDate(e.target.value)} hasError={!!errors.date} />
            </Field>
            <Field label="Paid by">
              <SelectInput value={mode} onChange={e => setMode(e.target.value)}>
                {RECEIPT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
              </SelectInput>
            </Field>
            <Field label="Reference">
              <TextInput value={reference} onChange={e => setReference(e.target.value)} placeholder="e.g. UPI ref or cheque no." />
            </Field>
          </div>
          <Field label="Note" className="mt-3.5">
            <TextInput value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Commission for November" />
          </Field>
        </FormSection>
      </form>
    </FormPopup>
  )
}

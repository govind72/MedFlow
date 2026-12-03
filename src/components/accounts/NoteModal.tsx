'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { FileMinus2, FilePlus2 } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, FormSection, CheckCard } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useModalA11y } from '@/hooks/useModalA11y'
import {
  CREDIT_REASONS, DEBIT_REASONS, GST_RATES, type NoteType, type OpenItem,
  createCustomerNote, fetchOpenItems, fmtDate, money, round2, todayIso,
} from '@/lib/accounts'

type BillOption = { id: string; bill_number: string | null; order_date: string; total_amount: number }
type CustomerOption = { id: string; business_name: string; city: string | null }

export interface NoteModalProps {
  open: boolean
  onClose: () => void
  type: NoteType
  customerId?: string | null
  /** Pre-pick the bill the note is about. */
  orderId?: string | null
  onSaved?: () => void
}

/**
 * Credit note (lowers what the customer owes: returns, expiry, rate difference)
 * or debit note (raises it: freight, short billing, interest).
 */
export function NoteModal({ open, onClose, type, customerId: fixedCustomer, orderId, onSaved }: NoteModalProps) {
  const { businessId } = useBusinessContext()
  const credit = type === 'credit'
  const reasons = credit ? CREDIT_REASONS : DEBIT_REASONS
  const [customers, setCustomers] = useState<CustomerOption[]>([])
  const [customerId, setCustomerId] = useState('')
  const [bills, setBills] = useState<BillOption[]>([])
  const [open_, setOpenItems] = useState<OpenItem[]>([])
  const [date, setDate] = useState(todayIso())
  const [reason, setReason] = useState<string>(reasons[0])
  const [otherReason, setOtherReason] = useState('')
  const [billId, setBillId] = useState('')
  const [taxable, setTaxable] = useState('')
  const [gst, setGst] = useState<number>(0)
  const [settle, setSettle] = useState(true)
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useModalA11y(open, close)

  useEffect(() => {
    if (!open) return
    Promise.resolve().then(() => {
      setCustomerId(fixedCustomer ?? ''); setDate(todayIso()); setReason(reasons[0]); setOtherReason('')
      setBillId(orderId ?? ''); setTaxable(''); setGst(0); setSettle(true); setNotes(''); setErrors({})
    })
    if (!fixedCustomer) {
      createClient().from('customers').select('id, business_name, city').eq('business_id', businessId).eq('status', 'Active').order('business_name')
        .then(({ data }) => setCustomers((data ?? []) as CustomerOption[]))
    }
  }, [open, fixedCustomer, orderId, businessId, reasons])

  useEffect(() => {
    if (!open || !customerId) return
    let cancelled = false
    Promise.all([
      createClient().from('orders').select('id, bill_number, order_date, total_amount').eq('customer_id', customerId).order('order_date', { ascending: false }).limit(200),
      fetchOpenItems(customerId),
    ]).then(([b, oi]) => {
      if (cancelled) return
      setBills(((b.data ?? []) as BillOption[]).map(x => ({ ...x, total_amount: Number(x.total_amount) })))
      setOpenItems(oi)
    })
    return () => { cancelled = true }
  }, [open, customerId])

  const base = round2(Number(taxable) || 0)
  const gstAmt = round2((base * gst) / 100)
  const total = round2(base + gstAmt)
  const billDue = useMemo(() => open_.find(i => i.item_type === 'bill' && i.item_id === billId)?.due ?? 0, [open_, billId])
  const settleAmt = credit && billId && settle ? round2(Math.min(total, billDue)) : 0

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    const e: Record<string, string> = {}
    if (!customerId) e.customer = 'Choose the customer.'
    if (!(base > 0)) e.taxable = 'Enter the amount (more than ₹0).'
    const why = reason === 'Other' ? otherReason.trim() : reason
    if (!why) e.reason = 'Say what the note is for.'
    if (!date) e.date = 'Enter the note date.'
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    setSaving(true)
    const res = await createCustomerNote({
      customerId, type, date, reason: why, taxableAmount: base, gstPct: gst, orderId: billId || null, notes,
      allocations: settleAmt > 0 ? [{ order_id: billId, amount: settleAmt }] : [],
    })
    setSaving(false)
    if (res.error !== undefined) { toast.error(res.error); return }
    toast.success(`${credit ? 'Credit' : 'Debit'} note ${res.data.note_no} saved.`, {
      action: { label: 'Print', onClick: () => window.open(`/print/note/${res.data.id}`, '_blank') },
    })
    onSaved?.()
    onClose()
  }

  const Icon = credit ? FileMinus2 : FilePlus2
  return (
    <FormPopup
      open={open}
      onClose={close}
      title={credit ? 'New credit note' : 'New debit note'}
      subtitle={credit ? 'Lowers what the customer owes: returns, expiry, rate difference' : 'Raises what the customer owes: freight, short billing, interest'}
      icon={<Icon size={20} />}
      width={760}
      formId="note-form"
      submitLabel={credit ? 'Save Credit Note' : 'Save Debit Note'}
      submittingLabel="Saving…"
      submitIcon={<Icon size={15} />}
      loading={saving}
      footerNote="The note gets the next number for this financial year"
    >
      <form id="note-form" noValidate onSubmit={submit} className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        <FormSection title="Details">
          <div className="grid gap-3.5">
            {!fixedCustomer && (
              <Field label="Customer" required error={errors.customer}>
                <SelectInput value={customerId} hasError={!!errors.customer} onChange={e => { setCustomerId(e.target.value); setBillId('') }}>
                  <option value="">{customers.length ? 'Select a customer' : 'Loading customers…'}</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.business_name}{c.city ? ` (${c.city})` : ''}</option>)}
                </SelectInput>
              </Field>
            )}
            <Field label="Date" required error={errors.date}>
              <TextInput type="date" value={date} max={todayIso()} onChange={e => setDate(e.target.value)} hasError={!!errors.date} />
            </Field>
            <Field label="Reason" required error={reason !== 'Other' ? errors.reason : undefined}>
              <SelectInput value={reason} onChange={e => setReason(e.target.value)}>
                {reasons.map(r => <option key={r} value={r}>{r}</option>)}
              </SelectInput>
            </Field>
            {reason === 'Other' && (
              <Field label="Describe the reason" required error={errors.reason}>
                <TextInput value={otherReason} onChange={e => setOtherReason(e.target.value)} hasError={!!errors.reason} placeholder="e.g. Settlement discount" />
              </Field>
            )}
            <Field label="Against bill" hint={credit ? 'Optional. Pick the bill the goods or rate came from.' : 'Optional. For your reference on the note.'}>
              <SelectInput value={billId} onChange={e => setBillId(e.target.value)} disabled={!customerId}>
                <option value="">No particular bill</option>
                {bills.map(b => <option key={b.id} value={b.id}>{b.bill_number || 'No bill no.'} · {fmtDate(b.order_date)} · {money(b.total_amount)}</option>)}
              </SelectInput>
            </Field>
          </div>
        </FormSection>

        <FormSection title="Amount">
          <div className="grid gap-3.5">
            <Field label="Amount before GST" required error={errors.taxable}>
              <div className="relative">
                <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-semibold" style={{ color: 'var(--text-muted)' }}>₹</span>
                <TextInput type="number" inputMode="decimal" step="0.01" min="0" placeholder="0" value={taxable} onChange={e => setTaxable(e.target.value)}
                  hasError={!!errors.taxable} className="text-lg font-semibold tabular-nums" style={{ paddingLeft: 30 }} />
              </div>
            </Field>
            <Field label="GST rate">
              <div role="radiogroup" aria-label="GST rate" className="flex flex-wrap gap-1.5">
                {GST_RATES.map(r => (
                  <button key={r} type="button" role="radio" aria-checked={gst === r} onClick={() => setGst(r)}
                    className="rounded-full px-3.5 py-1.5 text-[13px] font-medium tabular-nums"
                    style={{ border: `1.5px solid ${gst === r ? 'var(--teal-500)' : 'var(--border-color)'}`, background: gst === r ? 'var(--teal-50)' : 'var(--bg-card)', color: gst === r ? 'var(--teal-text)' : 'var(--text-secondary)' }}>
                    {r === 0 ? 'No GST' : `${r}%`}
                  </button>
                ))}
              </div>
            </Field>
            <div className="rounded-xl p-3.5 grid gap-1.5 text-[13.5px] tabular-nums" style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}>
              <Row label="Taxable value" value={money(base)} />
              <Row label={`GST ${gst}%`} value={money(gstAmt)} />
              <div className="pt-1.5 mt-0.5" style={{ borderTop: '1px solid var(--border-color)' }}>
                <Row label={credit ? 'Credit note total' : 'Debit note total'} value={money(total)} strong />
              </div>
            </div>
            {credit && billId && billDue > 0 && (
              <CheckCard checked={settle} onChange={setSettle} title={`Reduce this bill’s balance by ${money(Math.min(total, billDue) || 0)}`}
                sub={total > billDue ? `The bill only has ${money(billDue)} due; the rest stays as credit.` : `Bill has ${money(billDue)} due.`} />
            )}
            {credit && (!billId || billDue <= 0) && total > 0 && (
              <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>The full amount stays as credit you can adjust against any bill later.</p>
            )}
            <Field label="Note">
              <TextInput value={notes} onChange={e => setNotes(e.target.value)} placeholder={credit ? 'e.g. 10 strips returned, batch B2231' : 'e.g. Courier charges for urgent dispatch'} />
            </Field>
          </div>
        </FormSection>
      </form>
    </FormPopup>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span style={{ color: strong ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: strong ? 700 : 400 }}>{label}</span>
      <span style={{ color: 'var(--text-primary)', fontWeight: strong ? 800 : 600 }}>{value}</span>
    </div>
  )
}

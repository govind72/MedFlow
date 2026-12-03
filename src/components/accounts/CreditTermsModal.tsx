'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Scale } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, FormSection } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import { useModalA11y } from '@/hooks/useModalA11y'
import { type CustomerBalance, type CustomerNote, fyStart, money, setOpeningBalance, todayIso } from '@/lib/accounts'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { type Staff, fetchStaff } from '@/lib/staff'

/**
 * Credit days, credit limit, the opening balance a customer carried in
 * from your old books, and the MR who looks after them. Owners and admins only.
 */
export function CreditTermsModal({ open, onClose, customerId, customerName, balance, onSaved }: {
  open: boolean; onClose: () => void; customerId: string; customerName: string; balance: CustomerBalance | null; onSaved: () => void
}) {
  const [days, setDays] = useState('')
  const [limit, setLimit] = useState('')
  const [opening, setOpening] = useState('')
  const [openingSide, setOpeningSide] = useState<'dr' | 'cr'>('dr')
  const [asOf, setAsOf] = useState(fyStart())
  const [initialOpening, setInitialOpening] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const { businessId } = useBusinessContext()
  // MR and commission (staff database update). Hidden until it has been run.
  const [staffReady, setStaffReady] = useState(false)
  const [staffList, setStaffList] = useState<Staff[]>([])
  const [staffId, setStaffId] = useState('')
  const [commission, setCommission] = useState('')
  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useModalA11y(open, close)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const sb = createClient()
    Promise.all([
      sb.from('customers').select('credit_days, credit_limit').eq('id', customerId).single(),
      sb.from('customer_notes').select('*').eq('customer_id', customerId).eq('is_opening', true).eq('status', 'Active').maybeSingle(),
      sb.from('customers').select('assigned_staff_id, commission_pct').eq('id', customerId).single(),
      fetchStaff(businessId),
    ]).then(([c, n, m, st]) => {
      if (cancelled) return
      const mr = m.data as { assigned_staff_id: string | null; commission_pct: number | null } | null
      setStaffReady(!m.error && !st.error)
      setStaffList(st.data.filter(s => s.is_active || s.id === mr?.assigned_staff_id))
      setStaffId(mr?.assigned_staff_id ?? '')
      setCommission(mr?.commission_pct != null ? String(Number(mr.commission_pct)) : '')
      const cust = c.data as { credit_days: number | null; credit_limit: number | null } | null
      setDays(cust?.credit_days != null ? String(cust.credit_days) : '')
      setLimit(cust?.credit_limit != null ? String(Number(cust.credit_limit)) : '')
      const note = n.data as CustomerNote | null
      const amt = note ? Number(note.amount) : 0
      setOpening(amt ? String(amt) : '')
      setOpeningSide(note?.note_type === 'credit' ? 'cr' : 'dr')
      setAsOf(note?.note_date ?? fyStart())
      setInitialOpening(note ? (note.note_type === 'credit' ? -amt : amt) : 0)
      setErrors({})
    })
    return () => { cancelled = true }
  }, [open, customerId, businessId])

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    const e: Record<string, string> = {}
    const d = days.trim() === '' ? null : Number(days)
    const l = limit.trim() === '' ? null : Number(limit)
    const o = opening.trim() === '' ? 0 : Number(opening)
    if (d != null && (!Number.isInteger(d) || d < 0 || d > 365)) e.days = 'Enter whole days from 0 to 365, or leave empty for the default.'
    if (l != null && (!(l >= 0) || Number.isNaN(l))) e.limit = 'Enter ₹0 or more, or leave empty for no limit.'
    if (Number.isNaN(o) || o < 0) e.opening = 'Enter ₹0 or more.'
    if (o > 0 && !asOf) e.asOf = 'Enter the date of the opening balance.'
    const cp = commission.trim() === '' ? null : Number(commission)
    if (cp != null && (Number.isNaN(cp) || cp < 0 || cp > 100)) e.commission = 'Enter 0 to 100%, or leave empty to use the MR’s rate.'
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    setSaving(true)
    const sb = createClient()
    const { error } = await sb.from('customers').update({
      credit_days: d, credit_limit: l,
      ...(staffReady ? { assigned_staff_id: staffId || null, commission_pct: cp } : {}),
    }).eq('id', customerId)
    if (error) { setSaving(false); toast.error(error.message.includes('credit_') ? 'Accounts aren’t set up yet. Run the accounts database update first.' : error.message); return }
    const signed = openingSide === 'cr' ? -o : o
    if (signed !== initialOpening || (o > 0)) {
      const res = await setOpeningBalance(customerId, signed, asOf)
      if (res.error !== undefined) { setSaving(false); toast.error(res.error); return }
    }
    setSaving(false)
    toast.success('Credit terms saved.')
    onSaved()
    onClose()
  }

  return (
    <FormPopup open={open} onClose={close} title="Credit terms and MR" subtitle={customerName} icon={<Scale size={20} />} width={620}
      formId="credit-terms-form" submitLabel="Save Terms" submittingLabel="Saving…" loading={saving}
      footerNote={balance ? `Current balance ${money(Math.abs(balance.balance))} ${balance.balance >= 0 ? 'Dr' : 'Cr'}` : undefined}>
      <form id="credit-terms-form" noValidate onSubmit={submit} className="grid gap-5">
        <FormSection title="Credit">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Credit days" error={errors.days} hint="Bills become overdue after this. Empty uses your default.">
              <TextInput type="number" inputMode="numeric" min="0" max="365" value={days} onChange={e => setDays(e.target.value)} placeholder="e.g. 30" hasError={!!errors.days} />
            </Field>
            <Field label="Credit limit" error={errors.limit} hint="You’ll get a warning before an order goes over it.">
              <div className="relative">
                <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>₹</span>
                <TextInput type="number" inputMode="decimal" min="0" value={limit} onChange={e => setLimit(e.target.value)} placeholder="No limit" hasError={!!errors.limit} style={{ paddingLeft: 28 }} />
              </div>
            </Field>
          </div>
        </FormSection>
        {staffReady && (
          <FormSection title="Medical representative">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="MR" hint={staffList.length ? 'Their bills and collections count towards this MR’s commission.' : 'Add your MRs on the Staff & Commission page first.'}>
                <SelectInput value={staffId} onChange={e => setStaffId(e.target.value)} disabled={!staffList.length}>
                  <option value="">No MR</option>
                  {staffList.map(s => <option key={s.id} value={s.id}>{s.name} ({s.commission_pct}%)</option>)}
                </SelectInput>
              </Field>
              <Field label="Commission for this customer" error={errors.commission} hint="Leave empty to use the MR’s own rate.">
                <div className="relative">
                  <TextInput type="number" inputMode="decimal" min="0" max="100" step="0.01" value={commission} onChange={e => setCommission(e.target.value)}
                    placeholder={staffList.find(s => s.id === staffId) ? `${staffList.find(s => s.id === staffId)!.commission_pct}` : 'e.g. 2'} hasError={!!errors.commission} disabled={!staffId} style={{ paddingRight: 32 }} />
                  <span aria-hidden="true" className="absolute right-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>%</span>
                </div>
              </Field>
            </div>
          </FormSection>
        )}
        <FormSection title="Opening balance">
          <p className="mb-3 text-[13px]" style={{ color: 'var(--text-muted)' }}>What this customer owed you (or had paid in advance) on the day you started using MedFlow.</p>
          <div className="grid gap-3.5 sm:grid-cols-[1fr_auto_1fr] items-start">
            <Field label="Amount" error={errors.opening}>
              <div className="relative">
                <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>₹</span>
                <TextInput type="number" inputMode="decimal" min="0" value={opening} onChange={e => setOpening(e.target.value)} placeholder="0" hasError={!!errors.opening} style={{ paddingLeft: 28 }} />
              </div>
            </Field>
            <Field label="Type">
              <div role="radiogroup" aria-label="Opening balance type" className="flex rounded-xl overflow-hidden" style={{ border: '1px solid var(--border-color)', height: 40 }}>
                {(['dr', 'cr'] as const).map(s => (
                  <button key={s} type="button" role="radio" aria-checked={openingSide === s} onClick={() => setOpeningSide(s)}
                    className="px-3 text-[13px] font-semibold whitespace-nowrap"
                    style={{ background: openingSide === s ? 'var(--teal-500)' : 'var(--bg-card)', color: openingSide === s ? '#fff' : 'var(--text-secondary)' }}>
                    {s === 'dr' ? 'They owe (Dr)' : 'Advance (Cr)'}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="As on" error={errors.asOf}>
              <TextInput type="date" value={asOf} max={todayIso()} onChange={e => setAsOf(e.target.value)} hasError={!!errors.asOf} />
            </Field>
          </div>
        </FormSection>
      </form>
    </FormPopup>
  )
}

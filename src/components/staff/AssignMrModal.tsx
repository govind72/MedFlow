'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { UserRoundCheck } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useModalA11y } from '@/hooks/useModalA11y'
import { type Staff, fetchStaff, staffError } from '@/lib/staff'

/** Appoint (or change) the MR who looks after one customer, and their rate here. */
export function AssignMrModal({ open, onClose, customerId, customerName, onSaved }: {
  open: boolean; onClose: () => void; customerId: string; customerName: string; onSaved: () => void
}) {
  const { businessId } = useBusinessContext()
  const [staffList, setStaffList] = useState<Staff[]>([])
  const [staffId, setStaffId] = useState('')
  const [initialStaffId, setInitialStaffId] = useState('')
  const [rate, setRate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useModalA11y(open, close)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    Promise.all([
      fetchStaff(businessId),
      createClient().from('customers').select('assigned_staff_id, commission_pct').eq('id', customerId).single(),
    ]).then(([st, c]) => {
      if (cancelled) return
      const row = c.data as { assigned_staff_id: string | null; commission_pct: number | null } | null
      setLoadError(st.error)
      setStaffList(st.data.filter(s => s.is_active || s.id === row?.assigned_staff_id))
      setStaffId(row?.assigned_staff_id ?? '')
      setInitialStaffId(row?.assigned_staff_id ?? '')
      setRate(row?.commission_pct != null ? String(Number(row.commission_pct)) : '')
      setError(null)
    })
    return () => { cancelled = true }
  }, [open, businessId, customerId])

  const picked = staffList.find(s => s.id === staffId) ?? null

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    const r = rate.trim() === '' ? null : Number(rate)
    if (r != null && (Number.isNaN(r) || r < 0 || r > 100)) { setError('Enter 0 to 100%, or leave empty to use the MR’s usual rate.'); return }
    setSaving(true)
    const { error: err } = await createClient().from('customers')
      .update({ assigned_staff_id: staffId || null, commission_pct: staffId ? r : null }).eq('id', customerId)
    setSaving(false)
    if (err) { toast.error(staffError(err.message)); return }
    toast.success(staffId ? `${picked?.name ?? 'MR'} now looks after ${customerName}.` : `MR removed from ${customerName}.`)
    onSaved()
    onClose()
  }

  return (
    <FormPopup open={open} onClose={close} title={initialStaffId ? 'Change MR' : 'Assign MR'} subtitle={customerName} icon={<UserRoundCheck size={20} />} width={560}
      formId="assign-mr-form" submitLabel={staffId ? 'Save MR' : initialStaffId ? 'Remove MR' : 'Save'} submittingLabel="Saving…" loading={saving}
      footerNote={staffId !== initialStaffId && staffId ? 'Unpaid older bills without an MR move to this MR too.' : undefined}>
      <form id="assign-mr-form" noValidate onSubmit={submit} className="grid gap-4">
        {loadError && <p role="alert" className="rounded-xl px-3.5 py-2.5 text-[13px]" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{loadError}</p>}
        <Field label="MR" hint={staffList.length ? undefined : 'Add your MRs on the Staff & Commission page first.'}>
          <SelectInput value={staffId} onChange={e => setStaffId(e.target.value)} disabled={!staffList.length} autoFocus>
            <option value="">No MR</option>
            {staffList.map(s => <option key={s.id} value={s.id}>{s.name}, {s.role} ({s.commission_pct}%)</option>)}
          </SelectInput>
        </Field>
        <Field label="Commission for this customer" error={error ?? undefined} hint={picked ? `Leave empty to use ${picked.name}’s usual ${picked.commission_pct}%.` : 'Pick an MR first.'}>
          <div className="relative max-w-[220px]">
            <TextInput type="number" inputMode="decimal" min="0" max="100" step="0.01" value={rate} onChange={e => { setRate(e.target.value); setError(null) }}
              placeholder={picked ? String(picked.commission_pct) : 'e.g. 2'} disabled={!staffId} hasError={!!error} style={{ paddingRight: 32 }} />
            <span aria-hidden="true" className="absolute right-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>%</span>
          </div>
        </Field>
      </form>
    </FormPopup>
  )
}

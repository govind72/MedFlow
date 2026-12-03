'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { UserRound } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, FormSection, CheckCard } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useModalA11y } from '@/hooks/useModalA11y'
import { type Staff, STAFF_ROLES, staffError } from '@/lib/staff'

/** Add or edit a staff member (MR, salesman) and their default commission. */
export function StaffModal({ open, onClose, staff, onSaved }: { open: boolean; onClose: () => void; staff: Staff | null; onSaved: () => void }) {
  const { businessId } = useBusinessContext()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<string>('MR')
  const [pct, setPct] = useState('')
  const [active, setActive] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useModalA11y(open, close)

  useEffect(() => {
    if (!open) return
    Promise.resolve().then(() => {
      setName(staff?.name ?? '')
      setPhone(staff?.phone ?? '')
      setRole(staff?.role ?? 'MR')
      setPct(staff ? String(staff.commission_pct) : '')
      setActive(staff?.is_active ?? true)
      setErrors({})
    })
  }, [open, staff])

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    const e: Record<string, string> = {}
    const p = pct.trim() === '' ? 0 : Number(pct)
    if (!name.trim()) e.name = 'Enter the staff member’s name.'
    if (phone.trim() && !/^\+?[0-9 ]{10,14}$/.test(phone.trim())) e.phone = 'Enter a 10-digit mobile number.'
    if (Number.isNaN(p) || p < 0 || p > 100) e.pct = 'Enter a commission from 0 to 100%.'
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    const row = { name: name.trim(), phone: phone.trim() || null, role, commission_pct: p, is_active: active, updated_at: new Date().toISOString() }
    const sb = createClient()
    const { error } = staff
      ? await sb.from('staff').update(row).eq('id', staff.id)
      : await sb.from('staff').insert({ ...row, business_id: businessId })
    setSaving(false)
    if (error) {
      const msg = staffError(error.message)
      if (msg.includes('already exists')) setErrors({ name: msg })
      else toast.error(msg)
      return
    }
    toast.success(staff ? `${row.name} updated.` : `${row.name} added.`)
    onSaved()
    onClose()
  }

  return (
    <FormPopup open={open} onClose={close} title={staff ? 'Edit staff member' : 'Add staff member'} subtitle="MRs and salesmen who look after customers"
      icon={<UserRound size={20} />} width={600} formId="staff-form" submitLabel={staff ? 'Save Changes' : 'Add Staff'} submittingLabel="Saving…" loading={saving}
      footerNote="Commission is worked out on money collected from their customers.">
      <form id="staff-form" noValidate onSubmit={submit} className="grid gap-5">
        <FormSection title="Details">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Name" required error={errors.name}>
              <TextInput value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Suresh Kumar" hasError={!!errors.name} autoFocus />
            </Field>
            <Field label="Mobile" error={errors.phone}>
              <TextInput type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="10-digit mobile" hasError={!!errors.phone} />
            </Field>
            <Field label="Role">
              <SelectInput value={role} onChange={e => setRole(e.target.value)}>
                {STAFF_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
              </SelectInput>
            </Field>
            <Field label="Commission" error={errors.pct} hint="On collections. You can set a different rate for a customer.">
              <div className="relative">
                <TextInput type="number" inputMode="decimal" min="0" max="100" step="0.01" value={pct} onChange={e => setPct(e.target.value)} placeholder="e.g. 2" hasError={!!errors.pct} style={{ paddingRight: 32 }} />
                <span aria-hidden="true" className="absolute right-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>%</span>
              </div>
            </Field>
          </div>
        </FormSection>
        {staff && (
          <CheckCard checked={active} onChange={setActive} title="Active" sub="Inactive staff can’t be given new customers. Their past commission stays." />
        )}
      </form>
    </FormPopup>
  )
}

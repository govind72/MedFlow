'use client'

import { useEffect, useMemo, useState } from 'react'
import { useForm, Controller, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { UserPlus, UserPen, ShieldCheck, AlertTriangle } from 'lucide-react'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { type Staff, fetchStaff } from '@/lib/staff'
import { useLookups } from '@/contexts/LookupsContext'
import type { Customer } from '@/lib/types/database'
import { useModalA11y } from '@/hooks/useModalA11y'
import { FormPopup, Field, TextInput, TextArea, SelectInput, FormSection, ChoicePills } from '@/components/ui/form-popup'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { INDIAN_STATES } from '@/lib/data/indianStates'
import { customerTypeIcon } from './customerTypeIcons'

// ── Schema ────────────────────────────────────────────────────────────────────
const GSTIN = /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3}$/

const CustomerFormSchema = z.object({
  customer_type: z.string().min(1, 'Choose what kind of customer this is.'),
  business_name: z.string().trim().min(2, 'Enter the business name.').max(150, 'Keep the name under 150 characters.'),
  incharge: z.string().trim().min(2, 'Enter the owner or manager’s name.').max(100),
  contact_person: z.string().trim().min(2, 'Enter who you speak to for orders.').max(100),
  mobile: z.string().regex(/^\d{10}$/, 'Enter a 10-digit mobile number.'),
  other_mobile: z.string().regex(/^(\d{10})?$/, 'Enter a 10-digit number, or leave it empty.'),
  whatsapp_number: z.string().regex(/^(\d{10})?$/, 'Enter a 10-digit WhatsApp number, or leave it empty.'),
  email: z.string().trim().email('Enter a valid email, like name@pharmacy.in.').or(z.literal('')),
  gst_number: z.string().trim().toUpperCase().refine((v) => v === '' || GSTIN.test(v), 'GSTIN is 15 characters, like 27ABCDE1234F1Z5.'),
  drug_license_no: z.string().trim().toUpperCase(),
  state: z.string().trim().min(2, 'Choose the state.'),
  district: z.string().trim().min(2, 'Enter the district.'),
  city: z.string().trim().min(2, 'Enter the city or town.'),
  pincode: z.string().regex(/^\d{6}$/, 'Enter the 6-digit pincode.'),
  full_address: z.string().trim().min(5, 'Enter the shop or building address.').max(300),
  status: z.enum(['Active', 'Inactive']),
  /** The MR who looks after this customer; '' = none. */
  assigned_staff_id: z.string(),
})

type FormValues = z.infer<typeof CustomerFormSchema>
export type CustomerFormData = FormValues

/** Form values → row for the customers table (empty optional fields saved as null). */
export function customerPayload(data: CustomerFormData) {
  return {
    ...data,
    other_mobile: data.other_mobile || null,
    whatsapp_number: data.whatsapp_number || null,
    email: data.email || null,
    gst_number: data.gst_number || null,
    drug_license_no: data.drug_license_no || null,
    assigned_staff_id: data.assigned_staff_id || null,
  }
}

// ── Props ─────────────────────────────────────────────────────────────────────
interface AddEditCustomerModalProps {
  open: boolean
  onClose: () => void
  onSave: (data: CustomerFormData) => Promise<void>
  customer?: Customer | null
  loading: boolean
  /** Other customers, to warn when a mobile number or GSTIN is already in use. */
  existingCustomers?: Customer[]
}

const EMPTY_DEFAULTS: FormValues = {
  customer_type: 'Pharmacy',
  business_name: '',
  incharge: '',
  contact_person: '',
  mobile: '',
  other_mobile: '',
  whatsapp_number: '',
  email: '',
  gst_number: '',
  drug_license_no: '',
  state: '',
  district: '',
  city: '',
  pincode: '',
  full_address: '',
  status: 'Active',
  assigned_staff_id: '',
}

function toValues(c: Customer): FormValues {
  return {
    customer_type: c.customer_type,
    business_name: c.business_name,
    incharge: c.incharge ?? '',
    contact_person: c.contact_person ?? '',
    mobile: c.mobile,
    other_mobile: c.other_mobile ?? '',
    whatsapp_number: (c.whatsapp_number ?? '').replace(/^\+?91(?=\d{10}$)/, ''),
    email: c.email ?? '',
    gst_number: c.gst_number ?? '',
    drug_license_no: c.drug_license_no ?? '',
    state: c.state ?? '',
    district: c.district ?? '',
    city: c.city ?? '',
    pincode: c.pincode ?? '',
    full_address: c.full_address ?? '',
    status: c.status,
    assigned_staff_id: c.assigned_staff_id ?? '',
  }
}

export function AddEditCustomerModal({ open, onClose, onSave, customer, loading, existingCustomers }: AddEditCustomerModalProps) {
  const isEdit = !!customer
  // MRs to pick from (owners and admins choose; others keep what's saved).
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const [staffList, setStaffList] = useState<Staff[]>([])
  useEffect(() => {
    if (!open || !isAdmin) return
    let cancelled = false
    fetchStaff(businessId).then(r => { if (!cancelled) setStaffList(r.data.filter(s => s.is_active || s.id === customer?.assigned_staff_id)) })
    return () => { cancelled = true }
  }, [open, isAdmin, businessId, customer?.assigned_staff_id])
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const { activeCustomerTypes, getCustomerType } = useLookups()
  // Active types, plus the customer's own type if it has been switched off.
  const typeOptions = [
    ...activeCustomerTypes.map((t) => t.code),
    ...(customer && !activeCustomerTypes.some((t) => t.code === customer.customer_type) ? [customer.customer_type] : []),
  ]

  const { register, handleSubmit, control, reset, formState: { errors, isDirty } } = useForm<FormValues>({
    resolver: zodResolver(CustomerFormSchema),
    defaultValues: EMPTY_DEFAULTS,
  })

  useEffect(() => {
    reset(customer ? toValues(customer) : { ...EMPTY_DEFAULTS, customer_type: activeCustomerTypes[0]?.code ?? 'Pharmacy' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer, reset, open])

  /** Ask before throwing away typed changes. */
  function requestClose() {
    if (loading) return
    if (isDirty) setConfirmDiscard(true)
    else onClose()
  }
  useModalA11y(open && !confirmDiscard, requestClose)

  // Soft duplicate warnings (not blocking: two branches can share a number).
  const [mobile, gst] = useWatch({ control, name: ['mobile', 'gst_number'] })
  const others = useMemo(() => (existingCustomers ?? []).filter((c) => c.id !== customer?.id), [existingCustomers, customer])
  const mobileTwin = mobile?.length === 10 ? others.find((c) => c.mobile === mobile || c.other_mobile === mobile) : undefined
  const gstTwin = gst && gst.length >= 15 ? others.find((c) => (c.gst_number ?? '').toUpperCase() === gst.toUpperCase()) : undefined

  const digitsOnly = (e: React.FormEvent<HTMLInputElement>) => {
    e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '')
  }
  const upper = (e: React.FormEvent<HTMLInputElement>) => {
    const el = e.currentTarget
    const pos = el.selectionStart
    el.value = el.value.toUpperCase()
    if (pos != null) el.setSelectionRange(pos, pos)
  }

  return (
    <>
      <FormPopup
        open={open}
        onClose={requestClose}
        title={isEdit ? 'Edit customer' : 'Add customer'}
        subtitle={isEdit ? customer?.business_name : 'A pharmacy, hospital or clinic you supply to'}
        icon={isEdit ? <UserPen size={20} aria-hidden="true" /> : <UserPlus size={20} aria-hidden="true" />}
        width={980}
        formId="customer-form"
        submitLabel={isEdit ? 'Save Changes' : 'Add Customer'}
        submittingLabel="Saving…"
        submitIcon={isEdit ? undefined : <UserPlus size={15} aria-hidden="true" />}
        loading={loading}
        footerNote={<>Fields marked <span style={{ color: 'var(--danger)' }}>*</span> are required</>}
      >
        <form id="customer-form" noValidate onSubmit={handleSubmit(onSave)} className="grid gap-5">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <span id="customer-type-label" className="block mb-2 text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Customer type <span style={{ color: 'var(--danger)' }}>*</span>
              </span>
              <Controller name="customer_type" control={control} render={({ field }) => (
                <ChoicePills
                  label="Customer type"
                  value={field.value}
                  onChange={field.onChange}
                  options={typeOptions.map((type) => {
                    const cfg = getCustomerType(type)
                    const Icon = customerTypeIcon(type)
                    return { value: type, label: cfg.label, color: cfg.dot, bg: cfg.bg, text: cfg.text, icon: <Icon size={14} aria-hidden="true" /> }
                  })}
                />
              )} />
              {errors.customer_type && <span role="alert" className="block mt-1 text-[12px]" style={{ color: 'var(--danger)' }}>{errors.customer_type.message}</span>}
            </div>
            {isEdit && (
              <div>
                <span className="block mb-2 text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>Status</span>
                <Controller name="status" control={control} render={({ field }) => (
                  <ChoicePills
                    label="Status"
                    value={field.value}
                    onChange={field.onChange}
                    options={[
                      { value: 'Active', label: 'Active', color: 'var(--success)', bg: 'var(--success-bg)', text: 'var(--success-text)' },
                      { value: 'Inactive', label: 'Inactive', color: 'var(--text-muted)', bg: 'var(--bg-subtle)', text: 'var(--text-secondary)' },
                    ]}
                  />
                )} />
              </div>
            )}
          </div>

          <div className="grid gap-x-8 gap-y-6 md:grid-cols-2" style={{ borderTop: '1px solid var(--border-color)', paddingTop: 18 }}>
            <FormSection title="Business and contact">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3">
                <Field label="Business name" required error={errors.business_name?.message} className="sm:col-span-2">
                  <TextInput {...register('business_name')} autoComplete="organization" placeholder="e.g. City Care Pharmacy" hasError={!!errors.business_name} />
                </Field>
                <Field label="Owner / incharge" required error={errors.incharge?.message}>
                  <TextInput {...register('incharge')} placeholder="e.g. Dr. Ramesh Gupta" hasError={!!errors.incharge} />
                </Field>
                <Field label="Contact person" required error={errors.contact_person?.message} hint="Who you call about orders">
                  <TextInput {...register('contact_person')} placeholder="e.g. Suresh (store manager)" hasError={!!errors.contact_person} />
                </Field>
                <Field
                  label="Mobile"
                  required
                  error={errors.mobile?.message}
                  hint={mobileTwin ? <span className="inline-flex items-center gap-1" style={{ color: 'var(--warning-text)' }}><AlertTriangle size={12} aria-hidden="true" />Also the number of {mobileTwin.business_name}</span> : undefined}
                >
                  <TextInput {...register('mobile')} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} onInput={digitsOnly} placeholder="10-digit mobile" hasError={!!errors.mobile} />
                </Field>
                <Field label="Other mobile" error={errors.other_mobile?.message}>
                  <TextInput {...register('other_mobile')} type="tel" inputMode="numeric" maxLength={10} onInput={digitsOnly} placeholder="Optional" hasError={!!errors.other_mobile} />
                </Field>
                <Field label="WhatsApp number" error={errors.whatsapp_number?.message} hint="Order messages go here. Leave empty to use the mobile.">
                  <TextInput {...register('whatsapp_number')} type="tel" inputMode="numeric" maxLength={10} onInput={digitsOnly} placeholder="10-digit WhatsApp number" hasError={!!errors.whatsapp_number} />
                </Field>
                <Field label="Email" error={errors.email?.message}>
                  <TextInput type="email" autoComplete="email" {...register('email')} placeholder="Optional, e.g. orders@citycare.in" hasError={!!errors.email} />
                </Field>
              </div>
            </FormSection>

            <FormSection title="Address">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3">
                <Field label="Shop / building address" required error={errors.full_address?.message} className="sm:col-span-2">
                  <TextArea rows={2} {...register('full_address')} placeholder="e.g. Shop 4, Gandhi Market, Near Bus Stand" hasError={!!errors.full_address} />
                </Field>
                <Field label="City / town" required error={errors.city?.message}>
                  <TextInput {...register('city')} autoComplete="address-level2" placeholder="e.g. Ludhiana" hasError={!!errors.city} />
                </Field>
                <Field label="District" required error={errors.district?.message}>
                  <TextInput {...register('district')} placeholder="e.g. Ludhiana" hasError={!!errors.district} />
                </Field>
                <Field label="State" required error={errors.state?.message}>
                  <TextInput {...register('state')} list="indian-states" autoComplete="address-level1" placeholder="Start typing, e.g. Punjab" hasError={!!errors.state} />
                  <datalist id="indian-states">
                    {INDIAN_STATES.map((s) => <option key={s} value={s} />)}
                  </datalist>
                </Field>
                <Field label="Pincode" required error={errors.pincode?.message}>
                  <TextInput {...register('pincode')} inputMode="numeric" autoComplete="postal-code" maxLength={6} onInput={digitsOnly} placeholder="6 digits" hasError={!!errors.pincode} />
                </Field>
              </div>
            </FormSection>
          </div>

          <FormSection title="Licences" className="pt-5" >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3 md:max-w-[calc(50%-16px)] md:grid-cols-1 lg:max-w-none lg:grid-cols-2">
              <Field
                label="GST number (GSTIN)"
                error={errors.gst_number?.message}
                hint={gstTwin ? <span className="inline-flex items-center gap-1" style={{ color: 'var(--warning-text)' }}><AlertTriangle size={12} aria-hidden="true" />Already saved for {gstTwin.business_name}</span> : 'Optional. 15 characters.'}
              >
                <TextInput {...register('gst_number')} onInput={upper} maxLength={15} placeholder="e.g. 03ABCDE1234F1Z5" className="font-mono" hasError={!!errors.gst_number} />
              </Field>
              <Field label="Drug licence no." error={errors.drug_license_no?.message} hint="Needed to supply Rx and Schedule H medicines">
                <TextInput {...register('drug_license_no')} onInput={upper} placeholder="e.g. PB-LDH-20B-12345" className="font-mono" />
              </Field>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              <ShieldCheck size={13} aria-hidden="true" style={{ color: 'var(--teal-500)' }} />
              Customers without a drug licence are flagged on their profile.
            </p>
          </FormSection>

          {isAdmin && (
            <FormSection title="Medical representative" className="pt-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3 md:max-w-[calc(50%-16px)] md:grid-cols-1 lg:max-w-none lg:grid-cols-2">
                <Field label="MR" hint={staffList.length ? 'Their bills and collections count towards this MR’s commission.' : 'Add your MRs on the Staff & Commission page first.'}>
                  <Controller name="assigned_staff_id" control={control} render={({ field }) => (
                    <SelectInput value={field.value} onChange={e => field.onChange(e.target.value)} onBlur={field.onBlur} disabled={!staffList.length}>
                      <option value="">No MR</option>
                      {staffList.map(s => <option key={s.id} value={s.id}>{s.name} ({s.commission_pct}%)</option>)}
                    </SelectInput>
                  )} />
                </Field>
              </div>
            </FormSection>
          )}
        </form>
      </FormPopup>

      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => { setConfirmDiscard(false); onClose() }}
        title="Discard your changes?"
        description={isEdit ? 'The edits you made to this customer will be lost.' : 'The details you typed for this new customer will be lost.'}
        confirmLabel="Discard"
        icon={<AlertTriangle size={20} />}
      />
    </>
  )
}

'use client'

import { useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { UserPlus, UserPen, Pill, Building2, Stethoscope, Heart, Warehouse, Shield, Users } from 'lucide-react'
import { useLookups } from '@/contexts/LookupsContext'
import type { Customer } from '@/lib/types/database'
import { useModalA11y } from '@/hooks/useModalA11y'
import { FormPopup, Field, TextInput, FormSection, ChoicePills } from '@/components/ui/form-popup'

// ── Schema ────────────────────────────────────────────────────────────────────
const CustomerFormSchema = z.object({
  customer_type: z.string().min(1, 'Choose a customer type'),
  business_name: z.string().min(2, 'Business name required').max(150),
  incharge: z.string().min(2, 'Incharge required').max(100),
  contact_person: z.string().min(2, 'Contact person required').max(100),
  mobile: z
    .string()
    .length(10, 'Must be exactly 10 digits')
    .regex(/^\d+$/, 'Numbers only'),
  other_mobile: z
    .string()
    .regex(/^\d*$/, 'Numbers only')
    .refine((v) => v === '' || v.length === 10, 'Must be 10 digits or empty')
    .optional()
    .or(z.literal('')),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  gst_number: z.string().optional().or(z.literal('')),
  drug_license_no: z.string().optional().or(z.literal('')),
  state: z.string().min(2, 'State required'),
  district: z.string().min(2, 'District required'),
  city: z.string().min(2, 'City required'),
  pincode: z
    .string()
    .length(6, '6-digit pincode required')
    .regex(/^\d+$/, '6-digit pincode'),
  full_address: z.string().min(5, 'Address required').max(300),
  status: z.enum(['Active', 'Inactive']),
})

type FormValues = z.infer<typeof CustomerFormSchema>
export type CustomerFormData = FormValues

// ── Icon map ──────────────────────────────────────────────────────────────────
const TYPE_ICONS: Record<string, typeof Users> = {
  Pharmacy: Pill,
  Hospital: Building2,
  Clinic: Stethoscope,
  Rehab: Heart,
  Wholesaler: Warehouse,
  'De-Addiction': Shield,
}

// ── Props ─────────────────────────────────────────────────────────────────────
interface AddEditCustomerModalProps {
  open: boolean
  onClose: () => void
  onSave: (data: CustomerFormData) => Promise<void>
  customer?: Customer | null
  loading: boolean
}

const EMPTY_DEFAULTS: FormValues = {
  customer_type: 'Pharmacy',
  business_name: '',
  incharge: '',
  contact_person: '',
  mobile: '',
  other_mobile: '',
  email: '',
  gst_number: '',
  drug_license_no: '',
  state: '',
  district: '',
  city: '',
  pincode: '',
  full_address: '',
  status: 'Active',
}

export function AddEditCustomerModal({
  open,
  onClose,
  onSave,
  customer,
  loading,
}: AddEditCustomerModalProps) {
  useModalA11y(open, onClose)
  const isEdit = !!customer
  const { activeCustomerTypes, getCustomerType } = useLookups()
  // Active types, plus the customer's own type if it has been switched off.
  const typeOptions = [
    ...activeCustomerTypes.map((t) => t.code),
    ...(customer && !activeCustomerTypes.some((t) => t.code === customer.customer_type) ? [customer.customer_type] : []),
  ]

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(CustomerFormSchema),
    defaultValues: EMPTY_DEFAULTS,
  })

  useEffect(() => {
    if (customer) {
      reset({
        customer_type: customer.customer_type,
        business_name: customer.business_name,
        incharge: customer.incharge ?? '',
        contact_person: customer.contact_person ?? '',
        mobile: customer.mobile,
        other_mobile: customer.other_mobile ?? '',
        email: customer.email ?? '',
        gst_number: customer.gst_number ?? '',
        drug_license_no: customer.drug_license_no ?? '',
        state: customer.state ?? '',
        district: customer.district ?? '',
        city: customer.city ?? '',
        pincode: customer.pincode ?? '',
        full_address: customer.full_address ?? '',
        status: customer.status,
      })
    } else {
      reset(EMPTY_DEFAULTS)
    }
  }, [customer, reset, open])

  const digitsOnly = (e: React.FormEvent<HTMLInputElement>) => {
    e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '')
  }

  return (
    <FormPopup
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit customer' : 'Add customer'}
      subtitle={isEdit ? customer?.business_name : 'Business, contact and licence details'}
      icon={isEdit ? <UserPen size={20} /> : <UserPlus size={20} />}
      width={980}
      formId="customer-form"
      submitLabel={isEdit ? 'Save changes' : 'Add customer'}
      submittingLabel="Saving…"
      loading={loading}
      footerNote="Fields marked * are required"
    >
      <form id="customer-form" noValidate onSubmit={handleSubmit(onSave)} className="grid gap-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <span className="block mb-2 text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>Customer type <span style={{ color: 'var(--danger)' }}>*</span></span>
            <Controller name="customer_type" control={control} render={({ field }) => (
              <ChoicePills
                label="Customer type"
                value={field.value}
                onChange={field.onChange}
                options={typeOptions.map((type) => {
                  const cfg = getCustomerType(type)
                  const Icon = TYPE_ICONS[type] ?? Users
                  return { value: type, label: cfg.label, color: cfg.dot, bg: cfg.bg, text: cfg.text, icon: <Icon size={14} aria-hidden="true" /> }
                })}
              />
            )} />
            {errors.customer_type && <span role="alert" className="block mt-1 text-[12px]" style={{ color: 'var(--danger)' }}>{errors.customer_type.message}</span>}
          </div>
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
        </div>

        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2" style={{ borderTop: '1px solid var(--border-color)', paddingTop: 18 }}>
          <FormSection title="Business and contact">
            <div className="grid grid-cols-2 gap-x-3 gap-y-3">
              <Field label="Business name" required error={errors.business_name?.message} className="col-span-2">
                <TextInput {...register('business_name')} placeholder="e.g. City Care Pharmacy" hasError={!!errors.business_name} />
              </Field>
              <Field label="Incharge" required error={errors.incharge?.message}>
                <TextInput {...register('incharge')} placeholder="Owner or manager" hasError={!!errors.incharge} />
              </Field>
              <Field label="Contact person" required error={errors.contact_person?.message}>
                <TextInput {...register('contact_person')} placeholder="Who we call" hasError={!!errors.contact_person} />
              </Field>
              <Field label="Mobile" required error={errors.mobile?.message}>
                <TextInput {...register('mobile')} inputMode="numeric" maxLength={10} onInput={digitsOnly} placeholder="10 digits" hasError={!!errors.mobile} />
              </Field>
              <Field label="Other mobile" error={errors.other_mobile?.message}>
                <TextInput {...register('other_mobile')} inputMode="numeric" maxLength={10} onInput={digitsOnly} placeholder="Optional" hasError={!!errors.other_mobile} />
              </Field>
              <Field label="Email" error={errors.email?.message} className="col-span-2">
                <TextInput type="email" {...register('email')} placeholder="Optional" hasError={!!errors.email} />
              </Field>
            </div>
          </FormSection>

          <FormSection title="Address and licences">
            <div className="grid grid-cols-2 gap-x-3 gap-y-3">
              <Field label="Full address" required error={errors.full_address?.message} className="col-span-2">
                <TextInput {...register('full_address')} placeholder="Shop number, street, area" hasError={!!errors.full_address} />
              </Field>
              <Field label="City" required error={errors.city?.message}>
                <TextInput {...register('city')} hasError={!!errors.city} />
              </Field>
              <Field label="District" required error={errors.district?.message}>
                <TextInput {...register('district')} hasError={!!errors.district} />
              </Field>
              <Field label="State" required error={errors.state?.message}>
                <TextInput {...register('state')} hasError={!!errors.state} />
              </Field>
              <Field label="Pincode" required error={errors.pincode?.message}>
                <TextInput {...register('pincode')} inputMode="numeric" maxLength={6} onInput={digitsOnly} placeholder="6 digits" hasError={!!errors.pincode} />
              </Field>
              <Field label="GST number">
                <TextInput {...register('gst_number')} placeholder="Optional" />
              </Field>
              <Field label="Drug licence no.">
                <TextInput {...register('drug_license_no')} placeholder="Optional" />
              </Field>
            </div>
          </FormSection>
        </div>
      </form>
    </FormPopup>
  )
}

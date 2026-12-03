'use client'

import { useEffect, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Pencil, Truck, Lock } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, FormSection, CheckCard } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import type { LogisticsCompany, LogisticsService, OrderManagement } from '@/lib/types/database'
import { useLookups } from '@/contexts/LookupsContext'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { BillCommission, type BillCommissionValue, DEFAULT_COMMISSION, commissionColumns, commissionError } from '@/components/staff/BillCommission'
import { CustomerTypeBadge } from '@/components/customers/CustomerTypeBadge'
import { StatusIcon } from '@/components/dashboard/StatusIcon'
import type { CustomerType } from '@/lib/utils/format'
import { useModalA11y } from '@/hooks/useModalA11y'

const EditOrderFormSchema = z.object({
  bill_number: z.string().optional().or(z.literal('')),
  order_date: z.string().min(1, 'Order date required'),
  total_amount: z.number({ error: 'Enter a valid amount' }).min(0.01, 'Amount required'),
  logistics_company_id: z.string().uuid().optional().or(z.literal('')),
  logistics_service_id: z.string().optional().or(z.literal('')),
  courier_details: z.string().optional().or(z.literal('')),
  order_form_received: z.boolean(),
  signed_bill_received: z.boolean(),
  delivered: z.boolean(),
})

export type EditOrderFormData = z.infer<typeof EditOrderFormSchema>
export type EditOrderSaveData = EditOrderFormData & { commission_type?: 'percent' | 'amount' | null; commission_value?: number | null }

interface EditOrderModalProps { open: boolean; onClose: () => void; onSave: (data: EditOrderSaveData) => Promise<void>; order: OrderManagement | null; loading: boolean }

const EMPTY: EditOrderFormData = { bill_number: '', order_date: '', total_amount: 0, logistics_company_id: '', logistics_service_id: '', courier_details: '', order_form_received: false, signed_bill_received: false, delivered: false }

const STEP_FIELDS = [
  { builtin: 'order_form', field: 'order_form_received' },
  { builtin: 'delivery', field: 'delivered' },
  { builtin: 'signed_bill', field: 'signed_bill_received' },
] as const

export function EditOrderModal({ open, onClose, onSave, order, loading }: EditOrderModalProps) {
  useModalA11y(open, onClose)
  const [logistics, setLogistics] = useState<LogisticsCompany[]>([])
  const [services, setServices] = useState<LogisticsService[]>([])
  const { businessId } = useBusinessContext()
  const { activeOrderSteps } = useLookups()
  const { register, handleSubmit, control, watch, reset, setValue, setError, formState: { errors } } = useForm<EditOrderFormData>({
    resolver: zodResolver(EditOrderFormSchema),
    defaultValues: EMPTY,
  })
  const logisticsId = watch('logistics_company_id')
  const total = watch('total_amount')
  const { userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const [commission, setCommission] = useState<BillCommissionValue>(DEFAULT_COMMISSION)
  const [commissionErr, setCommissionErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !order) return
    reset({
      bill_number: order.bill_number ?? '',
      order_date: order.order_date,
      total_amount: order.total_amount,
      logistics_company_id: order.logistics_company_id ?? '',
      logistics_service_id: order.logistics_service_id ?? '',
      courier_details: order.courier_details ?? '',
      order_form_received: order.order_form_received,
      signed_bill_received: order.signed_bill_received,
      delivered: order.delivered,
    })
    let cancelled = false
    const supabase = createClient()
    Promise.all([
      supabase.from('logistics_companies').select('id, name, is_active, created_at').order('sort_order').order('name'),
      supabase.from('logistics_services').select('*').eq('business_id', businessId).order('sort_order').order('name'),
    ]).then(([lR, sR]) => {
      if (cancelled) return
      // Keep the order's current partner and service in the list even if they were switched off since.
      setLogistics(((lR.data ?? []) as LogisticsCompany[]).filter(l => l.is_active || l.id === order.logistics_company_id))
      setServices(((sR.data ?? []) as LogisticsService[]).filter(sv => sv.is_active || sv.id === order.logistics_service_id))
    })
    return () => { cancelled = true }
  }, [open, order, reset, businessId])

  if (!open || !order) return null

  const partnerServices = services.filter(sv => sv.logistics_company_id === logisticsId)
  const builtinSteps = STEP_FIELDS
    .map(sf => ({ ...sf, step: activeOrderSteps.find(st => st.builtin === sf.builtin) }))
    .filter(sf => sf.step)
    .sort((a, b) => (a.step!.sort_order ?? 0) - (b.step!.sort_order ?? 0))
  const paymentStep = activeOrderSteps.find(st => st.builtin === 'payment')

  return (
    <FormPopup
      open={open}
      onClose={onClose}
      title="Edit order"
      subtitle={order.bill_number ? `Bill ${order.bill_number}` : 'No bill number yet'}
      icon={<Pencil size={20} />}
      width={800}
      formId="edit-order-form"
      submitLabel="Save changes"
      submitIcon={<Pencil size={15} />}
      loading={loading}
      footerNote="Payment is updated from the settlement screen"
    >
      <form id="edit-order-form" noValidate onSubmit={handleSubmit(data => {
        // Receipts and credit notes already cleared part of this bill; the total can't go below that.
        const settled = order ? Math.round((order.total_amount - order.balance_due) * 100) / 100 : 0
        if (data.total_amount < settled) {
          setError('total_amount', { message: `₹${settled.toLocaleString('en-IN')} is already received or credited on this bill. Enter at least that, or cancel the receipt first.` })
          return
        }
        const cErr = commissionError(commission, data.total_amount)
        setCommissionErr(cErr)
        if (cErr) return
        // Only owners and admins see the commission, so only they change it.
        return onSave({ ...(data as unknown as EditOrderFormData), ...(isAdmin ? commissionColumns(commission) : {}) })
      })}
        className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        <FormSection title="Bill">
          <div className="grid gap-3.5">
            <div className="flex items-center gap-2.5 rounded-xl px-3.5 py-3" style={{ background: 'var(--bg-subtle)' }}>
              <CustomerTypeBadge type={order.customer_type as CustomerType} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{order.customer_name}</p>
                {(order.customer_city || order.customer_state) && (
                  <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{[order.customer_city, order.customer_state].filter(Boolean).join(', ')}</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Bill number">
                <TextInput {...register('bill_number')} placeholder="e.g. BILL-990" />
              </Field>
              <Field label="Order date" required error={errors.order_date?.message}>
                <TextInput type="date" {...register('order_date')} hasError={!!errors.order_date} />
              </Field>
            </div>
            <Field label="Total amount" required error={errors.total_amount?.message}>
              <div className="relative">
                <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-semibold" style={{ color: 'var(--text-muted)' }}>₹</span>
                <TextInput type="number" step="0.01" min="0.01" placeholder="0.00" hasError={!!errors.total_amount}
                  className="text-lg font-semibold" style={{ paddingLeft: 30 }}
                  {...register('total_amount', { valueAsNumber: true })} />
              </div>
            </Field>
          </div>
        </FormSection>

        <div className="grid gap-5 content-start">
          <FormSection title="Delivery">
            <div className="grid gap-3.5">
              <Field label="Delivery partner">
                <Controller name="logistics_company_id" control={control} render={({ field }) => (
                  <SelectInput value={field.value ?? ''} onChange={e => { field.onChange(e.target.value); setValue('logistics_service_id', ''); if (!e.target.value) setValue('courier_details', '') }}>
                    <option value="">Not shipped yet</option>
                    {logistics.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </SelectInput>
                )} />
              </Field>
              {partnerServices.length > 0 && (
                <Field label="Service">
                  <SelectInput {...register('logistics_service_id')}>
                    <option value="">Choose a service</option>
                    {partnerServices.map(sv => <option key={sv.id} value={sv.id}>{sv.name}</option>)}
                  </SelectInput>
                </Field>
              )}
              <Field label="Tracking / AWB number" hint={logisticsId ? undefined : 'Pick a delivery partner first'}>
                <div className="relative">
                  <Truck size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                  <TextInput {...register('courier_details')} placeholder="e.g. AWB-123456" disabled={!logisticsId} style={{ paddingLeft: 32 }} />
                </div>
              </Field>
            </div>
          </FormSection>

          <BillCommission key={order.order_id} customerId={order.customer_id} orderId={order.order_id} total={total} value={commission} onChange={v => { setCommission(v); setCommissionErr(null) }} error={commissionErr} />

          <FormSection title="Steps">
            <div className="grid gap-2.5">
              {builtinSteps.map(({ field: name, step }) => (
                <Controller key={name} name={name} control={control} render={({ field }) => (
                  <CheckCard checked={field.value} onChange={field.onChange} title={step!.name} sub={step!.description || undefined} />
                )} />
              ))}
              {paymentStep && (
                <div className="flex items-center gap-3 rounded-xl px-4 py-3" style={{ border: '1.5px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                  <StatusIcon value={order.bill_cleared} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>{paymentStep.name}</p>
                    <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Changes when you record a settlement</p>
                  </div>
                  <Lock size={14} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
                </div>
              )}
            </div>
          </FormSection>
        </div>
      </form>
    </FormPopup>
  )
}

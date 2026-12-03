'use client'

import { useState, useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ShoppingCart, Truck, AlertTriangle } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, FormSection, CheckCard } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import type { LogisticsCompany, LogisticsService } from '@/lib/types/database'
import { useLookups } from '@/contexts/LookupsContext'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { CustomerTypeBadge } from '@/components/customers/CustomerTypeBadge'
import type { CustomerType } from '@/lib/utils/format'
import { useModalA11y } from '@/hooks/useModalA11y'
import { type CustomerBalance, drCr, fetchCustomerBalance, money } from '@/lib/accounts'
import { BillCommission, type BillCommissionValue, DEFAULT_COMMISSION, commissionColumns, commissionError } from '@/components/staff/BillCommission'

const CreateOrderFormSchema = z.object({
  customer_id: z.string().uuid('Select a customer'),
  bill_number: z.string().optional().or(z.literal('')),
  order_date: z.string().min(1, 'Order date required'),
  total_amount: z.number({ error: 'Enter a valid amount' }).min(0.01, 'Amount must be greater than 0'),
  logistics_company_id: z.string().uuid().optional().or(z.literal('')),
  logistics_service_id: z.string().optional().or(z.literal('')),
  courier_details: z.string().optional().or(z.literal('')),
  order_form_received: z.boolean(),
  signed_bill_received: z.boolean(),
})

type FormValues = z.infer<typeof CreateOrderFormSchema>
export type CreateOrderFormData = FormValues & { commission_type?: 'percent' | 'amount' | null; commission_value?: number | null }

type CustomerOption = { id: string; business_name: string; city: string | null; state: string | null; customer_type: string }

interface CreateOrderModalProps { open: boolean; onClose: () => void; onSave: (data: CreateOrderFormData) => Promise<void>; loading: boolean; /** Pick this customer when the form opens (e.g. from a customer's profile). */ initialCustomerId?: string | null }

const EMPTY: CreateOrderFormData = { customer_id: '', bill_number: '', order_date: '', total_amount: 0, logistics_company_id: '', logistics_service_id: '', courier_details: '', order_form_received: false, signed_bill_received: false }

export function CreateOrderModal({ open, onClose, onSave, loading, initialCustomerId }: CreateOrderModalProps) {
  useModalA11y(open, onClose)
  const [customers, setCustomers] = useState<CustomerOption[]>([])
  const [logistics, setLogistics] = useState<LogisticsCompany[]>([])
  const [services, setServices] = useState<LogisticsService[]>([])
  const { businessId } = useBusinessContext()
  const { activeOrderSteps } = useLookups()
  const stepName = (key: string) => activeOrderSteps.find(st => st.builtin === key)?.name
  const [loadingData, setLoadingData] = useState(false)
  const [selectedCust, setSelectedCust] = useState<CustomerOption | null>(null)
  const [commission, setCommission] = useState<BillCommissionValue>(DEFAULT_COMMISSION)
  const [commissionErr, setCommissionErr] = useState<string | null>(null)
  const { register, handleSubmit, control, watch, reset, setValue, formState: { errors } } = useForm<FormValues>({ resolver: zodResolver(CreateOrderFormSchema), defaultValues: EMPTY })
  const logisticsId = watch('logistics_company_id')
  const amount = watch('total_amount')

  // The picked customer's account, for credit limit and overdue warnings.
  const [account, setAccount] = useState<CustomerBalance | null>(null)
  useEffect(() => {
    if (!selectedCust) { Promise.resolve().then(() => setAccount(null)); return }
    let cancelled = false
    fetchCustomerBalance(selectedCust.id).then(b => { if (!cancelled) setAccount(b) })
    return () => { cancelled = true }
  }, [selectedCust])
  const after = (account?.balance ?? 0) + (Number.isFinite(amount) ? amount : 0)
  const overLimit = account?.credit_limit != null && account.credit_limit > 0 && after > account.credit_limit

  useEffect(() => {
    if (!open) return
    reset({ ...EMPTY, order_date: new Date().toISOString().split('T')[0] })
    setSelectedCust(null)
    setCommission(DEFAULT_COMMISSION); setCommissionErr(null)
    let cancelled = false
    async function load() {
      setLoadingData(true)
      const supabase = createClient()
      const [cR, lR, sR] = await Promise.all([
        supabase.from('customers').select('id, business_name, city, state, customer_type').eq('business_id', businessId).eq('status', 'Active').order('business_name'),
        supabase.from('logistics_companies').select('id, name, is_active, created_at').eq('is_active', true).order('sort_order').order('name'),
        supabase.from('logistics_services').select('*').eq('business_id', businessId).eq('is_active', true).order('sort_order').order('name'),
      ])
      if (cancelled) return
      setServices((sR.data ?? []) as LogisticsService[])
      const list = (cR.data ?? []) as CustomerOption[]
      setCustomers(list)
      setLogistics((lR.data ?? []) as LogisticsCompany[])
      const pre = initialCustomerId ? list.find(c => c.id === initialCustomerId) : undefined
      if (pre) { setValue('customer_id', pre.id); setSelectedCust(pre) }
      setLoadingData(false)
    }
    load()
    return () => { cancelled = true }
  }, [open, reset, businessId, initialCustomerId, setValue])

  const partnerServices = services.filter(sv => sv.logistics_company_id === logisticsId)
  const formStep = stepName('order_form')
  const signedStep = stepName('signed_bill')

  return (
    <FormPopup
      open={open}
      onClose={onClose}
      title="New order"
      subtitle="Bill details, delivery and paperwork in one place"
      icon={<ShoppingCart size={20} />}
      width={800}
      formId="create-order-form"
      submitLabel="Create order"
      submittingLabel="Creating…"
      submitIcon={<ShoppingCart size={15} />}
      loading={loading}
      footerNote="Fields marked * are required"
    >
      <form id="create-order-form" noValidate onSubmit={handleSubmit(data => {
        const cErr = commissionError(commission, data.total_amount)
        setCommissionErr(cErr)
        if (cErr) return
        return onSave({ ...(data as unknown as CreateOrderFormData), ...commissionColumns(commission) })
      })}
        className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        <FormSection title="Bill">
          <div className="grid gap-3.5">
            <Field label="Customer" required error={errors.customer_id?.message}
              hint={selectedCust ? (
                <span className="inline-flex items-center gap-2">
                  <CustomerTypeBadge type={selectedCust.customer_type as CustomerType} size="sm" />
                  {[selectedCust.city, selectedCust.state].filter(Boolean).join(', ')}
                </span>
              ) : undefined}>
              <Controller name="customer_id" control={control} render={({ field }) => (
                <SelectInput hasError={!!errors.customer_id} value={field.value} onChange={e => { field.onChange(e.target.value); setSelectedCust(customers.find(c => c.id === e.target.value) ?? null) }}>
                  <option value="">{loadingData ? 'Loading customers…' : 'Select a customer'}</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.business_name}{c.city ? ` (${c.city})` : ''}</option>)}
                </SelectInput>
              )} />
            </Field>
            {account && (account.overdue > 0 || overLimit || account.balance !== 0) && (
              <div role={account.overdue > 0 || overLimit ? 'alert' : undefined} className="flex gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px]"
                style={{ background: account.overdue > 0 || overLimit ? 'var(--warning-bg)' : 'var(--bg-subtle)', color: account.overdue > 0 || overLimit ? 'var(--warning-text)' : 'var(--text-secondary)', border: '1px solid var(--border-color)' }}>
                {(account.overdue > 0 || overLimit) && <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />}
                <span>
                  Balance {drCr(account.balance)}
                  {account.overdue > 0 && <>, <strong>{money(account.overdue)} overdue</strong></>}
                  {account.credit_limit != null && account.credit_limit > 0 && <>. Credit limit {money(account.credit_limit)}{overLimit && <>; this order takes it to <strong>{money(after)}</strong></>}</>}.
                </span>
              </div>
            )}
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
          {(formStep || signedStep) && (
            <FormSection title="Already done">
              <div className="grid gap-2.5">
                {formStep && <Controller name="order_form_received" control={control} render={({ field }) => <CheckCard checked={field.value} onChange={field.onChange} title={formStep} sub="Tick if this step is already done" />} />}
                {signedStep && <Controller name="signed_bill_received" control={control} render={({ field }) => <CheckCard checked={field.value} onChange={field.onChange} title={signedStep} sub="Tick if this step is already done" />} />}
              </div>
            </FormSection>
          )}
          <BillCommission customerId={selectedCust?.id ?? null} total={amount} value={commission} onChange={v => { setCommission(v); setCommissionErr(null) }} error={commissionErr} />
        </div>
      </form>
    </FormPopup>
  )
}

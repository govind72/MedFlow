'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useForm, useWatch, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ShoppingCart, Pencil, Truck, AlertTriangle, Check, ChevronLeft, ChevronRight, Lock, ReceiptText, UserRound, BadgePercent } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, CheckCard } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import type { LogisticsCompany, LogisticsService, OrderManagement } from '@/lib/types/database'
import { useLookups } from '@/contexts/LookupsContext'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { CustomerTypeBadge } from '@/components/customers/CustomerTypeBadge'
import { StatusIcon } from '@/components/dashboard/StatusIcon'
import type { CustomerType } from '@/lib/utils/format'
import { useModalA11y } from '@/hooks/useModalA11y'
import { type CustomerBalance, drCr, fetchCustomerBalance, money, round2 } from '@/lib/accounts'
import { type BillCommissionValue, type CommissionMode, DEFAULT_COMMISSION, commissionColumns, commissionError } from '@/components/staff/BillCommission'
import { type Staff, fetchStaff } from '@/lib/staff'

// ── Form ──────────────────────────────────────────────────────────────────────

const Schema = z.object({
  customer_id: z.string().uuid('Select a customer'),
  bill_number: z.string().optional().or(z.literal('')),
  order_date: z.string().min(1, 'Enter the bill date'),
  total_amount: z.number({ error: 'Enter a valid amount' }).min(0.01, 'Enter an amount greater than ₹0'),
  order_form_received: z.boolean(),
  signed_bill_received: z.boolean(),
  logistics_company_id: z.string().uuid().optional().or(z.literal('')),
  logistics_service_id: z.string().optional().or(z.literal('')),
  courier_details: z.string().optional().or(z.literal('')),
  delivered: z.boolean(),
  staff_id: z.string().optional().or(z.literal('')),
})
type FormValues = z.infer<typeof Schema>

/** What the order form saves. staff_id and commission are only present for owners and admins. */
export type OrderFormData = Omit<FormValues, 'staff_id'> & {
  staff_id?: string | null
  commission_type?: 'percent' | 'amount' | null
  commission_value?: number | null
}

const EMPTY: FormValues = {
  customer_id: '', bill_number: '', order_date: '', total_amount: 0, order_form_received: false, signed_bill_received: false,
  logistics_company_id: '', logistics_service_id: '', courier_details: '', delivered: false, staff_id: '',
}

type StepId = 'bill' | 'tracking' | 'mr'
const BILL_FIELDS: (keyof FormValues)[] = ['customer_id', 'bill_number', 'order_date', 'total_amount']

type CustomerOption = { id: string; business_name: string; city: string | null; state: string | null; customer_type: string; assigned_staff_id?: string | null; commission_pct?: number | null }

// ── Step track at the top ─────────────────────────────────────────────────────

/** The three parts of an order as a track. Each shows what is filled in so far, and any part can be opened. */
function StepNav({ steps, current, onGo }: {
  steps: { id: StepId; title: string; summary: string; done: boolean; locked?: boolean; Icon: typeof Truck }[]
  current: StepId
  onGo: (id: StepId) => void
}) {
  return (
    <nav aria-label="Order steps" className="-mx-6 -mt-5 mb-5 px-6 pt-4 pb-3" style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => {
          const on = s.id === current
          return (
            <li key={s.id} className="min-w-0">
              <button type="button" onClick={() => onGo(s.id)} aria-current={on ? 'step' : undefined}
                className="group flex w-full min-w-0 items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                style={{ background: on ? 'var(--bg-card)' : 'transparent', boxShadow: on ? '0 1px 2px rgba(15,23,42,0.08)' : 'none', border: `1px solid ${on ? 'var(--border-color)' : 'transparent'}` }}>
                <span aria-hidden="true" className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold tabular-nums"
                  style={{ background: on ? 'var(--teal-500)' : s.done ? 'var(--teal-50)' : 'var(--bg-card)', color: on ? '#fff' : 'var(--teal-500)', border: on ? 'none' : '1px solid var(--border-color)' }}>
                  {s.locked ? <Lock size={13} /> : s.done && !on ? <Check size={14} strokeWidth={3} /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold" style={{ color: on ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{s.title}</span>
                  <span className="block truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>{s.summary}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function StepHeading({ Icon, title, sub }: { Icon: typeof Truck; title: string; sub: string }) {
  return (
    <div className="mb-4 flex items-start gap-2.5">
      <Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: 'var(--teal-500)' }} />
      <div>
        <h3 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h3>
        <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{sub}</p>
      </div>
    </div>
  )
}

function Notice({ tone = 'info', children }: { tone?: 'info' | 'warning'; children: ReactNode }) {
  const warn = tone === 'warning'
  return (
    <div role={warn ? 'alert' : 'note'} className="mb-4 flex gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px]"
      style={{ background: warn ? 'var(--warning-bg)' : 'var(--info-bg)', color: warn ? 'var(--warning-text)' : 'var(--info-text)', border: '1px solid var(--border-color)' }}>
      {warn ? <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" /> : <Lock size={15} aria-hidden="true" className="mt-0.5 shrink-0" />}
      <span>{children}</span>
    </div>
  )
}

// ── The form ──────────────────────────────────────────────────────────────────

/**
 * New order and edit order, as three steps: bill details, tracking details and
 * the MR (owners and admins). Every step can be opened again at any time.
 * A completed order opens on the MR step; only its MR and commission change.
 */
export function OrderFormModal({ open, mode, order, initialCustomerId, onClose, onSave, loading }: {
  open: boolean
  mode: 'create' | 'edit'
  /** The order being edited. */
  order?: OrderManagement | null
  /** New order: pick this customer when the form opens (e.g. from a customer's profile). */
  initialCustomerId?: string | null
  onClose: () => void
  onSave: (data: OrderFormData) => Promise<void>
  loading: boolean
}) {
  useModalA11y(open, onClose)
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const { activeOrderSteps } = useLookups()
  const stepName = (key: string) => activeOrderSteps.find(st => st.builtin === key)?.name
  const isEdit = mode === 'edit'
  const locked = isEdit && order?.order_status === 'Completed'

  const [customers, setCustomers] = useState<CustomerOption[]>([])
  const [logistics, setLogistics] = useState<LogisticsCompany[]>([])
  const [services, setServices] = useState<LogisticsService[]>([])
  const [staff, setStaff] = useState<Staff[]>([])
  const [loadingData, setLoadingData] = useState(false)
  const [custInfo, setCustInfo] = useState<CustomerOption | null>(null)
  const [commission, setCommission] = useState<BillCommissionValue>(DEFAULT_COMMISSION)
  const [commissionErr, setCommissionErr] = useState<string | null>(null)
  const [step, setStep] = useState<StepId>('bill')

  const { register, handleSubmit, control, reset, setValue, setError, trigger, formState: { errors } } = useForm<FormValues>({ resolver: zodResolver(Schema), defaultValues: EMPTY })
  const [customerId, logisticsId, amount, orderDate, billNo, awb, staffId] = useWatch({ control, name: ['customer_id', 'logistics_company_id', 'total_amount', 'order_date', 'bill_number', 'courier_details', 'staff_id'] })

  // ── Load lists and the order ───────────────────────────────────────────────
  useEffect(() => {
    if (!open) return
    if (isEdit && !order) return
    let cancelled = false
    const supabase = createClient()
    Promise.resolve().then(() => {
      setStep(locked ? (isAdmin ? 'mr' : 'bill') : 'bill')
      setCommission(DEFAULT_COMMISSION); setCommissionErr(null); setCustInfo(null)
      reset(order ? {
        customer_id: order.customer_id,
        bill_number: order.bill_number ?? '',
        order_date: order.order_date,
        total_amount: Number(order.total_amount),
        order_form_received: order.order_form_received,
        signed_bill_received: order.signed_bill_received,
        logistics_company_id: order.logistics_company_id ?? '',
        logistics_service_id: order.logistics_service_id ?? '',
        courier_details: order.courier_details ?? '',
        delivered: order.delivered,
        staff_id: order.staff_id ?? '',
      } : { ...EMPTY, order_date: new Date().toISOString().split('T')[0] })
      setLoadingData(true)
    })
    async function load() {
      const [cR, lR, sR, st, oR] = await Promise.all([
        isEdit
          ? supabase.from('customers').select('id, business_name, city, state, customer_type, assigned_staff_id, commission_pct').eq('id', order!.customer_id)
          : supabase.from('customers').select('id, business_name, city, state, customer_type, assigned_staff_id, commission_pct').eq('business_id', businessId).eq('status', 'Active').order('business_name'),
        supabase.from('logistics_companies').select('id, name, is_active, created_at').order('sort_order').order('name'),
        supabase.from('logistics_services').select('*').eq('business_id', businessId).order('sort_order').order('name'),
        isAdmin ? fetchStaff(businessId) : Promise.resolve({ data: [] as Staff[], error: null }),
        isEdit && isAdmin ? supabase.from('orders').select('commission_type, commission_value').eq('id', order!.order_id).single() : Promise.resolve({ data: null }),
      ])
      if (cancelled) return
      const list = (cR.data ?? []) as CustomerOption[]
      setCustomers(list)
      // Keep the order's own partner, service and MR in the lists even if they were switched off since.
      setLogistics(((lR.data ?? []) as LogisticsCompany[]).filter(l => l.is_active || l.id === order?.logistics_company_id))
      setServices(((sR.data ?? []) as LogisticsService[]).filter(sv => sv.is_active || sv.id === order?.logistics_service_id))
      setStaff(st.data.filter(s => s.is_active || s.id === order?.staff_id))
      const row = oR.data as { commission_type: 'percent' | 'amount' | null; commission_value: number | null } | null
      if (row?.commission_type) setCommission({ mode: row.commission_type, value: String(Number(row.commission_value)) })
      const pre = isEdit ? list[0] : initialCustomerId ? list.find(c => c.id === initialCustomerId) : undefined
      if (pre) {
        setCustInfo(pre)
        if (!isEdit) { setValue('customer_id', pre.id); setValue('staff_id', pre.assigned_staff_id ?? '') }
      }
      setLoadingData(false)
    }
    load()
    return () => { cancelled = true }
    // Reload only when the popup opens or the order changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order?.order_id, mode])

  // The customer's account, for credit limit and overdue warnings (new orders).
  const [account, setAccount] = useState<CustomerBalance | null>(null)
  useEffect(() => {
    if (isEdit || !customerId) { Promise.resolve().then(() => setAccount(null)); return }
    let cancelled = false
    fetchCustomerBalance(customerId).then(b => { if (!cancelled) setAccount(b) })
    return () => { cancelled = true }
  }, [customerId, isEdit])
  const amt = Number.isFinite(amount) ? amount : 0
  const after = (account?.balance ?? 0) + amt
  const overLimit = account?.credit_limit != null && account.credit_limit > 0 && after > account.credit_limit

  // ── Derived ────────────────────────────────────────────────────────────────
  const partner = logistics.find(l => l.id === logisticsId)
  const partnerServices = services.filter(sv => sv.logistics_company_id === logisticsId)
  const mr = staff.find(s => s.id === staffId) ?? null
  const usualMr = staff.find(s => s.id === custInfo?.assigned_staff_id) ?? null
  const rate = mr ? Number(custInfo?.commission_pct ?? mr.commission_pct) : 0
  const formStep = stepName('order_form')
  const signedStep = stepName('signed_bill')
  const deliveryStep = stepName('delivery')
  const paymentStep = stepName('payment')

  const steps = useMemo(() => {
    const out: { id: StepId; title: string; summary: string; done: boolean; locked?: boolean; Icon: typeof Truck }[] = [
      { id: 'bill', title: 'Bill details', Icon: ReceiptText, locked,
        summary: amt > 0 ? `${billNo || 'No bill no.'}, ${money(amt)}` : 'Customer, bill and amount', done: !!customerId && amt > 0 && !!orderDate },
      { id: 'tracking', title: 'Tracking details', Icon: Truck, locked,
        summary: partner ? `${partner.name}${awb ? `, ${awb}` : ''}` : 'Not shipped yet', done: !!partner },
    ]
    if (isAdmin) {
      const c = commissionColumns(commission)
      const cText = c.commission_type === 'amount' ? `${money(c.commission_value ?? 0)} fixed` : c.commission_type === 'percent' ? `${c.commission_value}%` : mr ? `${rate}%` : ''
      out.push({ id: 'mr', title: 'MR', Icon: UserRound, summary: mr ? `${mr.name}, ${cText}` : 'No MR on this bill', done: !!mr })
    }
    return out
  }, [amt, billNo, customerId, orderDate, partner, awb, isAdmin, commission, mr, rate, locked])

  const idx = steps.findIndex(s => s.id === step)
  const last = idx === steps.length - 1

  async function goTo(id: StepId) {
    // A new order checks the bill before moving on, so mistakes show where they are.
    if (!isEdit && step === 'bill' && id !== 'bill' && !(await trigger(BILL_FIELDS))) return
    setStep(id)
  }

  // ── Save ───────────────────────────────────────────────────────────────────
  const submit = handleSubmit(async data => {
    if (!isEdit && !last) { setStep(steps[idx + 1].id); return }
    if (isEdit && order && !locked) {
      // Receipts and credit notes already cleared part of this bill; the total can't go below that.
      const settled = round2(Number(order.total_amount) - Number(order.balance_due))
      if (data.total_amount < settled) {
        setError('total_amount', { message: `${money(settled)} is already received or credited on this bill. Enter at least that, or cancel the receipt first.` })
        setStep('bill')
        return
      }
    }
    if (isAdmin) {
      const cErr = mr ? commissionError(commission, data.total_amount) : null
      setCommissionErr(cErr)
      if (cErr) { setStep('mr'); return }
    }
    const { staff_id, ...rest } = data
    await onSave({
      ...rest,
      ...(isAdmin ? { staff_id: staff_id || null, ...(staff_id ? commissionColumns(commission) : { commission_type: null, commission_value: null }) } : {}),
    })
  }, errs => {
    if (BILL_FIELDS.some(f => errs[f])) setStep('bill')
  })

  if (!open || (isEdit && !order)) return null

  const title = isEdit ? (locked ? 'Edit completed order' : 'Edit order') : 'New order'
  const subtitle = isEdit
    ? `${order!.customer_name}${order!.bill_number ? `, bill ${order!.bill_number}` : ''}`
    : 'Bill details, then tracking, then the MR. You can come back to any step.'
  const submitLabel = isEdit ? 'Save changes' : last ? 'Create order' : 'Next'

  const modes: { id: CommissionMode; label: string }[] = [
    { id: 'default', label: `Usual (${rate}%)` },
    { id: 'percent', label: 'Percentage' },
    { id: 'amount', label: 'Fixed amount' },
  ]
  const cN = Number(commission.value)
  const cFull = commission.mode === 'amount' ? (Number.isFinite(cN) ? cN : 0)
    : commission.mode === 'percent' ? round2((amt * (Number.isFinite(cN) ? cN : 0)) / 100)
    : round2((amt * rate) / 100)

  return (
    <FormPopup
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={isEdit ? <Pencil size={20} /> : <ShoppingCart size={20} />}
      width={720}
      formId="order-form"
      submitLabel={submitLabel}
      submittingLabel={isEdit ? 'Saving…' : 'Creating…'}
      submitIcon={!isEdit && !last ? <ChevronRight size={15} /> : isEdit ? <Pencil size={15} /> : <ShoppingCart size={15} />}
      loading={loading}
      footerNote={locked ? 'Completed order: only the MR and commission can change' : isEdit ? 'Payment is updated from Record Receipt' : 'Fields marked * are required'}
      extraActions={idx > 0 ? (
        <button type="button" onClick={() => setStep(steps[idx - 1].id)} className="form-popup-cancel inline-flex items-center gap-1 rounded-lg px-3 py-2.5 text-sm font-medium">
          <ChevronLeft size={15} aria-hidden="true" />Back
        </button>
      ) : isEdit && !last ? (
        <button type="button" onClick={() => setStep(steps[idx + 1].id)} className="form-popup-cancel inline-flex items-center gap-1 rounded-lg px-3 py-2.5 text-sm font-medium">
          Next<ChevronRight size={15} aria-hidden="true" />
        </button>
      ) : null}
    >
      <form id="order-form" noValidate onSubmit={submit}>
        <StepNav steps={steps} current={step} onGo={goTo} />

        {/* 1. Bill details */}
        <fieldset hidden={step !== 'bill'} disabled={locked} className="min-w-0">
          <legend className="sr-only">Bill details</legend>
          <StepHeading Icon={ReceiptText} title="Bill details" sub="Who the bill is for, its number, date and amount" />
          {locked && <Notice>This order is completed, so its bill and tracking details are locked. You can still change the MR and commission.</Notice>}
          <div className="grid gap-3.5">
            {isEdit ? (
              <div className="flex items-center gap-2.5 rounded-xl px-3.5 py-3" style={{ background: 'var(--bg-subtle)' }}>
                <CustomerTypeBadge type={order!.customer_type as CustomerType} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{order!.customer_name}</p>
                  {(order!.customer_city || order!.customer_state) && (
                    <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{[order!.customer_city, order!.customer_state].filter(Boolean).join(', ')}</p>
                  )}
                </div>
              </div>
            ) : (
              <Field label="Customer" required error={errors.customer_id?.message}
                hint={custInfo ? (
                  <span className="inline-flex items-center gap-2">
                    <CustomerTypeBadge type={custInfo.customer_type as CustomerType} size="sm" />
                    {[custInfo.city, custInfo.state].filter(Boolean).join(', ')}
                  </span>
                ) : undefined}>
                <Controller name="customer_id" control={control} render={({ field }) => (
                  <SelectInput hasError={!!errors.customer_id} value={field.value} onChange={e => {
                    field.onChange(e.target.value)
                    const c = customers.find(x => x.id === e.target.value) ?? null
                    setCustInfo(c)
                    setValue('staff_id', c?.assigned_staff_id ?? '')
                    setCommission(DEFAULT_COMMISSION)
                  }}>
                    <option value="">{loadingData ? 'Loading customers…' : 'Select a customer'}</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.business_name}{c.city ? ` (${c.city})` : ''}</option>)}
                  </SelectInput>
                )} />
              </Field>
            )}
            {account && (account.overdue > 0 || overLimit || account.balance !== 0) && (
              <div role={account.overdue > 0 || overLimit ? 'alert' : undefined} className="flex gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px]"
                style={{ background: account.overdue > 0 || overLimit ? 'var(--warning-bg)' : 'var(--bg-subtle)', color: account.overdue > 0 || overLimit ? 'var(--warning-text)' : 'var(--text-secondary)', border: '1px solid var(--border-color)' }}>
                {(account.overdue > 0 || overLimit) && <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />}
                <span>
                  Balance {drCr(account.balance)}
                  {account.overdue > 0 && <>, <strong>{money(account.overdue)} overdue</strong></>}
                  {account.credit_limit != null && account.credit_limit > 0 && <>. Credit limit {money(account.credit_limit)}{overLimit && <>; this order takes it to <strong>{money(after)}</strong></>}</>}.
                </span>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Bill number">
                <TextInput {...register('bill_number')} placeholder="e.g. BILL-990" />
              </Field>
              <Field label="Bill date" required error={errors.order_date?.message}>
                <TextInput type="date" {...register('order_date')} hasError={!!errors.order_date} />
              </Field>
            </div>
            <Field label="Bill amount" required error={errors.total_amount?.message}
              hint={account && amt > 0 ? <>Customer balance after this bill: <strong>{drCr(after)}</strong></> : undefined}>
              <div className="relative">
                <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-semibold" style={{ color: 'var(--text-muted)' }}>₹</span>
                <TextInput type="number" step="0.01" min="0.01" inputMode="decimal" placeholder="0.00" hasError={!!errors.total_amount}
                  className="text-lg font-semibold" style={{ paddingLeft: 30, height: 48 }}
                  {...register('total_amount', { valueAsNumber: true })} />
              </div>
            </Field>
            {(formStep || signedStep) && (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {formStep && <Controller name="order_form_received" control={control} render={({ field }) => <CheckCard checked={field.value} onChange={field.onChange} title={formStep} sub={isEdit ? 'Received' : 'Already received'} />} />}
                {signedStep && <Controller name="signed_bill_received" control={control} render={({ field }) => <CheckCard checked={field.value} onChange={field.onChange} title={signedStep} sub={isEdit ? 'Received' : 'Already received'} />} />}
              </div>
            )}
          </div>
        </fieldset>

        {/* 2. Tracking details */}
        <fieldset hidden={step !== 'tracking'} disabled={locked} className="min-w-0">
          <legend className="sr-only">Tracking details</legend>
          <StepHeading Icon={Truck} title="Tracking details" sub="Who is delivering it and the tracking number. Fill this in now or once it ships." />
          {locked && <Notice>This order is completed, so its tracking details are locked.</Notice>}
          <div className="grid gap-3.5">
            <div className={`grid gap-3 ${partnerServices.length > 0 ? 'sm:grid-cols-2' : ''}`}>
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
            </div>
            <Field label="Tracking / AWB number" hint={logisticsId ? 'Goes into the WhatsApp message with the tracking link' : 'Pick a delivery partner first'}>
              <div className="relative">
                <Truck size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                <TextInput {...register('courier_details')} placeholder="e.g. AWB-123456" disabled={!logisticsId} style={{ paddingLeft: 32 }} />
              </div>
            </Field>
            {deliveryStep && (
              <Controller name="delivered" control={control} render={({ field }) => <CheckCard checked={field.value} onChange={field.onChange} title={deliveryStep} sub="Goods have reached the customer" />} />
            )}
            {isEdit && paymentStep && (
              <div className="flex items-center gap-3 rounded-xl px-4 py-3" style={{ border: '1.5px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                <StatusIcon value={order!.bill_cleared} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>{paymentStep}</p>
                  <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Changes when you record a receipt</p>
                </div>
                <Lock size={14} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
              </div>
            )}
          </div>
        </fieldset>

        {/* 3. MR, for owners and admins */}
        {isAdmin && (
          <fieldset hidden={step !== 'mr'} className="min-w-0">
            <legend className="sr-only">MR</legend>
            <StepHeading Icon={UserRound} title="MR and commission" sub="Who gets the commission on this bill. It is earned as the bill is collected." />
            <div className="grid gap-3.5">
              <Field label="MR for this bill"
                hint={usualMr ? (usualMr.id === staffId ? `${usualMr.name} looks after this customer` : `${usualMr.name} usually looks after this customer`) : customerId ? 'This customer has no MR. You can pick one for this bill.' : 'Pick a customer first'}>
                <Controller name="staff_id" control={control} render={({ field }) => (
                  <SelectInput value={field.value ?? ''} onChange={e => { field.onChange(e.target.value); if (!e.target.value) setCommission(DEFAULT_COMMISSION) }}>
                    <option value="">No MR</option>
                    {staff.map(s => <option key={s.id} value={s.id}>{s.name} ({s.commission_pct}%){s.is_active ? '' : ', inactive'}</option>)}
                  </SelectInput>
                )} />
              </Field>
              {mr ? (
                <>
                  <div>
                    <p className="mb-1 text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>Commission</p>
                    <div role="radiogroup" aria-label="Commission on this bill" className="flex w-fit flex-wrap overflow-hidden rounded-xl" style={{ border: '1px solid var(--border-color)' }}>
                      {modes.map(m => (
                        <button key={m.id} type="button" role="radio" aria-checked={commission.mode === m.id}
                          onClick={() => { setCommissionErr(null); setCommission({ mode: m.id, value: m.id === commission.mode ? commission.value : m.id === 'percent' ? String(rate) : '' }) }}
                          className="h-10 whitespace-nowrap px-3.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                          style={{ background: commission.mode === m.id ? 'var(--teal-500)' : 'var(--bg-card)', color: commission.mode === m.id ? '#fff' : 'var(--text-secondary)' }}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {commission.mode !== 'default' && (
                    <Field label={commission.mode === 'percent' ? 'Commission %' : 'Commission amount'} error={commissionErr ?? undefined}>
                      <div className="relative max-w-[220px]">
                        {commission.mode === 'amount' && <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>₹</span>}
                        <TextInput type="number" inputMode="decimal" min="0" step="0.01" max={commission.mode === 'percent' ? '100' : undefined}
                          value={commission.value} onChange={e => { setCommissionErr(null); setCommission({ ...commission, value: e.target.value }) }} hasError={!!commissionErr}
                          placeholder={commission.mode === 'percent' ? 'e.g. 3' : 'e.g. 500'}
                          style={commission.mode === 'amount' ? { paddingLeft: 28 } : { paddingRight: 32 }} />
                        {commission.mode === 'percent' && <span aria-hidden="true" className="absolute right-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>%</span>}
                      </div>
                    </Field>
                  )}
                  {amt > 0 && (
                    <p className="flex items-start gap-1.5 rounded-xl px-3.5 py-2.5 text-[13px]" style={{ background: 'var(--teal-50)', color: 'var(--teal-text)' }}>
                      <BadgePercent size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
                      <span><strong>{mr.name}</strong> earns {money(cFull)} once the full bill of {money(amt)} is collected{commission.mode === 'amount' && Number.isFinite(cN) ? ` (${round2((cN / amt) * 100)}% of the bill)` : ''}.</span>
                    </p>
                  )}
                </>
              ) : (
                <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>No commission is earned on this bill.</p>
              )}
            </div>
          </fieldset>
        )}
      </form>
    </FormPopup>
  )
}

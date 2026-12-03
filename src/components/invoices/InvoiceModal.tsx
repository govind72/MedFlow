'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { FileText, Plus, Trash2, AlertTriangle, Truck } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, FormSection } from '@/components/ui/form-popup'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useModalA11y } from '@/hooks/useModalA11y'
import { useBusinessProfile } from '@/components/accounts/PrintDocument'
import type { LogisticsCompany, LogisticsService } from '@/lib/types/database'
import { type CustomerBalance, GST_RATES, drCr, fetchCustomerBalance, money, todayIso } from '@/lib/accounts'
import { computeInvoice, createInvoice, expiryFromMonth, isInterstate } from '@/lib/invoice'

type CustomerOption = { id: string; business_name: string; city: string | null; state: string | null; gst_number: string | null }
type ProductOption = { id: string; product_name: string; salt: string | null; pack_size: string | null; hsn_code: string | null; gst_pct: number | null; selling_price: number; mrp: number }

interface Line { key: number; productId: string; query: string; batch: string; expiry: string; qty: string; free: string; rate: string; disc: string; gst: string }

let nextKey = 1
const blankLine = (): Line => ({ key: nextKey++, productId: '', query: '', batch: '', expiry: '', qty: '', free: '', rate: '', disc: '', gst: '' })
const productLabel = (p: ProductOption) => `${p.product_name}${p.pack_size ? ` · ${p.pack_size}` : ''}`
const n = (s: string) => (s.trim() === '' ? NaN : Number(s))

/** Columns a person types into, left to right. Enter moves along them. */
const CELLS = ['product', 'batch', 'expiry', 'qty', 'free', 'rate', 'disc', 'gst'] as const

/**
 * A GST tax invoice with medicine lines. Saves the bill and its lines in one
 * go; the bill total, CGST/SGST or IGST and round off come from the lines.
 */
export function InvoiceModal({ open, onClose, onSaved, initialCustomerId }: {
  open: boolean; onClose: () => void; onSaved: () => void; initialCustomerId?: string | null
}) {
  const { businessId } = useBusinessContext()
  const biz = useBusinessProfile()
  const [customers, setCustomers] = useState<CustomerOption[]>([])
  const [products, setProducts] = useState<ProductOption[]>([])
  const [logistics, setLogistics] = useState<LogisticsCompany[]>([])
  const [services, setServices] = useState<LogisticsService[]>([])
  const [special, setSpecial] = useState<Record<string, number>>({})
  const [account, setAccount] = useState<CustomerBalance | null>(null)
  const [loadingData, setLoadingData] = useState(false)

  const [customerId, setCustomerId] = useState('')
  const [date, setDate] = useState(todayIso())
  const [billNo, setBillNo] = useState('')
  const [partner, setPartner] = useState('')
  const [service, setService] = useState('')
  const [awb, setAwb] = useState('')
  const [lines, setLines] = useState<Line[]>([blankLine()])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const dirty = lines.some(l => l.productId) || !!billNo.trim()
  const requestClose = useCallback(() => {
    if (saving) return
    if (dirty) setConfirmDiscard(true)
    else onClose()
  }, [saving, dirty, onClose])
  useModalA11y(open && !confirmDiscard, requestClose)

  // Fresh form and lookups each time it opens.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    Promise.resolve().then(() => {
      setCustomerId(''); setDate(todayIso()); setBillNo(''); setPartner(''); setService(''); setAwb('')
      setLines([blankLine()]); setErrors({}); setSpecial({}); setAccount(null)
      setLoadingData(true)
    })
    const sb = createClient()
    Promise.all([
      sb.from('customers').select('id, business_name, city, state, gst_number').eq('business_id', businessId).eq('status', 'Active').order('business_name'),
      sb.from('products').select('id, product_name, salt, pack_size, hsn_code, gst_pct, selling_price, mrp').eq('business_id', businessId).eq('is_active', true).order('product_name'),
      sb.from('logistics_companies').select('id, name, is_active, created_at').eq('is_active', true).order('sort_order').order('name'),
      sb.from('logistics_services').select('*').eq('business_id', businessId).eq('is_active', true).order('sort_order').order('name'),
    ]).then(([c, p, l, s]) => {
      if (cancelled) return
      const list = (c.data ?? []) as CustomerOption[]
      setCustomers(list)
      setProducts(((p.data ?? []) as ProductOption[]).map(r => ({ ...r, selling_price: Number(r.selling_price), mrp: Number(r.mrp), gst_pct: r.gst_pct == null ? null : Number(r.gst_pct) })))
      setLogistics((l.data ?? []) as LogisticsCompany[])
      setServices((s.data ?? []) as LogisticsService[])
      if (initialCustomerId && list.some(x => x.id === initialCustomerId)) setCustomerId(initialCustomerId)
      setLoadingData(false)
    })
    return () => { cancelled = true }
  }, [open, businessId, initialCustomerId])

  // The customer's special prices and account.
  useEffect(() => {
    if (!customerId) return
    let cancelled = false
    Promise.all([
      createClient().from('customer_special_prices').select('product_id, special_price').eq('customer_id', customerId),
      fetchCustomerBalance(customerId),
    ]).then(([sp, bal]) => {
      if (cancelled) return
      setSpecial(Object.fromEntries(((sp.data ?? []) as { product_id: string; special_price: number }[]).map(r => [r.product_id, Number(r.special_price)])))
      setAccount(bal)
    })
    return () => { cancelled = true }
  }, [customerId])

  const customer = customers.find(c => c.id === customerId) ?? null
  const interstate = isInterstate(biz, customer)
  const byLabel = useMemo(() => new Map(products.map(p => [productLabel(p).toLowerCase(), p])), [products])
  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products])

  const totals = useMemo(() => computeInvoice(lines.map(l => ({
    quantity: l.productId ? n(l.qty) : 0, rate: n(l.rate), discount_pct: n(l.disc), gst_pct: n(l.gst),
  })), interstate), [lines, interstate])

  function update(key: number, patch: Partial<Line>) {
    setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)))
  }

  function pickProduct(line: Line, text: string) {
    const p = byLabel.get(text.trim().toLowerCase())
    if (!p) { update(line.key, { query: text, productId: '' }); return }
    const rate = special[p.id] ?? p.selling_price
    update(line.key, {
      query: productLabel(p), productId: p.id,
      rate: line.productId === p.id && line.rate ? line.rate : String(rate),
      gst: line.productId === p.id && line.gst ? line.gst : p.gst_pct != null ? String(p.gst_pct) : '',
      qty: line.qty || '1',
    })
  }

  // When the customer changes, lines pick up that customer's special prices.
  useEffect(() => {
    Promise.resolve().then(() => setLines(ls => ls.map(l => {
      const p = productById.get(l.productId)
      return p ? { ...l, rate: String(special[p.id] ?? p.selling_price) } : l
    })))
  }, [special, productById])

  function focusCell(row: number, col: number) {
    const el = document.querySelector<HTMLElement>(`#invoice-form [data-row="${row}"][data-col="${col}"]`)
    el?.focus()
    if (el instanceof HTMLInputElement) el.select()
  }

  // Enter moves to the next box; from the last box of the last line it adds a line.
  function onCellKey(e: React.KeyboardEvent, row: number, col: number) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (col < CELLS.length - 1) { focusCell(row, col + 1); return }
    if (row === lines.length - 1) {
      setLines(ls => [...ls, blankLine()])
      setTimeout(() => focusCell(row + 1, 0), 0)
    } else focusCell(row + 1, 0)
  }

  function addLine() {
    setLines(ls => [...ls, blankLine()])
    setTimeout(() => focusCell(lines.length, 0), 0)
  }

  function removeLine(key: number) {
    setLines(ls => (ls.length === 1 ? [blankLine()] : ls.filter(l => l.key !== key)))
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    const e: Record<string, string> = {}
    if (!customerId) e.customer = 'Select a customer.'
    if (!date) e.date = 'Enter the invoice date.'
    const filled = lines.filter(l => l.productId || l.query.trim())
    if (!filled.length) e.lines = 'Add at least one medicine to the invoice.'
    for (const l of filled) {
      const name = productById.get(l.productId)?.product_name ?? (l.query.trim() || 'a line')
      if (!l.productId) { e[`l${l.key}`] = `Pick “${l.query.trim()}” from the medicine list.`; continue }
      const q = n(l.qty), r = n(l.rate), d = l.disc.trim() ? n(l.disc) : 0, f = l.free.trim() ? n(l.free) : 0
      if (!Number.isInteger(q) || q < 1) e[`l${l.key}`] = `Enter a quantity of 1 or more for ${name}.`
      else if (!Number.isInteger(f) || f < 0) e[`l${l.key}`] = `Free quantity for ${name} must be a whole number.`
      else if (!(r >= 0)) e[`l${l.key}`] = `Enter the rate for ${name} (₹0 or more).`
      else if (!(d >= 0 && d <= 100)) e[`l${l.key}`] = `Discount for ${name} must be 0 to 100%.`
      else if (l.gst === '') e[`l${l.key}`] = `Choose the GST % for ${name}.`
      else if (l.expiry && !expiryFromMonth(l.expiry)) e[`l${l.key}`] = `Check the expiry month for ${name}.`
    }
    if (!e.lines && filled.length && totals.total <= 0) e.lines = 'The invoice total must be more than ₹0.'
    setErrors(e)
    if (Object.keys(e).length) {
      const first = filled.find(l => e[`l${l.key}`])
      if (first) focusCell(lines.indexOf(first), first.productId ? 3 : 0)
      return
    }
    setSaving(true)
    const res = await createInvoice({
      customerId, date, billNumber: billNo,
      items: filled.map(l => ({
        product_id: l.productId, quantity: n(l.qty), free_qty: l.free.trim() ? n(l.free) : 0, rate: n(l.rate),
        discount_pct: l.disc.trim() ? n(l.disc) : 0, gst_pct: n(l.gst), batch_no: l.batch, expiry_date: expiryFromMonth(l.expiry),
      })),
      logisticsCompanyId: partner || null, logisticsServiceId: service || null, courierDetails: partner ? awb : null,
    })
    setSaving(false)
    if (res.error !== undefined) {
      if (/duplicate|unique/i.test(res.error)) setErrors({ bill: 'This invoice number is already used. Leave it empty to number it automatically.' })
      else toast.error(res.error)
      return
    }
    const inv = res.data
    toast.success(`Invoice ${inv.bill_number} saved for ${money(inv.total)}.`, {
      action: { label: 'Print', onClick: () => window.open(`/print/invoice/${inv.id}`, '_blank') },
    })
    onSaved()
    onClose()
  }

  const partnerServices = services.filter(sv => sv.logistics_company_id === partner)
  const gstOptions = (current: string) => {
    const set = new Set<number>(GST_RATES as readonly number[])
    if (current !== '' && Number.isFinite(Number(current))) set.add(Number(current))
    return [...set].sort((a, b) => a - b)
  }
  const lineErrors = lines.map(l => errors[`l${l.key}`]).filter(Boolean)
  const filledCount = lines.filter(l => l.productId).length

  return (
    <>
      <FormPopup open={open} onClose={requestClose} title="New GST invoice" subtitle="Medicines, batches and GST on one bill"
        icon={<FileText size={20} />} width={1180} formId="invoice-form" submitLabel="Save Invoice" submittingLabel="Saving…"
        submitIcon={<FileText size={15} />} loading={saving}
        footerNote={<>Press <kbd className="rounded border px-1 text-[11px]" style={{ borderColor: 'var(--border-color)' }}>Enter</kbd> to move to the next box. A new line appears after the last one.</>}>
        <form id="invoice-form" noValidate onSubmit={submit} className="grid gap-5">
          <FormSection title="Bill">
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
              <Field label="Customer" required error={errors.customer}
                hint={customer ? [customer.city, customer.state, customer.gst_number && `GSTIN ${customer.gst_number}`].filter(Boolean).join(' · ') || undefined : undefined}>
                <SelectInput value={customerId} onChange={e => setCustomerId(e.target.value)} hasError={!!errors.customer} autoFocus>
                  <option value="">{loadingData ? 'Loading customers…' : 'Select a customer'}</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.business_name}{c.city ? ` (${c.city})` : ''}</option>)}
                </SelectInput>
              </Field>
              <Field label="Invoice date" required error={errors.date}>
                <TextInput type="date" value={date} max={todayIso()} onChange={e => setDate(e.target.value)} hasError={!!errors.date} />
              </Field>
              <Field label="Invoice number" error={errors.bill} hint="Leave empty to number it automatically.">
                <TextInput value={billNo} onChange={e => setBillNo(e.target.value)} placeholder="e.g. INV/26-27/0001" hasError={!!errors.bill} />
              </Field>
            </div>
            {account && (account.overdue > 0 || account.balance !== 0) && (
              <div role={account.overdue > 0 ? 'alert' : undefined} className="mt-3 flex gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px]"
                style={{ background: account.overdue > 0 ? 'var(--warning-bg)' : 'var(--bg-subtle)', color: account.overdue > 0 ? 'var(--warning-text)' : 'var(--text-secondary)', border: '1px solid var(--border-color)' }}>
                {account.overdue > 0 && <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />}
                <span>
                  Balance {drCr(account.balance)}{account.overdue > 0 && <>, <strong>{money(account.overdue)} overdue</strong></>}
                  {account.credit_limit != null && account.credit_limit > 0 && <>. Credit limit {money(account.credit_limit)}{account.balance + totals.total > account.credit_limit && <>; this invoice takes it to <strong>{money(account.balance + totals.total)}</strong></>}</>}.
                </span>
              </div>
            )}
          </FormSection>

          <FormSection title={`Medicines${filledCount ? ` (${filledCount})` : ''}`}>
            <datalist id="invoice-products">
              {products.map(p => <option key={p.id} value={productLabel(p)}>{p.salt ?? ''}</option>)}
            </datalist>
            <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border-color)' }}>
              <table className="w-full border-collapse text-[13px]" style={{ minWidth: 1020 }}>
                <thead>
                  <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
                    <th scope="col" className="micro-label px-2 py-2 text-right" style={{ width: 32 }}>#</th>
                    <th scope="col" className="micro-label px-2 py-2 text-left">Medicine</th>
                    <th scope="col" className="micro-label px-2 py-2 text-left" style={{ width: 100 }}>Batch</th>
                    <th scope="col" className="micro-label px-2 py-2 text-left" style={{ width: 130 }}>Expiry</th>
                    <th scope="col" className="micro-label px-2 py-2 text-right" style={{ width: 70 }}>Qty</th>
                    <th scope="col" className="micro-label px-2 py-2 text-right" style={{ width: 62 }}>Free</th>
                    <th scope="col" className="micro-label px-2 py-2 text-right" style={{ width: 92 }}>Rate ₹</th>
                    <th scope="col" className="micro-label px-2 py-2 text-right" style={{ width: 66 }}>Disc %</th>
                    <th scope="col" className="micro-label px-2 py-2 text-right" style={{ width: 78 }}>GST %</th>
                    <th scope="col" className="micro-label px-2 py-2 text-right" style={{ width: 104 }}>Amount</th>
                    <th scope="col" style={{ width: 40 }}><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, row) => {
                    const p = productById.get(l.productId)
                    const err = errors[`l${l.key}`]
                    const t = totals.lines[row]
                    const cell = (col: number) => ({ 'data-row': row, 'data-col': col, onKeyDown: (e: React.KeyboardEvent) => onCellKey(e, row, col), 'aria-invalid': err ? true : undefined, 'aria-describedby': err ? `inv-err-${l.key}` : undefined })
                    const label = (what: string) => `${what}, line ${row + 1}`
                    const inputCls = 'form-input'
                    const inputStyle = { height: 36, padding: '0 8px', fontSize: 13 } as const
                    return (
                      <tr key={l.key} style={{ borderBottom: '1px solid var(--border-color)', background: err ? 'var(--danger-bg)' : undefined }}>
                        <td className="px-2 py-1.5 text-right tabular-nums align-top pt-3" style={{ color: 'var(--text-muted)' }}>{row + 1}</td>
                        <td className="px-2 py-1.5 align-top">
                          <input {...cell(0)} className={inputCls} style={inputStyle} list="invoice-products" value={l.query} aria-label={label('Medicine')}
                            placeholder="Type to search medicines" onChange={e => pickProduct(l, e.target.value)} autoComplete="off" />
                          {p && (
                            <div className="mt-0.5 text-[11.5px] truncate" style={{ color: 'var(--text-muted)', maxWidth: 320 }}>
                              {[p.salt, p.hsn_code && `HSN ${p.hsn_code}`, `MRP ${money(p.mrp)}`, special[p.id] != null && 'special price'].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-1.5 align-top"><input {...cell(1)} className={inputCls} style={inputStyle} value={l.batch} onChange={e => update(l.key, { batch: e.target.value })} aria-label={label('Batch')} placeholder="e.g. B2311" /></td>
                        <td className="px-2 py-1.5 align-top"><input {...cell(2)} type="month" className={inputCls} style={inputStyle} value={l.expiry} min={todayIso().slice(0, 7)} onChange={e => update(l.key, { expiry: e.target.value })} aria-label={label('Expiry month')} /></td>
                        <td className="px-2 py-1.5 align-top"><input {...cell(3)} type="number" inputMode="numeric" min="1" step="1" className={`${inputCls} text-right tabular-nums`} style={inputStyle} value={l.qty} onChange={e => update(l.key, { qty: e.target.value })} aria-label={label('Quantity')} /></td>
                        <td className="px-2 py-1.5 align-top"><input {...cell(4)} type="number" inputMode="numeric" min="0" step="1" className={`${inputCls} text-right tabular-nums`} style={inputStyle} value={l.free} onChange={e => update(l.key, { free: e.target.value })} aria-label={label('Free quantity')} placeholder="0" /></td>
                        <td className="px-2 py-1.5 align-top"><input {...cell(5)} type="number" inputMode="decimal" min="0" step="0.01" className={`${inputCls} text-right tabular-nums`} style={inputStyle} value={l.rate} onChange={e => update(l.key, { rate: e.target.value })} aria-label={label('Rate')} /></td>
                        <td className="px-2 py-1.5 align-top"><input {...cell(6)} type="number" inputMode="decimal" min="0" max="100" step="0.01" className={`${inputCls} text-right tabular-nums`} style={inputStyle} value={l.disc} onChange={e => update(l.key, { disc: e.target.value })} aria-label={label('Discount percent')} placeholder="0" /></td>
                        <td className="px-2 py-1.5 align-top">
                          <select {...cell(7)} className={`${inputCls} text-right tabular-nums`} style={inputStyle} value={l.gst} onChange={e => update(l.key, { gst: e.target.value })} aria-label={label('GST percent')}>
                            <option value="">—</option>
                            {gstOptions(l.gst).map(r => <option key={r} value={String(r)}>{r}%</option>)}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums align-top pt-3 font-semibold whitespace-nowrap">
                          {l.productId && t.total ? money(t.total) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                          {l.productId && t.gst > 0 && <div className="text-[11.5px] font-normal" style={{ color: 'var(--text-muted)' }}>incl. {money(t.gst)} GST</div>}
                        </td>
                        <td className="px-1 py-1.5 align-top">
                          <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => removeLine(l.key)} aria-label={`Remove line ${row + 1}`} title="Remove line">
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {(errors.lines || lineErrors.length > 0) && (
              <ul role="alert" className="mt-2 grid gap-0.5 text-[13px]" style={{ color: 'var(--danger-text)' }}>
                {errors.lines && <li>{errors.lines}</li>}
                {lines.filter(l => errors[`l${l.key}`]).map(l => <li key={l.key} id={`inv-err-${l.key}`}>{errors[`l${l.key}`]}</li>)}
              </ul>
            )}
            <button type="button" className="btn-outline mt-3" onClick={addLine}><Plus size={16} aria-hidden="true" />Add Line</button>
          </FormSection>

          <div className="grid gap-5 lg:grid-cols-[1fr_360px] items-start">
            <div className="grid gap-5">
              {totals.byRate.length > 0 && (
                <FormSection title="GST by rate">
                  <table className="w-full border-collapse text-[13px] tabular-nums">
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <th scope="col" className="micro-label py-1.5 text-left">Rate</th>
                        <th scope="col" className="micro-label py-1.5 text-right">Taxable value</th>
                        {interstate ? <th scope="col" className="micro-label py-1.5 text-right">IGST</th>
                          : <><th scope="col" className="micro-label py-1.5 text-right">CGST</th><th scope="col" className="micro-label py-1.5 text-right">SGST</th></>}
                      </tr>
                    </thead>
                    <tbody>
                      {totals.byRate.map(r => (
                        <tr key={r.rate} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td className="py-1.5">{r.rate}%</td>
                          <td className="py-1.5 text-right">{money(r.taxable)}</td>
                          {interstate ? <td className="py-1.5 text-right">{money(r.gst)}</td>
                            : <><td className="py-1.5 text-right">{money(r.gst / 2)}</td><td className="py-1.5 text-right">{money(r.gst - Math.round((r.gst / 2) * 100) / 100)}</td></>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </FormSection>
              )}
              <FormSection title="Delivery (optional)">
                <div className="grid gap-3.5 sm:grid-cols-3">
                  <Field label="Delivery partner">
                    <SelectInput value={partner} onChange={e => { setPartner(e.target.value); setService(''); if (!e.target.value) setAwb('') }}>
                      <option value="">Not shipped yet</option>
                      {logistics.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </SelectInput>
                  </Field>
                  {partnerServices.length > 0 && (
                    <Field label="Service">
                      <SelectInput value={service} onChange={e => setService(e.target.value)}>
                        <option value="">Choose a service</option>
                        {partnerServices.map(sv => <option key={sv.id} value={sv.id}>{sv.name}</option>)}
                      </SelectInput>
                    </Field>
                  )}
                  <Field label="Tracking / AWB number" hint={partner ? undefined : 'Pick a delivery partner first'}>
                    <div className="relative">
                      <Truck size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                      <TextInput value={awb} onChange={e => setAwb(e.target.value)} placeholder="e.g. AWB-123456" disabled={!partner} style={{ paddingLeft: 32 }} />
                    </div>
                  </Field>
                </div>
              </FormSection>
            </div>

            {/* Running total */}
            <section aria-label="Invoice total" className="rounded-2xl p-4 tabular-nums" style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}>
              <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13.5px]">
                <dt style={{ color: 'var(--text-secondary)' }}>Taxable value</dt><dd className="text-right">{money(totals.taxable)}</dd>
                {interstate ? (
                  <><dt style={{ color: 'var(--text-secondary)' }}>IGST</dt><dd className="text-right">{money(totals.igst)}</dd></>
                ) : (
                  <>
                    <dt style={{ color: 'var(--text-secondary)' }}>CGST</dt><dd className="text-right">{money(totals.cgst)}</dd>
                    <dt style={{ color: 'var(--text-secondary)' }}>SGST</dt><dd className="text-right">{money(totals.sgst)}</dd>
                  </>
                )}
                <dt style={{ color: 'var(--text-secondary)' }}>Round off</dt><dd className="text-right">{totals.roundOff > 0 ? '+' : ''}{money(totals.roundOff)}</dd>
              </dl>
              <div className="mt-3 pt-3 flex items-baseline justify-between gap-3" style={{ borderTop: '1px dashed var(--border-color)' }}>
                <span className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>Invoice total</span>
                <span className="text-[26px] font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>{money(totals.total)}</span>
              </div>
              <p className="mt-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                {customer ? (interstate ? `Inter-state supply to ${customer.state ?? 'another state'}: IGST.` : 'Same state: CGST + SGST.') : 'Pick a customer to see the GST split.'}
              </p>
            </section>
          </div>
        </form>
      </FormPopup>
      <ConfirmDialog open={confirmDiscard} onClose={() => setConfirmDiscard(false)} onConfirm={() => { setConfirmDiscard(false); onClose() }}
        title="Discard this invoice?" description="The medicines you added will be lost. Nothing has been saved yet."
        confirmLabel="Discard" cancelLabel="Keep Editing" />
    </>
  )
}

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Wallet, Sparkles, Eraser, ArrowRightLeft } from 'lucide-react'
import { FormPopup, Field, TextInput, SelectInput, FormSection } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useModalA11y } from '@/hooks/useModalA11y'
import {
  RECEIPT_MODES, type ReceiptMode, type OpenItem, allocationFor, applyCustomerCredit, autoAllocate,
  fetchOpenItems, fetchUnusedCredit, fmtDate, money, recordReceipt, round2, todayIso,
} from '@/lib/accounts'

type CustomerOption = { id: string; business_name: string; city: string | null }

export interface RecordReceiptModalProps {
  open: boolean
  onClose: () => void
  /** Leave out to let the person pick the customer. */
  customerId?: string | null
  /** Open with just this bill ticked and its balance as the amount. */
  focusOrderId?: string | null
  /** 'adjust' uses the customer's advance and unused credit notes instead of new money. */
  mode?: 'receipt' | 'adjust'
  onSaved?: () => void
}

const ITEM_LABEL = { bill: 'Bill', debit_note: 'Debit note', opening: 'Opening' } as const

/**
 * Money received from a customer, spread across their bills. Bills fill oldest
 * first as you type the amount; you can change any line. Whatever isn't used
 * stays on the customer as an advance.
 */
export function RecordReceiptModal({ open, onClose, customerId: fixedCustomer, focusOrderId, mode = 'receipt', onSaved }: RecordReceiptModalProps) {
  const { businessId } = useBusinessContext()
  const adjust = mode === 'adjust'
  const [customers, setCustomers] = useState<CustomerOption[]>([])
  const [customerId, setCustomerId] = useState('')
  const [items, setItems] = useState<OpenItem[]>([])
  const [available, setAvailable] = useState(0)
  const [loadingItems, setLoadingItems] = useState(false)
  const [date, setDate] = useState(todayIso())
  const [amount, setAmount] = useState('')
  const [payMode, setPayMode] = useState<ReceiptMode>('UPI')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [alloc, setAlloc] = useState<Record<string, string>>({})
  const [manual, setManual] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useModalA11y(open, close)

  // Reset when opened.
  useEffect(() => {
    if (!open) return
    Promise.resolve().then(() => {
      setCustomerId(fixedCustomer ?? '')
      setDate(todayIso()); setAmount(''); setPayMode('UPI'); setReference(''); setNotes('')
      setAlloc({}); setManual(false); setErrors({}); setItems([]); setAvailable(0)
    })
    if (!fixedCustomer) {
      createClient().from('customers').select('id, business_name, city').eq('business_id', businessId).eq('status', 'Active').order('business_name')
        .then(({ data }) => setCustomers((data ?? []) as CustomerOption[]))
    }
  }, [open, fixedCustomer, businessId])

  // Load the chosen customer's open bills and unused credit.
  useEffect(() => {
    if (!open || !customerId) return
    let cancelled = false
    Promise.resolve().then(() => setLoadingItems(true))
    Promise.all([fetchOpenItems(customerId), fetchUnusedCredit(customerId)]).then(([list, credits]) => {
      if (cancelled) return
      setItems(list)
      const avail = round2(credits.reduce((s, c) => s + c.unused, 0))
      setAvailable(avail)
      if (adjust) {
        setAmount(String(avail))
        setAlloc(toStrings(autoAllocate(list, avail)))
      } else if (focusOrderId) {
        const it = list.find(i => i.item_id === focusOrderId)
        if (it) { setAmount(String(it.due)); setAlloc({ [it.item_id]: String(it.due) }); setManual(true) }
      }
      setLoadingItems(false)
    })
    return () => { cancelled = true }
  }, [open, customerId, focusOrderId, adjust])

  const amt = round2(Number(amount) || 0)
  const allocated = useMemo(() => round2(items.reduce((s, i) => s + (Number(alloc[i.item_id]) || 0), 0)), [items, alloc])
  const totalDue = useMemo(() => round2(items.reduce((s, i) => s + i.due, 0)), [items])
  const left = round2(amt - allocated)

  function onAmount(v: string) {
    setAmount(v)
    setErrors(e => ({ ...e, amount: '' }))
    if (!manual) setAlloc(toStrings(autoAllocate(items, Number(v) || 0)))
  }
  function setLine(id: string, v: string) { setManual(true); setAlloc(a => ({ ...a, [id]: v })) }
  function toggleLine(it: OpenItem) {
    setManual(true)
    setAlloc(a => {
      if (Number(a[it.item_id]) > 0) return { ...a, [it.item_id]: '' }
      const room = Math.max(0, round2(amt - allocated))
      return { ...a, [it.item_id]: String(round2(Math.min(it.due, room || it.due))) }
    })
  }

  function validate() {
    const e: Record<string, string> = {}
    if (!customerId) e.customer = 'Choose the customer who paid.'
    if (!(amt > 0)) e.amount = adjust ? 'There’s no advance or credit to use.' : 'Enter the amount received (more than ₹0).'
    if (!date) e.date = 'Enter the date the money was received.'
    if (!adjust && (payMode === 'Cheque' || payMode === 'NEFT/RTGS') && !reference.trim()) e.reference = payMode === 'Cheque' ? 'Enter the cheque number.' : 'Enter the UTR or transaction number.'
    for (const it of items) {
      const v = Number(alloc[it.item_id]) || 0
      if (v < 0) e[it.item_id] = 'Enter 0 or more.'
      else if (v > it.due + 0.004) e[it.item_id] = `At most ${money(it.due)}.`
    }
    if (allocated > amt + 0.004) e.total = `Bills add up to ${money(allocated)}, which is more than the ${money(amt)} ${adjust ? 'available' : 'received'}.`
    if (adjust && allocated <= 0) e.total = 'Tick at least one bill to clear.'
    setErrors(e)
    return Object.values(e).every(x => !x)
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (!validate()) return
    setSaving(true)
    const allocations = items.map(it => allocationFor(it, round2(Number(alloc[it.item_id]) || 0))).filter(a => a.amount > 0)
    if (adjust) {
      const res = await applyCustomerCredit(customerId, allocations)
      setSaving(false)
      if (res.error !== undefined) { toast.error(res.error); return }
      toast.success(`${money(res.data)} of advance adjusted against bills.`)
    } else {
      const res = await recordReceipt({ customerId, date, amount: amt, mode: payMode, reference, notes, allocations })
      setSaving(false)
      if (res.error !== undefined) { toast.error(res.error); return }
      const r = res.data
      toast.success(`Receipt ${r.receipt_no} saved.${r.advance > 0 ? ` ${money(r.advance)} kept as advance.` : ''}`, {
        action: { label: 'Print', onClick: () => window.open(`/print/receipt/${r.id}`, '_blank') },
      })
    }
    onSaved?.()
    onClose()
  }

  return (
    <FormPopup
      open={open}
      onClose={close}
      title={adjust ? 'Adjust advance against bills' : 'Record receipt'}
      subtitle={adjust ? 'Use money already received to clear open bills' : 'Money received from a customer, cleared against their bills'}
      icon={adjust ? <ArrowRightLeft size={20} /> : <Wallet size={20} />}
      width={880}
      formId="record-receipt-form"
      submitLabel={adjust ? 'Adjust Bills' : 'Save Receipt'}
      submittingLabel="Saving…"
      submitIcon={adjust ? <ArrowRightLeft size={15} /> : <Wallet size={15} />}
      loading={saving}
      footerNote={adjust ? undefined : 'Anything not cleared against a bill is kept as an advance'}
    >
      <form id="record-receipt-form" noValidate onSubmit={submit} className="grid gap-x-8 gap-y-5 md:grid-cols-[300px_minmax(0,1fr)]">
        <FormSection title={adjust ? 'Available' : 'Payment'}>
          <div className="grid gap-3.5">
            {!fixedCustomer && (
              <Field label="Customer" required error={errors.customer}>
                <SelectInput value={customerId} hasError={!!errors.customer} onChange={e => { setCustomerId(e.target.value); setAlloc({}); setManual(false) }}>
                  <option value="">{customers.length ? 'Select a customer' : 'Loading customers…'}</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.business_name}{c.city ? ` (${c.city})` : ''}</option>)}
                </SelectInput>
              </Field>
            )}
            <Field label={adjust ? 'Advance and credit available' : 'Amount received'} required error={errors.amount}
              hint={!adjust && available > 0 ? `This customer also has ${money(available)} advance or credit unused.` : undefined}>
              <div className="relative">
                <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-semibold" style={{ color: 'var(--text-muted)' }}>₹</span>
                <TextInput type="number" inputMode="decimal" step="0.01" min="0" placeholder="0" value={amount} readOnly={adjust}
                  onChange={e => onAmount(e.target.value)} hasError={!!errors.amount} className="text-lg font-semibold tabular-nums" style={{ paddingLeft: 30 }}
                  aria-describedby="receipt-summary" />
              </div>
            </Field>
            {!adjust && (
              <>
                <Field label="Date received" required error={errors.date}>
                  <TextInput type="date" value={date} max={todayIso()} onChange={e => setDate(e.target.value)} hasError={!!errors.date} />
                </Field>
                <Field label="Mode">
                  <div role="radiogroup" aria-label="Payment mode" className="flex flex-wrap gap-1.5">
                    {RECEIPT_MODES.map(m => (
                      <button key={m} type="button" role="radio" aria-checked={payMode === m} onClick={() => setPayMode(m)}
                        className="rounded-full px-3 py-1.5 text-[13px] font-medium"
                        style={{ border: `1.5px solid ${payMode === m ? 'var(--teal-500)' : 'var(--border-color)'}`, background: payMode === m ? 'var(--teal-50)' : 'var(--bg-card)', color: payMode === m ? 'var(--teal-text)' : 'var(--text-secondary)' }}>
                        {m}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label={payMode === 'Cheque' ? 'Cheque number' : 'Reference'} required={payMode === 'Cheque' || payMode === 'NEFT/RTGS'} error={errors.reference}>
                  <TextInput value={reference} onChange={e => setReference(e.target.value)} hasError={!!errors.reference}
                    placeholder={payMode === 'Cheque' ? 'e.g. 004512, HDFC' : payMode === 'Cash' ? 'e.g. Collected by Ravi' : 'e.g. UTR 4321 8765 1234'} />
                </Field>
                <Field label="Note">
                  <TextInput value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Against October bills" />
                </Field>
              </>
            )}
          </div>
        </FormSection>

        <FormSection title="Clear against bills">
          {!customerId ? (
            <p className="text-sm rounded-xl px-4 py-6 text-center" style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>Pick a customer to see their open bills.</p>
          ) : loadingItems ? (
            <div className="grid gap-2">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
          ) : items.length === 0 ? (
            <p className="text-sm rounded-xl px-4 py-6 text-center" style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
              No open bills. {adjust ? '' : 'The whole amount will be kept as an advance.'}
            </p>
          ) : (
            <div className="grid gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{items.length} open · {money(totalDue)} due in total</span>
                <div className="flex gap-1.5">
                  <button type="button" className="btn-outline" style={{ height: 32, padding: '0 10px', fontSize: 12.5 }}
                    onClick={() => { setManual(false); setAlloc(toStrings(autoAllocate(items, amt))) }}>
                    <Sparkles size={14} aria-hidden="true" />Fill oldest first
                  </button>
                  <button type="button" className="btn-outline" style={{ height: 32, padding: '0 10px', fontSize: 12.5 }} onClick={() => { setManual(true); setAlloc({}) }}>
                    <Eraser size={14} aria-hidden="true" />Clear
                  </button>
                </div>
              </div>
              <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border-color)' }}>
                <div className="max-h-[320px] overflow-y-auto">
                  {items.map(it => {
                    const v = alloc[it.item_id] ?? ''
                    const on = Number(v) > 0
                    const err = errors[it.item_id]
                    return (
                      <div key={it.item_id} className="flex items-center gap-3 px-3 py-2.5" style={{ borderBottom: '1px solid var(--border-color)', background: on ? 'var(--teal-50)' : undefined }}>
                        <input type="checkbox" checked={on} onChange={() => toggleLine(it)} className="w-4 h-4 accent-[var(--teal-500)]"
                          aria-label={`Clear ${ITEM_LABEL[it.item_type]} ${it.doc_no ?? ''}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2">
                            <span className="font-mono text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>{it.doc_no || ITEM_LABEL[it.item_type]}</span>
                            {it.item_type !== 'bill' && <span className="text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>{ITEM_LABEL[it.item_type]}</span>}
                            {it.days_overdue > 0 && <span className="rounded-full px-2 py-px text-[11px] font-bold" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{it.days_overdue}d overdue</span>}
                          </div>
                          <div className="text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {fmtDate(it.doc_date)} · due {money(it.due)}{it.settled > 0 ? ` of ${money(it.amount)}` : ''}
                          </div>
                          {err && <div role="alert" className="text-[12px]" style={{ color: 'var(--danger)' }}>{err}</div>}
                        </div>
                        <div className="relative w-[120px] shrink-0">
                          <span aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px]" style={{ color: 'var(--text-muted)' }}>₹</span>
                          <TextInput type="number" inputMode="decimal" step="0.01" min="0" value={v} placeholder="0" hasError={!!err}
                            onChange={e => setLine(it.item_id, e.target.value)} className="tabular-nums text-right" style={{ height: 36, paddingLeft: 22 }}
                            aria-label={`Amount for ${it.doc_no ?? ITEM_LABEL[it.item_type]}`} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          <div id="receipt-summary" aria-live="polite" className="mt-3 grid grid-cols-3 gap-2 rounded-xl p-3" style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}>
            <Stat label={adjust ? 'Available' : 'Received'} value={money(amt)} />
            <Stat label="Against bills" value={money(allocated)} />
            <Stat label={left < 0 ? 'Short by' : adjust ? 'Stays unused' : 'Kept as advance'} value={money(Math.abs(left))} tone={left < 0 ? 'bad' : left > 0 ? 'note' : undefined} />
          </div>
          {errors.total && <p role="alert" className="mt-2 text-[12.5px]" style={{ color: 'var(--danger)' }}>{errors.total}</p>}
        </FormSection>
      </form>
    </FormPopup>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'bad' | 'note' }) {
  return (
    <div className="min-w-0">
      <div className="micro-label">{label}</div>
      <div className="text-[15px] font-bold tabular-nums truncate" style={{ color: tone === 'bad' ? 'var(--danger-text)' : tone === 'note' ? 'var(--info-text)' : 'var(--text-primary)' }}>{value}</div>
    </div>
  )
}

const toStrings = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, String(v)]))

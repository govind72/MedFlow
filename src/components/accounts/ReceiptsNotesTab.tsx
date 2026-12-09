'use client'

import { useLedgerEditable } from '@/lib/ledgerLock'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Ban, Printer, ReceiptIndianRupee } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { EmptyState } from '@/components/shared/EmptyState'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { type CustomerNote, type Receipt, cancelCustomerNote, cancelReceipt, fmtDate, money, toNumbers } from '@/lib/accounts'

export type Voucher = {
  kind: 'receipt' | 'credit_note' | 'debit_note'
  id: string
  no: string
  date: string
  amount: number
  detail: string
  status: 'Active' | 'Cancelled'
  cancel_reason: string | null
  customer_id: string
  customer_name?: string
  created_at: string
}

export const VOUCHER_LABEL = { receipt: 'Receipt', credit_note: 'Credit note', debit_note: 'Debit note' } as const
export const VOUCHER_TONE = {
  receipt: { bg: 'var(--success-bg)', fg: 'var(--success-text)' },
  credit_note: { bg: 'var(--teal-50)', fg: 'var(--teal-text)' },
  debit_note: { bg: 'var(--warning-bg)', fg: 'var(--warning-text)' },
} as const

export function toVouchers(receipts: (Receipt & { customers?: { business_name?: string } | null })[], notes: (CustomerNote & { customers?: { business_name?: string } | null })[]): Voucher[] {
  return [
    ...receipts.map(r0 => {
      const r = toNumbers(r0, ['amount'])
      return {
        kind: 'receipt' as const, id: r.id, no: r.receipt_no, date: r.receipt_date, amount: r.amount,
        detail: [r.mode ?? 'Mode not recorded', r.reference, r.notes].filter(Boolean).join(' · '),
        status: r.status, cancel_reason: r.cancel_reason, customer_id: r.customer_id, customer_name: r0.customers?.business_name, created_at: r.created_at,
      }
    }),
    ...notes.filter(n => !n.is_opening).map(n0 => {
      const n = toNumbers(n0, ['amount', 'gst_amount', 'gst_pct'])
      return {
        kind: n.note_type === 'credit' ? 'credit_note' as const : 'debit_note' as const, id: n.id, no: n.note_no, date: n.note_date, amount: n.amount,
        detail: [n.reason, n.gst_amount > 0 ? `incl. GST ${n.gst_pct}%` : null, n.notes].filter(Boolean).join(' · '),
        status: n.status, cancel_reason: n.cancel_reason, customer_id: n.customer_id, customer_name: n0.customers?.business_name, created_at: n.created_at,
      }
    }),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
}

/** Table of receipts and notes, shared by the customer profile and the Accounts page. */
export function VoucherTable({ rows, showCustomer, onCancel }: { rows: Voucher[]; showCustomer?: boolean; onCancel?: (v: Voucher) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse" style={{ minWidth: showCustomer ? 860 : 700 }}>
        <thead>
          <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
            <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Number</th>
            <th scope="col" className="micro-label px-3 py-2.5 text-left">Date</th>
            {showCustomer && <th scope="col" className="micro-label px-3 py-2.5 text-left">Customer</th>}
            <th scope="col" className="micro-label px-3 py-2.5 text-left">Details</th>
            <th scope="col" className="micro-label px-3 py-2.5 text-right">Amount</th>
            <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(v => {
            const tone = VOUCHER_TONE[v.kind]
            const cancelled = v.status === 'Cancelled'
            const printHref = v.kind === 'receipt' ? `/print/receipt/${v.id}` : `/print/note/${v.id}`
            return (
              <tr key={`${v.kind}-${v.id}`} className="product-row" style={{ borderBottom: '1px solid var(--border-color)', opacity: cancelled ? 0.65 : 1 }}>
                <td className="pl-5 pr-3 py-2.5 whitespace-nowrap">
                  <div className="font-mono text-[13px] font-semibold" style={{ color: 'var(--text-primary)', textDecoration: cancelled ? 'line-through' : undefined }}>{v.no}</div>
                  <span className="inline-flex rounded-full px-2 py-px text-[11px] font-bold uppercase" style={{ background: cancelled ? 'var(--danger-bg)' : tone.bg, color: cancelled ? 'var(--danger-text)' : tone.fg }}>
                    {cancelled ? 'Cancelled' : VOUCHER_LABEL[v.kind]}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-[13.5px] whitespace-nowrap tabular-nums">{fmtDate(v.date)}</td>
                {showCustomer && (
                  <td className="px-3 py-2.5 text-[13.5px] max-w-[220px] truncate">
                    <Link href={`/customers/${v.customer_id}`} className="product-link font-semibold">{v.customer_name ?? 'Customer'}</Link>
                  </td>
                )}
                <td className="px-3 py-2.5 text-[13px] max-w-[300px]" style={{ color: 'var(--text-secondary)' }}>
                  <span className="line-clamp-2">{cancelled && v.cancel_reason ? `Cancelled: ${v.cancel_reason}` : v.detail || '—'}</span>
                </td>
                <td className="px-3 py-2.5 text-right text-[13.5px] font-semibold tabular-nums whitespace-nowrap"
                  style={{ color: v.kind === 'debit_note' ? 'var(--warning-text)' : 'var(--success-text)', textDecoration: cancelled ? 'line-through' : undefined }}>
                  {money(v.amount)}
                </td>
                <td className="pl-3 pr-5 py-2.5">
                  <div className="flex justify-end gap-1">
                    <Link href={printHref} target="_blank" className="row-icon-btn inline-flex items-center justify-center" style={{ width: 32, height: 32 }} aria-label={`Print ${v.no}`} title="Print">
                      <Printer size={15} aria-hidden="true" />
                    </Link>
                    {onCancel && !cancelled && (
                      <button type="button" className="row-icon-btn row-icon-btn--danger" style={{ width: 32, height: 32 }} onClick={() => onCancel(v)} aria-label={`Cancel ${v.no}`} title="Cancel">
                        <Ban size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Cancel confirmation with a reason, shared by both lists. */
export function CancelVoucherDialog({ voucher, onClose, onDone }: { voucher: Voucher | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (voucher) Promise.resolve().then(() => setReason('')) }, [voucher])
  if (!voucher) return null
  const label = VOUCHER_LABEL[voucher.kind].toLowerCase()
  async function confirm() {
    if (!voucher) return
    setBusy(true)
    const res = voucher.kind === 'receipt' ? await cancelReceipt(voucher.id, reason) : await cancelCustomerNote(voucher.id, reason)
    setBusy(false)
    if (res.error !== undefined) { toast.error(res.error); return }
    toast.success(`${voucher.no} cancelled.`)
    onDone()
  }
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={`Cancel ${label} ${voucher.no}?`}
      description={
        <span className="grid gap-3">
          <span>
            {voucher.kind === 'debit_note'
              ? `The ${money(voucher.amount)} charge comes off the customer’s balance. Any money used to clear it goes back to their advance.`
              : `Bills it cleared reopen and the customer’s balance goes up by ${money(voucher.amount)}.`}
            {' '}The {label} stays on record, marked cancelled.
          </span>
          <input className="form-input" value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason, e.g. Entered against the wrong customer" aria-label="Reason for cancelling" />
        </span>
      }
      confirmLabel={`Cancel ${VOUCHER_LABEL[voucher.kind]}`}
      busyLabel="Cancelling…"
      icon={<Ban size={20} />}
      loading={busy}
      cancelLabel="Keep It"
    />
  )
}

export function ReceiptsNotesTab({ customerId, refreshKey, onCount, onChanged }: { customerId: string; refreshKey?: number; onCount?: (n: number) => void; onChanged?: () => void }) {
  const { userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const ledgerLock = useLedgerEditable()
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [notes, setNotes] = useState<CustomerNote[]>([])
  const [loading, setLoading] = useState(true)
  const [cancelling, setCancelling] = useState<Voucher | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    const sb = createClient()
    Promise.all([
      sb.from('receipts').select('*').eq('customer_id', customerId),
      sb.from('customer_notes').select('*').eq('customer_id', customerId),
    ]).then(([r, n]) => {
      if (cancelled) return
      setReceipts((r.data ?? []) as Receipt[]); setNotes((n.data ?? []) as CustomerNote[]); setLoading(false)
    })
    return () => { cancelled = true }
  }, [customerId, refreshKey, tick])

  const rows = useMemo(() => toVouchers(receipts, notes), [receipts, notes])
  useEffect(() => { if (!loading) onCount?.(rows.length) }, [rows.length, loading, onCount])

  if (loading) return <div className="grid gap-2 p-5">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
  if (rows.length === 0) return <EmptyState icon={ReceiptIndianRupee} title="No receipts or notes yet" description="Record a receipt when this customer pays, or a credit note for returns." />
  return (
    <>
      <VoucherTable rows={rows} onCancel={isAdmin && ledgerLock.allowed !== false ? setCancelling : undefined} />
      <CancelVoucherDialog voucher={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); setTick(t => t + 1); onChanged?.() }} />
    </>
  )
}

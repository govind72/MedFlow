/**
 * Accounts: receipts, credit/debit notes, opening balances and the customer ledger.
 * Money rules live in the database (see supabase/migrations/*_accounts_ledger.sql);
 * this file holds the types, the calls the app makes, and small pure helpers.
 */
import { createClient } from '@/lib/supabase/client'

// ── Types (match the tables and views) ───────────────────────────────────────

export const RECEIPT_MODES = ['Cash', 'UPI', 'NEFT/RTGS', 'Cheque', 'Card', 'Other'] as const
export type ReceiptMode = (typeof RECEIPT_MODES)[number]

export interface Receipt {
  id: string
  business_id: string
  customer_id: string
  receipt_no: string
  receipt_date: string
  amount: number
  mode: ReceiptMode | null
  reference: string | null
  notes: string | null
  status: 'Active' | 'Cancelled'
  cancelled_at: string | null
  cancel_reason: string | null
  created_at: string
}

export type NoteType = 'credit' | 'debit'

export interface CustomerNote {
  id: string
  business_id: string
  customer_id: string
  note_type: NoteType
  is_opening: boolean
  note_no: string
  note_date: string
  order_id: string | null
  reason: string
  taxable_amount: number
  gst_pct: number
  gst_amount: number
  amount: number
  notes: string | null
  status: 'Active' | 'Cancelled'
  cancelled_at: string | null
  cancel_reason: string | null
  created_at: string
}

export const CREDIT_REASONS = ['Goods return', 'Expiry return', 'Breakage or damage', 'Rate difference', 'Discount after billing', 'Scheme or free goods', 'Other'] as const
export const DEBIT_REASONS = ['Freight or delivery charges', 'Short billing', 'Rate difference', 'Interest on late payment', 'Cheque bounce charges', 'Other'] as const
export const GST_RATES = [0, 5, 12, 18] as const

export type LedgerEntryType = 'opening' | 'bill' | 'receipt' | 'credit_note' | 'debit_note'

export interface LedgerEntry {
  business_id: string
  customer_id: string
  entry_date: string
  posted_at: string
  entry_type: LedgerEntryType
  ref_id: string
  doc_no: string | null
  narration: string
  debit: number
  credit: number
}

export type OpenItemType = 'bill' | 'debit_note' | 'opening'

export interface OpenItem {
  business_id: string
  customer_id: string
  item_type: OpenItemType
  item_id: string
  doc_no: string | null
  doc_date: string
  amount: number
  settled: number
  due: number
  due_date: string
  age_days: number
  days_overdue: number
}

export interface UnusedCredit {
  customer_id: string
  source_type: 'receipt' | 'credit_note' | 'opening'
  source_id: string
  doc_no: string
  doc_date: string
  amount: number
  used: number
  unused: number
}

export interface CustomerBalance {
  customer_id: string
  business_id: string
  business_name: string
  city: string | null
  mobile: string
  customer_type: string
  status: 'Active' | 'Inactive'
  credit_days: number
  credit_limit: number | null
  /** Ledger balance: positive = customer owes you, negative = you hold their advance. */
  balance: number
  outstanding: number
  unused_credit: number
  overdue: number
  age_0_30: number
  age_31_60: number
  age_61_90: number
  age_90_plus: number
  open_items: number
  oldest_due_date: string | null
  last_receipt_date: string | null
}

/** One line to settle: a bill or a debit note, and how much of it. */
export interface Allocation {
  order_id?: string
  debit_note_id?: string
  amount: number
}

/** The Supabase client returns numeric columns as strings; turn them into numbers. */
export function toNumbers<T extends object>(row: T, keys: (keyof T)[]): T {
  const out = { ...row }
  for (const k of keys) {
    const v = out[k] as unknown
    if (v != null) (out[k] as unknown) = Number(v)
  }
  return out
}

export const OPEN_ITEM_NUM: (keyof OpenItem)[] = ['amount', 'settled', 'due', 'age_days', 'days_overdue']
export const BALANCE_NUM: (keyof CustomerBalance)[] = ['balance', 'outstanding', 'unused_credit', 'overdue', 'age_0_30', 'age_31_60', 'age_61_90', 'age_90_plus', 'open_items', 'credit_days', 'credit_limit']
export const LEDGER_NUM: (keyof LedgerEntry)[] = ['debit', 'credit']

// ── Calls ────────────────────────────────────────────────────────────────────

type Result<T> = { data: T; error?: undefined } | { data?: undefined; error: string }

/** Turns a database error into words for a person. */
function friendly(message: string): string {
  if (/function .* does not exist|relation .* does not exist|Could not find the function/i.test(message)) {
    return 'Accounts aren’t set up yet. Run the accounts database update first.'
  }
  return message.replace(/^.*?ERROR:\s*/i, '')
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<Result<T>> {
  const { data, error } = await createClient().rpc(fn, args)
  if (error) return { error: friendly(error.message) }
  return { data: data as T }
}

export function recordReceipt(input: {
  customerId: string; date: string; amount: number; mode: ReceiptMode | null; reference?: string; notes?: string; allocations: Allocation[]
}) {
  return rpc<{ id: string; receipt_no: string; allocated: number; advance: number }>('record_receipt', {
    p_customer_id: input.customerId,
    p_receipt_date: input.date,
    p_amount: input.amount,
    p_mode: input.mode,
    p_reference: input.reference ?? null,
    p_notes: input.notes ?? null,
    p_allocations: input.allocations.filter(a => a.amount > 0),
  })
}

/** Use advances and unused credit notes to clear bills. */
export function applyCustomerCredit(customerId: string, allocations: Allocation[]) {
  return rpc<number>('apply_customer_credit', { p_customer_id: customerId, p_allocations: allocations.filter(a => a.amount > 0) })
}

export function cancelReceipt(id: string, reason: string) {
  return rpc<null>('cancel_receipt', { p_receipt_id: id, p_reason: reason })
}

export function createCustomerNote(input: {
  customerId: string; type: NoteType; date: string; reason: string; taxableAmount: number; gstPct: number
  orderId?: string | null; notes?: string; allocations?: Allocation[]
}) {
  return rpc<{ id: string; note_no: string; amount: number; allocated: number }>('create_customer_note', {
    p_customer_id: input.customerId,
    p_note_type: input.type,
    p_note_date: input.date,
    p_reason: input.reason,
    p_taxable_amount: input.taxableAmount,
    p_gst_pct: input.gstPct,
    p_order_id: input.orderId ?? null,
    p_notes: input.notes ?? null,
    p_allocations: (input.allocations ?? []).filter(a => a.amount > 0),
  })
}

export function cancelCustomerNote(id: string, reason: string) {
  return rpc<null>('cancel_customer_note', { p_note_id: id, p_reason: reason })
}

/** Positive = they owed you, negative = advance you held. 0 removes it. */
export function setOpeningBalance(customerId: string, amount: number, asOf: string) {
  return rpc<null>('set_opening_balance', { p_customer_id: customerId, p_amount: amount, p_as_of: asOf })
}

export async function fetchOpenItems(customerId: string): Promise<OpenItem[]> {
  const { data } = await createClient().from('v_customer_open_items').select('*').eq('customer_id', customerId).order('doc_date').order('doc_no')
  return ((data ?? []) as OpenItem[]).map(r => toNumbers(r, OPEN_ITEM_NUM))
}

export async function fetchUnusedCredit(customerId: string): Promise<UnusedCredit[]> {
  const { data } = await createClient().from('v_customer_unused_credit').select('*').eq('customer_id', customerId).order('doc_date')
  return ((data ?? []) as UnusedCredit[]).map(r => toNumbers(r, ['amount', 'used', 'unused']))
}

export async function fetchCustomerBalance(customerId: string): Promise<CustomerBalance | null> {
  const { data } = await createClient().from('v_customer_balances').select('*').eq('customer_id', customerId).maybeSingle()
  return data ? toNumbers(data as CustomerBalance, BALANCE_NUM) : null
}

// ── Pure helpers ─────────────────────────────────────────────────────────────

export const round2 = (n: number) => Math.round(n * 100) / 100

/** Fill bills oldest first with the amount, leaving the rest as an advance. */
export function autoAllocate(items: OpenItem[], amount: number): Record<string, number> {
  let left = round2(amount)
  const out: Record<string, number> = {}
  for (const it of [...items].sort((a, b) => a.doc_date.localeCompare(b.doc_date))) {
    if (left <= 0) break
    const take = round2(Math.min(left, it.due))
    out[it.item_id] = take
    left = round2(left - take)
  }
  return out
}

export function allocationFor(item: OpenItem, amount: number): Allocation {
  return item.item_type === 'bill' ? { order_id: item.item_id, amount } : { debit_note_id: item.item_id, amount }
}

export interface LedgerRow extends LedgerEntry { balance: number }

/**
 * Statement for a period: the balance brought forward from everything before
 * `from`, then each line with a running balance.
 */
export function buildStatement(entries: LedgerEntry[], from: string | null, to: string | null) {
  const sorted = [...entries].sort((a, b) => a.entry_date.localeCompare(b.entry_date) || order(a) - order(b) || a.posted_at.localeCompare(b.posted_at))
  let opening = 0
  const rows: LedgerRow[] = []
  let bal = 0
  for (const e of sorted) {
    if (from && e.entry_date < from) { opening = round2(opening + e.debit - e.credit); continue }
    if (to && e.entry_date > to) continue
    if (rows.length === 0) bal = opening
    bal = round2(bal + e.debit - e.credit)
    rows.push({ ...e, balance: bal })
  }
  const debit = round2(rows.reduce((s, r) => s + r.debit, 0))
  const credit = round2(rows.reduce((s, r) => s + r.credit, 0))
  return { opening, rows, debit, credit, closing: round2(opening + debit - credit) }
}
// Same day: opening first, then bills and debit notes, then money in.
const order = (e: LedgerEntry) => ({ opening: 0, bill: 1, debit_note: 2, receipt: 3, credit_note: 4 })[e.entry_type]

/** "₹12,500 Dr" (they owe) / "₹2,000 Cr" (advance). */
export function drCr(n: number): string {
  const v = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(Math.abs(n))
  if (Math.abs(n) < 0.005) return '₹0'
  return `${v} ${n > 0 ? 'Dr' : 'Cr'}`
}

/** Exact rupees with paise when there are any, e.g. ₹1,234.50. */
export function money(n: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(round2(n)) ? 0 : 2 }).format(n)
}

export const ENTRY_LABEL: Record<LedgerEntryType, string> = {
  opening: 'Opening balance', bill: 'Sales bill', receipt: 'Receipt', credit_note: 'Credit note', debit_note: 'Debit note',
}

/** Today in India as YYYY-MM-DD. */
export function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
}

/** Start of the Indian financial year that contains the date. */
export function fyStart(iso: string = todayIso()): string {
  const [y, m] = iso.split('-').map(Number)
  return `${m >= 4 ? y : y - 1}-04-01`
}

/** WhatsApp link to a 10-digit Indian mobile with a ready message. */
export function whatsappLink(mobile: string | null | undefined, text: string): string {
  const digits = (mobile ?? '').replace(/\D/g, '').slice(-10)
  const to = digits.length === 10 ? `91${digits}` : ''
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`
}

/** Payment reminder text listing what's due. */
export function reminderText(opts: { businessName: string; customerName: string; items: OpenItem[]; total: number }) {
  const lines = opts.items.slice(0, 12).map(i => `• ${i.doc_no ?? 'Bill'} (${fmtDate(i.doc_date)}): ${money(i.due)}${i.days_overdue > 0 ? `, ${i.days_overdue} days overdue` : ''}`)
  const more = opts.items.length > 12 ? `\n…and ${opts.items.length - 12} more` : ''
  return `Dear ${opts.customerName},\n\nThis is a gentle reminder from ${opts.businessName}. Your outstanding balance is ${money(opts.total)}:\n${lines.join('\n')}${more}\n\nPlease arrange the payment at the earliest. Ignore if already paid.\n\nThank you.`
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)))
}

/** Amount in Indian words for printed receipts, e.g. "Twelve Thousand Five Hundred Rupees Only". */
export function amountInWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  const two = (n: number) => (n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`)
  const three = (n: number) => (n >= 100 ? `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' + two(n % 100) : ''}` : two(n))
  const rupees = Math.floor(Math.abs(amount))
  const paise = Math.round((Math.abs(amount) - rupees) * 100)
  if (rupees === 0 && paise === 0) return 'Zero Rupees Only'
  const parts: string[] = []
  const crore = Math.floor(rupees / 1e7), lakh = Math.floor((rupees % 1e7) / 1e5), thousand = Math.floor((rupees % 1e5) / 1000), rest = rupees % 1000
  if (crore) parts.push(`${three(crore)} Crore`)
  if (lakh) parts.push(`${two(lakh)} Lakh`)
  if (thousand) parts.push(`${two(thousand)} Thousand`)
  if (rest) parts.push(three(rest))
  return `${parts.join(' ')}${rupees ? ' Rupees' : ''}${paise ? `${rupees ? ' and ' : ''}${two(paise)} Paise` : ''} Only`
}

import { createClient } from '@/lib/supabase/client'
import { money, round2, toNumbers, todayIso } from '@/lib/accounts'

export interface Staff {
  id: string
  business_id: string
  name: string
  phone: string | null
  role: string
  commission_pct: number
  is_active: boolean
  created_at: string
}

/** One receipt amount cleared against a bill of an MR's order. */
export interface CommissionLine {
  business_id: string
  staff_id: string
  staff_name: string
  month: string
  payment_date: string
  payment_id: string
  receipt_id: string
  receipt_no: string
  order_id: string
  bill_number: string | null
  bill_amount: number
  customer_id: string
  customer_name: string
  collected: number
  /** amount = fixed ₹ on the bill, percent = bill's own %, customer / staff = usual rate. */
  basis: 'amount' | 'percent' | 'customer' | 'staff'
  bill_commission: number | null
  rate: number
  commission: number
}

/** Money paid to a staff member, any amount, any day. */
export interface StaffPayment {
  id: string
  staff_id: string
  amount: number
  paid_on: string
  mode: string | null
  reference: string | null
  notes: string | null
  created_at: string
}

/** Commission earned to date, paid to date and still owed. */
export interface StaffBalance {
  staff_id: string
  name: string
  earned: number
  paid: number
  balance: number
  last_paid_on: string | null
}

export const BASIS_LABEL: Record<CommissionLine['basis'], string> = {
  amount: 'Fixed on bill',
  percent: 'Bill’s own %',
  customer: 'Customer rate',
  staff: 'MR rate',
}

export const STAFF_ROLES = ['MR', 'Area Manager', 'Salesman', 'Other'] as const

/** Words for a person when the staff tables are missing or a call fails. */
export function staffError(message: string): string {
  if (/relation .* does not exist|Could not find the table|column .* does not exist|schema cache/i.test(message)) {
    return 'Staff and commission aren’t set up yet. Run the latest staff and commission database update first.'
  }
  if (/staff_business_name_key|duplicate key/i.test(message)) return 'A staff member with this name already exists.'
  return message
}

export async function fetchStaff(businessId: string): Promise<{ data: Staff[]; error: string | null }> {
  const { data, error } = await createClient().from('staff').select('*').eq('business_id', businessId).order('is_active', { ascending: false }).order('name')
  if (error) return { data: [], error: staffError(error.message) }
  return { data: ((data ?? []) as Staff[]).map(s => toNumbers(s, ['commission_pct'])), error: null }
}

/** First day of the month of an ISO date, as YYYY-MM-01. */
export function monthStart(iso: string = todayIso()): string {
  return `${iso.slice(0, 7)}-01`
}

/** Last day of the month that starts on `month` (YYYY-MM-01). */
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 10)
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/** One line of an MR's ledger: commission earned on a collection (credit) or a payment to the MR (debit). */
export interface StaffLedgerRow {
  key: string
  date: string
  kind: 'commission' | 'payment'
  /** Receipt no. for commission, payment reference for a payment. */
  doc: string | null
  particulars: string
  /** Paid to the MR. */
  debit: number
  /** Commission earned. */
  credit: number
  /** Still owed to the MR after this line (negative = paid in advance). */
  balance: number
  receiptId?: string
  customerId?: string
}

/**
 * MR ledger for a period: balance brought forward, every commission and payment
 * in date order with a running balance, and the totals. Empty from/to = no limit.
 */
export function buildStaffLedger(lines: CommissionLine[], payments: StaffPayment[], from: string | null, to: string | null) {
  type Raw = Omit<StaffLedgerRow, 'balance'> & { order: string }
  const raw: Raw[] = [
    ...lines.map(l => ({
      key: `c-${l.payment_id}`, date: l.payment_date, kind: 'commission' as const, doc: l.receipt_no,
      particulars: `${l.customer_name}, bill ${l.bill_number ?? '—'}: ${l.basis === 'amount' ? 'fixed' : `${l.rate}%`} on ${money(l.collected)} collected`,
      debit: 0, credit: l.commission, receiptId: l.receipt_id, customerId: l.customer_id, order: `0-${l.receipt_no}`,
    })),
    ...payments.map(p => ({
      key: `p-${p.id}`, date: p.paid_on, kind: 'payment' as const, doc: p.reference || null,
      particulars: ['Paid', p.mode, p.notes].filter(Boolean).join(', '),
      debit: p.amount, credit: 0, order: `1-${p.created_at}`,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.order.localeCompare(b.order))

  let opening = 0
  let running = 0
  let debit = 0
  let credit = 0
  const rows: StaffLedgerRow[] = []
  for (const r of raw) {
    if (to && r.date > to) continue
    running = round2(running + r.credit - r.debit)
    if (from && r.date < from) { opening = running; continue }
    debit += r.debit
    credit += r.credit
    const { order: _order, ...rest } = r
    void _order
    rows.push({ ...rest, balance: running })
  }
  return { opening, rows, debit: round2(debit), credit: round2(credit), closing: round2(opening + credit - debit) }
}

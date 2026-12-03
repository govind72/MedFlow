import { createClient } from '@/lib/supabase/client'
import { toNumbers, todayIso } from '@/lib/accounts'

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

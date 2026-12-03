/**
 * Pure helpers for the Reports page: date ranges, bucketing and totals.
 * Dates are plain 'YYYY-MM-DD' strings in the user's local calendar.
 */

export type RangePreset = 'this_month' | 'last_month' | 'last_30' | 'this_quarter' | 'this_fy' | 'last_fy' | 'custom'

export const PRESETS: { id: RangePreset; label: string }[] = [
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'last_30', label: 'Last 30 days' },
  { id: 'this_quarter', label: 'This quarter' },
  { id: 'this_fy', label: 'This financial year' },
  { id: 'last_fy', label: 'Last financial year' },
  { id: 'custom', label: 'Custom' },
]

export interface DateRange { from: string; to: string }

const pad = (n: number) => String(n).padStart(2, '0')
export const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fromIso = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const addDays = (s: string, n: number) => { const d = fromIso(s); d.setDate(d.getDate() + n); return toIso(d) }
export const daysBetween = (a: string, b: string) => Math.round((fromIso(b).getTime() - fromIso(a).getTime()) / 86400000)

/** The date range a preset stands for, ending no later than today. */
export function presetRange(preset: Exclude<RangePreset, 'custom'>, today = new Date()): DateRange {
  const y = today.getFullYear(), m = today.getMonth()
  const t = toIso(today)
  const fyStart = m >= 3 ? y : y - 1 // Indian financial year starts 1 April
  switch (preset) {
    case 'this_month': return { from: toIso(new Date(y, m, 1)), to: t }
    case 'last_month': return { from: toIso(new Date(y, m - 1, 1)), to: toIso(new Date(y, m, 0)) }
    case 'last_30': return { from: addDays(t, -29), to: t }
    case 'this_quarter': return { from: toIso(new Date(y, Math.floor(m / 3) * 3, 1)), to: t }
    case 'this_fy': return { from: `${fyStart}-04-01`, to: t }
    case 'last_fy': return { from: `${fyStart - 1}-04-01`, to: `${fyStart}-03-31` }
  }
}

/** The period of the same length just before the given range, for comparisons. */
export function previousRange(r: DateRange): DateRange {
  const len = daysBetween(r.from, r.to) + 1
  return { from: addDays(r.from, -len), to: addDays(r.from, -1) }
}

const shiftMonths = (s: string, months: number) => {
  const d = fromIso(s)
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  return toIso(new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last)))
}

/** What the period is compared with, and how to say so. */
export function comparison(preset: RangePreset, r: DateRange): { range: DateRange; label: string } {
  const back = (m: number) => ({ from: shiftMonths(r.from, -m), to: shiftMonths(r.to, -m) })
  switch (preset) {
    case 'this_month': return { range: back(1), label: 'vs same days last month' }
    case 'last_month': return { range: back(1), label: 'vs the month before' }
    case 'this_quarter': return { range: back(3), label: 'vs same days last quarter' }
    case 'this_fy': return { range: back(12), label: 'vs same time last year' }
    case 'last_fy': return { range: back(12), label: 'vs the year before' }
    default: {
      const len = daysBetween(r.from, r.to) + 1
      return { range: previousRange(r), label: `vs previous ${len} ${len === 1 ? 'day' : 'days'}` }
    }
  }
}

export type Grain = 'day' | 'month'
/** Up to about two months is shown day by day; longer ranges month by month. */
export const grainFor = (r: DateRange): Grain => (daysBetween(r.from, r.to) <= 62 ? 'day' : 'month')

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function formatDay(s: string) { const d = fromIso(s); return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` }

export interface ReportOrder {
  order_date: string
  total_amount: number
  amount_received: number
  payment_status: 'Unpaid' | 'Partially Paid' | 'Paid'
  order_status: 'Pending' | 'Completed'
  customer_id: string
  customer_name: string
  customer_city: string | null
}
export interface ReportPayment { payment_date: string; amount: number }

export interface Bucket {
  key: string
  label: string
  orders: number
  billed: number
  collected: number
  outstanding: number
  pendingOrders: number
  completedOrders: number
}

/** Groups orders and payments into one row per day or month, with empty rows filled in. */
export function buildBuckets(range: DateRange, orders: ReportOrder[], payments: ReportPayment[]): Bucket[] {
  const grain = grainFor(range)
  const keyOf = (date: string) => (grain === 'day' ? date.slice(0, 10) : date.slice(0, 7))
  const map = new Map<string, Bucket>()
  let cursor = range.from
  while (cursor <= range.to) {
    const key = keyOf(cursor)
    if (!map.has(key)) {
      const d = fromIso(cursor)
      const label = grain === 'day' ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`
      map.set(key, { key, label, orders: 0, billed: 0, collected: 0, outstanding: 0, pendingOrders: 0, completedOrders: 0 })
    }
    cursor = grain === 'day' ? addDays(cursor, 1) : toIso(new Date(fromIso(cursor).getFullYear(), fromIso(cursor).getMonth() + 1, 1))
  }
  for (const o of orders) {
    const b = map.get(keyOf(o.order_date))
    if (!b) continue
    b.orders++
    b.billed += Number(o.total_amount) || 0
    b.outstanding += Math.max(0, (Number(o.total_amount) || 0) - (Number(o.amount_received) || 0))
    if (o.order_status === 'Completed') b.completedOrders++
    else b.pendingOrders++
  }
  for (const p of payments) {
    const b = map.get(keyOf(p.payment_date))
    if (b) b.collected += Number(p.amount) || 0
  }
  return [...map.values()]
}

export interface TopBuyer { customer_id: string; name: string; city: string | null; billed: number; orders: number }
export function topBuyers(orders: ReportOrder[], limit = 5): TopBuyer[] {
  const map = new Map<string, TopBuyer>()
  for (const o of orders) {
    const t = map.get(o.customer_id) ?? { customer_id: o.customer_id, name: o.customer_name, city: o.customer_city, billed: 0, orders: 0 }
    t.billed += Number(o.total_amount) || 0
    t.orders++
    map.set(o.customer_id, t)
  }
  return [...map.values()].sort((a, b) => b.billed - a.billed).slice(0, limit)
}

/** Percentage change, or null when there is nothing to compare with. */
export function pctChange(now: number, before: number): number | null {
  if (!before) return null
  return Math.round(((now - before) / before) * 1000) / 10
}

/** Builds a CSV file and starts the download. */
export function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [header, ...rows].map(r => r.map(esc).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

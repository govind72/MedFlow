import { createClient } from '@/lib/supabase/client'
import { round2 } from '@/lib/accounts'

/** One medicine line as sent to create_invoice(). */
export interface InvoiceLineInput {
  product_id: string
  quantity: number
  free_qty: number
  rate: number
  discount_pct: number
  gst_pct: number
  batch_no?: string
  expiry_date?: string | null
}

export interface InvoiceTotals {
  lines: { taxable: number; gst: number; total: number }[]
  taxable: number
  gst: number
  cgst: number
  sgst: number
  igst: number
  grand: number
  roundOff: number
  total: number
  /** GST split by rate, for the summary beside the lines. */
  byRate: { rate: number; taxable: number; gst: number }[]
}

const num = (n: number) => (Number.isFinite(n) ? n : 0)

/** Same arithmetic as create_invoice() in the database, so the screen matches the saved bill. */
export function computeInvoice(lines: Pick<InvoiceLineInput, 'quantity' | 'rate' | 'discount_pct' | 'gst_pct'>[], interstate: boolean): InvoiceTotals {
  const out = lines.map(l => {
    const taxable = round2(num(l.quantity) * num(l.rate) * (1 - num(l.discount_pct) / 100))
    const gst = round2((taxable * num(l.gst_pct)) / 100)
    return { taxable, gst, total: round2(taxable + gst), rate: num(l.gst_pct) }
  })
  const taxable = round2(out.reduce((s, l) => s + l.taxable, 0))
  const gst = round2(out.reduce((s, l) => s + l.gst, 0))
  const grand = round2(taxable + gst)
  const total = Math.round(grand)
  const cgst = interstate ? 0 : round2(gst / 2)
  const rates = new Map<number, { rate: number; taxable: number; gst: number }>()
  for (const l of out) {
    if (!l.taxable) continue
    const r = rates.get(l.rate) ?? { rate: l.rate, taxable: 0, gst: 0 }
    r.taxable = round2(r.taxable + l.taxable)
    r.gst = round2(r.gst + l.gst)
    rates.set(l.rate, r)
  }
  return {
    lines: out.map(({ taxable: t, gst: g, total: tt }) => ({ taxable: t, gst: g, total: tt })),
    taxable, gst, cgst, sgst: interstate ? 0 : round2(gst - cgst), igst: interstate ? gst : 0,
    grand, roundOff: round2(total - grand), total,
    byRate: [...rates.values()].sort((a, b) => a.rate - b.rate),
  }
}

/** True when the customer is in another state (IGST). GSTIN state codes first, then state names. */
export function isInterstate(biz: { gst_number?: string | null; state?: string | null } | null, cust: { gst_number?: string | null; state?: string | null } | null): boolean {
  const code = (g?: string | null) => (g && /^\d{2}/.test(g) ? g.slice(0, 2) : null)
  const a = code(biz?.gst_number), b = code(cust?.gst_number)
  if (a && b) return a !== b
  const sa = biz?.state?.trim().toLowerCase(), sb = cust?.state?.trim().toLowerCase()
  if (sa && sb) return sa !== sb
  return false
}

export async function createInvoice(input: {
  customerId: string; date: string; billNumber?: string; items: InvoiceLineInput[]
  logisticsCompanyId?: string | null; logisticsServiceId?: string | null; courierDetails?: string | null
}): Promise<{ data: { id: string; bill_number: string; total: number }; error?: undefined } | { data?: undefined; error: string }> {
  const { data, error } = await createClient().rpc('create_invoice', {
    p_customer_id: input.customerId,
    p_invoice_date: input.date,
    p_bill_number: input.billNumber?.trim() || null,
    p_items: input.items.map(i => ({ ...i, batch_no: i.batch_no?.trim() || null, expiry_date: i.expiry_date || null })),
    p_logistics_company_id: input.logisticsCompanyId || null,
    p_logistics_service_id: input.logisticsServiceId || null,
    p_courier_details: input.courierDetails || null,
  })
  if (error) {
    if (/Could not find the function|function .* does not exist/i.test(error.message)) {
      return { error: 'GST invoices aren’t set up yet. Run the staff and invoices database update first.' }
    }
    return { error: error.message.replace(/^.*?ERROR:\s*/i, '') }
  }
  return { data: data as { id: string; bill_number: string; total: number } }
}

/** Expiry typed as a month (YYYY-MM) is stored as that month's last day. */
export function expiryFromMonth(ym: string): string | null {
  if (!/^\d{4}-\d{2}$/.test(ym)) return null
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/** "05/28" style expiry for print. */
export function fmtExpiry(iso: string | null | undefined): string {
  if (!iso) return '—'
  return `${iso.slice(5, 7)}/${iso.slice(2, 4)}`
}

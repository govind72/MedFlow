import { createClient } from '@/lib/supabase/client'
import { fmtDate, money, whatsappLink } from '@/lib/accounts'

/** The order message used until a business writes its own in Settings. */
export const DEFAULT_ORDER_TEMPLATE = `Dear {customer},

Thank you for your order. Here are the details:

Bill no: {bill_no}
Bill date: {bill_date}
Amount: {amount}
Courier: {courier}
Service: {service}
Tracking ID: {tracking_id}
Track here: {tracking_link}
MR: {mr}

For any questions, WhatsApp us on {business_whatsapp}.

Regards,
{business}`

/** Placeholders a business can use in its order message, with what each one becomes. */
export const ORDER_PLACEHOLDERS: { key: string; label: string; example: string }[] = [
  { key: 'customer', label: 'Customer name', example: 'City Care Pharmacy' },
  { key: 'bill_no', label: 'Bill number', example: 'BILL-990' },
  { key: 'bill_date', label: 'Bill date', example: '05 Dec 2026' },
  { key: 'amount', label: 'Bill amount', example: '₹12,500.00' },
  { key: 'courier', label: 'Delivery partner', example: 'DTDC' },
  { key: 'service', label: 'Delivery service', example: 'Express' },
  { key: 'tracking_id', label: 'Tracking / AWB number', example: 'AWB-123456' },
  { key: 'tracking_link', label: 'Tracking link', example: 'https://www.dtdc.in/tracking' },
  { key: 'mr', label: 'MR name', example: 'Ravi Kumar' },
  { key: 'business', label: 'Your business name', example: 'MedFlow Pharma' },
  { key: 'business_whatsapp', label: 'Your WhatsApp number', example: '+91 98765 43210' },
]

export type OrderMessageValues = Partial<Record<(typeof ORDER_PLACEHOLDERS)[number]['key'], string | null | undefined>>

/**
 * Fill in a message template. A line whose placeholders are all empty is
 * dropped (no "Tracking ID:" line when there is no tracking yet), and runs of
 * blank lines are squeezed to one.
 */
export function fillTemplate(template: string, values: OrderMessageValues): string {
  const lines = template.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  for (const line of lines) {
    const keys = [...line.matchAll(/\{(\w+)\}/g)].map(m => m[1])
    const filled = line.replace(/\{(\w+)\}/g, (_, k: string) => (values[k] ?? '').toString().trim())
    if (keys.length > 0 && keys.every(k => !(values[k] ?? '').toString().trim())) continue
    out.push(filled)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** "+91 98765 43210" for a stored number. */
export function formatWhatsApp(n: string | null | undefined): string {
  const d = (n ?? '').replace(/\D/g, '')
  if (!d) return ''
  const local = d.slice(-10)
  const cc = d.length > 10 ? d.slice(0, d.length - 10) : '91'
  return `+${cc} ${local.slice(0, 5)} ${local.slice(5)}`
}

/** A tracking link: the partner's link with the AWB put in where it says {awb}, or added to the end. */
export function trackingLink(url: string | null | undefined, awb: string | null | undefined): string {
  if (!url) return ''
  if (!awb) return url
  if (url.includes('{awb}')) return url.replace('{awb}', encodeURIComponent(awb))
  return url
}

/** Everything needed to write one order's WhatsApp message. */
export interface OrderMessage {
  orderId: string
  customerName: string
  /** The number the message goes to: the customer's WhatsApp number, else their mobile. */
  to: string
  text: string
  link: string
  sentAt: string | null
}

/** Load an order with its customer, partner, MR and the business's template, and build the message. */
export async function buildOrderMessage(orderId: string): Promise<{ data: OrderMessage | null; error: string | null }> {
  const sb = createClient()
  const { data: o, error } = await sb.from('orders')
    .select('id, business_id, bill_number, order_date, total_amount, courier_details, logistics_company_id, logistics_service_id, staff_id, whatsapp_sent_at, customers(business_name, mobile, whatsapp_number)')
    .eq('id', orderId).single()
  if (error || !o) return { data: null, error: error?.message ?? 'Order not found.' }
  const row = o as unknown as {
    business_id: string; bill_number: string | null; order_date: string; total_amount: number; courier_details: string | null
    logistics_company_id: string | null; logistics_service_id: string | null; staff_id: string | null; whatsapp_sent_at: string | null
    customers: { business_name: string; mobile: string; whatsapp_number: string | null } | null
  }
  const [biz, partner, service, staff] = await Promise.all([
    sb.from('businesses').select('name, phone, whatsapp_number, whatsapp_order_template').eq('id', row.business_id).single(),
    row.logistics_company_id ? sb.from('logistics_companies').select('name, tracking_url').eq('id', row.logistics_company_id).single() : Promise.resolve({ data: null }),
    row.logistics_service_id ? sb.from('logistics_services').select('name').eq('id', row.logistics_service_id).single() : Promise.resolve({ data: null }),
    row.staff_id ? sb.from('staff').select('name').eq('id', row.staff_id).single() : Promise.resolve({ data: null }),
  ])
  const b = biz.data as { name: string; phone: string | null; whatsapp_number: string | null; whatsapp_order_template: string | null } | null
  const p = partner.data as { name: string; tracking_url: string | null } | null
  const cust = row.customers
  const to = cust?.whatsapp_number || cust?.mobile || ''
  const text = fillTemplate(b?.whatsapp_order_template || DEFAULT_ORDER_TEMPLATE, {
    customer: cust?.business_name,
    bill_no: row.bill_number,
    bill_date: fmtDate(row.order_date),
    amount: money(Number(row.total_amount)),
    courier: p?.name,
    service: (service.data as { name: string } | null)?.name,
    tracking_id: row.courier_details,
    tracking_link: trackingLink(p?.tracking_url, row.courier_details),
    mr: (staff.data as { name: string } | null)?.name,
    business: b?.name,
    business_whatsapp: formatWhatsApp(b?.whatsapp_number || b?.phone),
  })
  return {
    data: { orderId, customerName: cust?.business_name ?? '', to, text, link: whatsappLink(to, text), sentAt: row.whatsapp_sent_at },
    error: null,
  }
}

/** Note that the message was opened in WhatsApp (best effort; it can't tell if it was really sent). */
export async function markOrderMessageSent(orderId: string) {
  await createClient().from('orders').update({ whatsapp_sent_at: new Date().toISOString() }).eq('id', orderId)
}

'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Customer, Order, OrderItem } from '@/lib/types/database'
import { PrintDocument, PartyBlock, printTh, printTd } from '@/components/accounts/PrintDocument'
import { amountInWords, fmtDate, money, round2, toNumbers } from '@/lib/accounts'
import { fmtExpiry } from '@/lib/invoice'

const ITEM_NUM: (keyof OrderItem)[] = ['quantity', 'free_qty', 'unit_price', 'mrp', 'discount_pct', 'gst_pct', 'taxable_amount', 'gst_amount', 'line_total']
const ORDER_NUM: (keyof Order)[] = ['total_amount', 'taxable_amount', 'gst_amount', 'round_off']

/** GST tax invoice: medicine lines with batch and expiry, HSN summary, CGST/SGST or IGST. */
export default function InvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  const [order, setOrder] = useState<Order | null>(null)
  const [items, setItems] = useState<OrderItem[]>([])
  const [c, setC] = useState<Customer | null>(null)
  const [staffName, setStaffName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    sb.from('orders').select('*').eq('id', id).single().then(async ({ data, error: err }) => {
      if (err || !data) { setError('Invoice not found.'); setLoading(false); return }
      const o = toNumbers(data as Order, ORDER_NUM)
      if (!o.has_items) { setError('This bill was saved without medicine lines, so there is no GST invoice to print. Open the customer’s statement instead.'); setLoading(false); return }
      const [it, cust, st] = await Promise.all([
        sb.from('order_items').select('*').eq('order_id', id).order('sort_order'),
        sb.from('customers').select('*').eq('id', o.customer_id).single(),
        o.staff_id ? sb.from('staff').select('name').eq('id', o.staff_id).single() : Promise.resolve({ data: null }),
      ])
      setOrder(o)
      setItems(((it.data ?? []) as OrderItem[]).map(r => toNumbers(r, ITEM_NUM)))
      setC(cust.data as Customer)
      setStaffName((st.data as { name: string } | null)?.name ?? null)
      setLoading(false)
    })
  }, [id])

  const inter = !!order?.is_interstate
  const hsn = useMemo(() => {
    const m = new Map<string, { hsn: string; rate: number; qty: number; taxable: number; gst: number }>()
    for (const i of items) {
      const k = `${i.hsn_code ?? '—'}|${i.gst_pct ?? 0}`
      const r = m.get(k) ?? { hsn: i.hsn_code ?? '—', rate: i.gst_pct ?? 0, qty: 0, taxable: 0, gst: 0 }
      r.qty += i.quantity + (i.free_qty ?? 0)
      r.taxable = round2(r.taxable + (i.taxable_amount ?? 0))
      r.gst = round2(r.gst + (i.gst_amount ?? 0))
      m.set(k, r)
    }
    return [...m.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate)
  }, [items])

  const gst = order?.gst_amount ?? 0
  const cgst = round2(gst / 2)
  const totalQty = items.reduce((s, i) => s + i.quantity, 0)
  const totalFree = items.reduce((s, i) => s + (i.free_qty ?? 0), 0)

  return (
    <PrintDocument title="Tax Invoice" docNo={order?.bill_number} docDate={order ? fmtDate(order.order_date) : null} loading={loading} error={error}
      footerNote="Certified that the particulars given above are true and correct. Goods once sold will be taken back only as per our return policy.">
      {order && c && (
        <>
          <div className="grid grid-cols-[1fr_auto] gap-4">
            <PartyBlock label="Bill to" c={c} />
            <div className="rounded-lg p-3 text-[12px] grid gap-1" style={{ border: '1px solid #cbd5e1', minWidth: 210 }}>
              <div><span style={{ color: '#64748b' }}>Invoice no:</span> <strong className="font-mono">{order.bill_number}</strong></div>
              <div><span style={{ color: '#64748b' }}>Date:</span> {fmtDate(order.order_date)}</div>
              <div><span style={{ color: '#64748b' }}>Place of supply:</span> {c.state ?? '—'}{c.gst_number && /^\d{2}/.test(c.gst_number) ? ` (${c.gst_number.slice(0, 2)})` : ''}</div>
              <div><span style={{ color: '#64748b' }}>Supply:</span> {inter ? 'Inter-state (IGST)' : 'Intra-state (CGST + SGST)'}</div>
              {staffName && <div><span style={{ color: '#64748b' }}>MR:</span> {staffName}</div>}
            </div>
          </div>

          <table className="mt-5 w-full border-collapse tabular-nums text-[11.5px]">
            <thead>
              <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                <th className={`${printTh} text-right`}>#</th>
                <th className={printTh}>Product</th>
                <th className={printTh}>HSN</th>
                <th className={printTh}>Batch</th>
                <th className={printTh}>Exp</th>
                <th className={`${printTh} text-right`}>Qty</th>
                <th className={`${printTh} text-right`}>Free</th>
                <th className={`${printTh} text-right`}>MRP</th>
                <th className={`${printTh} text-right`}>Rate</th>
                <th className={`${printTh} text-right`}>Disc%</th>
                <th className={`${printTh} text-right`}>Taxable</th>
                <th className={`${printTh} text-right`}>GST%</th>
                <th className={`${printTh} text-right`}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i, idx) => (
                <tr key={i.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td className={`${printTd} text-right`} style={{ color: '#64748b' }}>{idx + 1}</td>
                  <td className={printTd}>
                    <strong>{i.product_name}</strong>{i.pack_size ? <span style={{ color: '#475569' }}> · {i.pack_size}</span> : null}
                    {i.salt ? <div className="text-[10.5px]" style={{ color: '#64748b' }}>{i.salt}</div> : null}
                  </td>
                  <td className={printTd}>{i.hsn_code ?? '—'}</td>
                  <td className={`${printTd} font-mono`}>{i.batch_no ?? '—'}</td>
                  <td className={printTd}>{fmtExpiry(i.expiry_date)}</td>
                  <td className={`${printTd} text-right`}>{i.quantity}</td>
                  <td className={`${printTd} text-right`}>{i.free_qty || '—'}</td>
                  <td className={`${printTd} text-right`}>{i.mrp ? i.mrp.toFixed(2) : '—'}</td>
                  <td className={`${printTd} text-right`}>{i.unit_price.toFixed(2)}</td>
                  <td className={`${printTd} text-right`}>{i.discount_pct ? i.discount_pct : '—'}</td>
                  <td className={`${printTd} text-right`}>{(i.taxable_amount ?? 0).toFixed(2)}</td>
                  <td className={`${printTd} text-right`}>{i.gst_pct ?? 0}</td>
                  <td className={`${printTd} text-right font-semibold`}>{((i.taxable_amount ?? 0) + (i.gst_amount ?? 0)).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                <td className={printTd} colSpan={5}><strong>{items.length} {items.length === 1 ? 'item' : 'items'}</strong></td>
                <td className={`${printTd} text-right font-bold`}>{totalQty}</td>
                <td className={`${printTd} text-right font-bold`}>{totalFree || '—'}</td>
                <td className={printTd} colSpan={3} />
                <td className={`${printTd} text-right font-bold`}>{(order.taxable_amount ?? 0).toFixed(2)}</td>
                <td className={printTd} />
                <td className={`${printTd} text-right font-bold`}>{round2((order.taxable_amount ?? 0) + gst).toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>

          <div className="mt-4 grid grid-cols-[1fr_250px] gap-5 items-start">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: '#64748b' }}>HSN summary</div>
              <table className="w-full border-collapse tabular-nums text-[11px]">
                <thead>
                  <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                    <th className={printTh}>HSN</th><th className={`${printTh} text-right`}>GST%</th><th className={`${printTh} text-right`}>Qty</th>
                    <th className={`${printTh} text-right`}>Taxable</th>
                    {inter ? <th className={`${printTh} text-right`}>IGST</th> : <><th className={`${printTh} text-right`}>CGST</th><th className={`${printTh} text-right`}>SGST</th></>}
                  </tr>
                </thead>
                <tbody>
                  {hsn.map(h => (
                    <tr key={`${h.hsn}-${h.rate}`} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td className={printTd}>{h.hsn}</td><td className={`${printTd} text-right`}>{h.rate}</td><td className={`${printTd} text-right`}>{h.qty}</td>
                      <td className={`${printTd} text-right`}>{h.taxable.toFixed(2)}</td>
                      {inter ? <td className={`${printTd} text-right`}>{h.gst.toFixed(2)}</td>
                        : <><td className={`${printTd} text-right`}>{round2(h.gst / 2).toFixed(2)}</td><td className={`${printTd} text-right`}>{round2(h.gst - round2(h.gst / 2)).toFixed(2)}</td></>}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 italic text-[12px]" style={{ color: '#334155' }}>{amountInWords(order.total_amount)}</p>
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-[12px] tabular-nums rounded-lg p-3" style={{ border: '1px solid #cbd5e1' }}>
              <dt style={{ color: '#475569' }}>Taxable value</dt><dd className="text-right">{money(order.taxable_amount ?? 0)}</dd>
              {inter ? <><dt style={{ color: '#475569' }}>IGST</dt><dd className="text-right">{money(gst)}</dd></>
                : <><dt style={{ color: '#475569' }}>CGST</dt><dd className="text-right">{money(cgst)}</dd><dt style={{ color: '#475569' }}>SGST</dt><dd className="text-right">{money(round2(gst - cgst))}</dd></>}
              <dt style={{ color: '#475569' }}>Round off</dt><dd className="text-right">{money(order.round_off ?? 0)}</dd>
              <dt className="pt-1.5 mt-1 text-[13px] font-bold" style={{ borderTop: '1px solid #cbd5e1' }}>Invoice total</dt>
              <dd className="pt-1.5 mt-1 text-right text-[15px] font-extrabold" style={{ borderTop: '1px solid #cbd5e1' }}>{money(order.total_amount)}</dd>
            </dl>
          </div>
        </>
      )}
    </PrintDocument>
  )
}

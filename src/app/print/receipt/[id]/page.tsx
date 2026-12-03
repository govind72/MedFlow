'use client'

import React, { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Customer } from '@/lib/types/database'
import { PrintDocument, PartyBlock, printTh, printTd } from '@/components/accounts/PrintDocument'
import { type Receipt, amountInWords, fmtDate, money, toNumbers } from '@/lib/accounts'

type Line = { amount: number; payment_type: string; orders: { bill_number: string | null; order_date: string; total_amount: number } | null; customer_notes: { note_no: string; note_date: string } | null }

export default function ReceiptPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  const [r, setR] = useState<Receipt | null>(null)
  const [c, setC] = useState<Customer | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    sb.from('receipts').select('*').eq('id', id).single().then(async ({ data, error: err }) => {
      if (err || !data) { setError('Receipt not found.'); setLoading(false); return }
      const rec = toNumbers(data as Receipt, ['amount'])
      const [cust, pay] = await Promise.all([
        sb.from('customers').select('*').eq('id', rec.customer_id).single(),
        sb.from('payments').select('amount, payment_type, orders(bill_number, order_date, total_amount), customer_notes!payments_debit_note_id_fkey(note_no, note_date)').eq('receipt_id', id),
      ])
      setR(rec); setC(cust.data as Customer)
      setLines(((pay.data ?? []) as unknown as Line[]).map(l => ({ ...l, amount: Number(l.amount) })))
      setLoading(false)
    })
  }, [id])

  const allocated = lines.reduce((s, l) => s + l.amount, 0)
  const advance = r ? r.amount - allocated : 0
  const cancelled = r?.status === 'Cancelled'

  return (
    <PrintDocument title={cancelled ? 'Receipt (Cancelled)' : 'Payment Receipt'} docNo={r?.receipt_no} docDate={r ? fmtDate(r.receipt_date) : null} loading={loading} error={error}>
      {r && c && (
        <>
          <PartyBlock label="Received from" c={c} />
          <div className="mt-4 rounded-lg p-4" style={{ background: '#f0f9f9', border: '1px solid #b6dcdc' }}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-[12px] font-semibold uppercase tracking-wider" style={{ color: '#0a5c5f' }}>Amount received</span>
              <span className="text-[22px] font-extrabold tabular-nums" style={{ color: '#0a5c5f', textDecoration: cancelled ? 'line-through' : undefined }}>{money(r.amount)}</span>
            </div>
            <div className="mt-1 text-[12px] italic" style={{ color: '#334155' }}>{amountInWords(r.amount)}</div>
            <div className="mt-2 text-[12px]" style={{ color: '#334155' }}>
              Mode: <strong>{r.mode ?? 'Not recorded'}</strong>{r.reference ? <> · Ref: <strong>{r.reference}</strong></> : null}{r.notes ? <> · {r.notes}</> : null}
            </div>
            {cancelled && <div className="mt-2 text-[12px] font-bold" style={{ color: '#be123c' }}>Cancelled{r.cancel_reason ? `: ${r.cancel_reason}` : ''}</div>}
          </div>

          {!cancelled && (
            <table className="mt-5 w-full border-collapse tabular-nums">
              <thead>
                <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                  <th className={printTh}>Against</th><th className={printTh}>Date</th>
                  <th className={`${printTh} text-right`}>Bill amount</th><th className={`${printTh} text-right`}>Adjusted</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td className={`${printTd} font-mono`}>{l.orders ? (l.orders.bill_number ?? 'Bill') : l.customer_notes?.note_no === 'OPENING' ? 'Opening balance' : l.customer_notes?.note_no}</td>
                    <td className={printTd}>{fmtDate(l.orders?.order_date ?? l.customer_notes?.note_date)}</td>
                    <td className={`${printTd} text-right`}>{l.orders ? money(Number(l.orders.total_amount)) : ''}</td>
                    <td className={`${printTd} text-right font-semibold`}>{money(l.amount)}</td>
                  </tr>
                ))}
                {advance > 0.004 && (
                  <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td className={printTd} colSpan={3}>On account (advance)</td>
                    <td className={`${printTd} text-right font-semibold`}>{money(advance)}</td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: '1.5px solid #0f172a', fontWeight: 700 }}>
                  <td className={printTd} colSpan={3}>Total</td><td className={`${printTd} text-right`}>{money(r.amount)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </>
      )}
    </PrintDocument>
  )
}

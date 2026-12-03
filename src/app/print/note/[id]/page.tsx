'use client'

import React, { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Business, Customer } from '@/lib/types/database'
import { PrintDocument, PartyBlock, printTh, printTd, useBusinessProfile } from '@/components/accounts/PrintDocument'
import { type CustomerNote, amountInWords, fmtDate, money, toNumbers } from '@/lib/accounts'

/** Same state → CGST + SGST; different state (or unknown GSTIN state) → IGST. Uses the first 2 digits of GSTIN when present. */
function isInterState(biz: Business | null, c: Customer | null) {
  const code = (g?: string | null) => (g && /^\d{2}/.test(g) ? g.slice(0, 2) : null)
  const a = code(biz?.gst_number), b = code(c?.gst_number)
  if (a && b) return a !== b
  if (biz?.state && c?.state) return biz.state.trim().toLowerCase() !== c.state.trim().toLowerCase()
  return false
}

export default function NotePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  const biz = useBusinessProfile()
  const [n, setN] = useState<CustomerNote | null>(null)
  const [c, setC] = useState<Customer | null>(null)
  const [bill, setBill] = useState<{ bill_number: string | null; order_date: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    sb.from('customer_notes').select('*').eq('id', id).single().then(async ({ data, error: err }) => {
      if (err || !data) { setError('Note not found.'); setLoading(false); return }
      const note = toNumbers(data as CustomerNote, ['amount', 'taxable_amount', 'gst_amount', 'gst_pct'])
      const [cust, ord] = await Promise.all([
        sb.from('customers').select('*').eq('id', note.customer_id).single(),
        note.order_id ? sb.from('orders').select('bill_number, order_date').eq('id', note.order_id).single() : Promise.resolve({ data: null }),
      ])
      setN(note); setC(cust.data as Customer); setBill(ord.data as typeof bill)
      setLoading(false)
    })
  }, [id])

  const credit = n?.note_type === 'credit'
  const inter = isInterState(biz, c)
  const cancelled = n?.status === 'Cancelled'
  const title = `${credit ? 'Credit' : 'Debit'} Note${cancelled ? ' (Cancelled)' : ''}`

  return (
    <PrintDocument title={title} docNo={n?.note_no} docDate={n ? fmtDate(n.note_date) : null} loading={loading} error={error}
      footerNote={credit ? 'This credit has been adjusted in your account with us.' : 'This amount has been added to your account with us.'}>
      {n && c && (
        <>
          <div className="grid grid-cols-[1fr_auto] gap-4">
            <PartyBlock label={credit ? 'Issued to' : 'Charged to'} c={c} />
            <div className="rounded-lg p-3 text-[12px]" style={{ border: '1px solid #cbd5e1', minWidth: 200 }}>
              <div><span style={{ color: '#64748b' }}>Reason:</span> <strong>{n.reason}</strong></div>
              {bill && <div className="mt-1"><span style={{ color: '#64748b' }}>Against bill:</span> <strong className="font-mono">{bill.bill_number ?? '—'}</strong> dated {fmtDate(bill.order_date)}</div>}
              <div className="mt-1"><span style={{ color: '#64748b' }}>Place of supply:</span> {c.state ?? '—'}</div>
            </div>
          </div>

          <table className="mt-5 w-full border-collapse tabular-nums">
            <thead>
              <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                <th className={printTh}>Description</th><th className={`${printTh} text-right`}>Taxable value</th>
                {n.gst_pct > 0 && (inter
                  ? <th className={`${printTh} text-right`}>IGST {n.gst_pct}%</th>
                  : <><th className={`${printTh} text-right`}>CGST {n.gst_pct / 2}%</th><th className={`${printTh} text-right`}>SGST {n.gst_pct / 2}%</th></>)}
                <th className={`${printTh} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td className={printTd}>{n.reason}{n.notes ? <div className="text-[11px]" style={{ color: '#475569' }}>{n.notes}</div> : null}</td>
                <td className={`${printTd} text-right`}>{money(n.taxable_amount)}</td>
                {n.gst_pct > 0 && (inter
                  ? <td className={`${printTd} text-right`}>{money(n.gst_amount)}</td>
                  : <><td className={`${printTd} text-right`}>{money(n.gst_amount / 2)}</td><td className={`${printTd} text-right`}>{money(n.gst_amount / 2)}</td></>)}
                <td className={`${printTd} text-right font-bold`}>{money(n.amount)}</td>
              </tr>
            </tbody>
          </table>
          <div className="mt-3 flex justify-between gap-4 text-[12px]">
            <span className="italic" style={{ color: '#334155' }}>{amountInWords(n.amount)}</span>
            <span className="text-[15px] font-extrabold tabular-nums" style={{ textDecoration: cancelled ? 'line-through' : undefined }}>{money(n.amount)}</span>
          </div>
          {cancelled && <p className="mt-3 text-[12px] font-bold" style={{ color: '#be123c' }}>Cancelled{n.cancel_reason ? `: ${n.cancel_reason}` : ''}</p>}
        </>
      )}
    </PrintDocument>
  )
}

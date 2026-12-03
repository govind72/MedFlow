'use client'

import React, { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { Customer } from '@/lib/types/database'
import { PrintDocument, PartyBlock, printTh, printTd } from '@/components/accounts/PrintDocument'
import { type LedgerEntry, type OpenItem, ENTRY_LABEL, LEDGER_NUM, buildStatement, drCr, fetchOpenItems, fmtDate, money, toNumbers, todayIso } from '@/lib/accounts'

export default function StatementPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  return <Suspense><Statement id={id} /></Suspense>
}

function Statement({ id }: { id: string }) {
  const sp = useSearchParams()
  const from = sp.get('from') || null
  const to = sp.get('to') || null
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [items, setItems] = useState<OpenItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from('customers').select('*').eq('id', id).single(),
      sb.from('v_customer_ledger').select('*').eq('customer_id', id),
      fetchOpenItems(id),
    ]).then(([c, l, oi]) => {
      if (c.error || !c.data) setError('Customer not found.')
      else if (l.error) setError(l.error.message)
      else {
        setCustomer(c.data as Customer)
        setEntries(((l.data ?? []) as LedgerEntry[]).map(r => toNumbers(r, LEDGER_NUM)))
        setItems(oi)
      }
      setLoading(false)
    })
  }, [id])

  const st = useMemo(() => buildStatement(entries, from, to), [entries, from, to])
  const period = from ? `${fmtDate(from)} to ${fmtDate(to ?? todayIso())}` : `Up to ${fmtDate(to ?? todayIso())}`
  const ageing = useMemo(() => {
    const b = { a: 0, b: 0, c: 0, d: 0 }
    for (const i of items) { if (i.age_days <= 30) b.a += i.due; else if (i.age_days <= 60) b.b += i.due; else if (i.age_days <= 90) b.c += i.due; else b.d += i.due }
    return b
  }, [items])

  return (
    <PrintDocument title="Statement of Account" docNo={customer?.business_name ?? null} docDate={period} loading={loading} error={error}
      footerNote="Please check this statement against your books and tell us about any difference within 7 days. Dr = amount payable by you; Cr = advance held by us.">
      {customer && (
        <>
          <div className="grid grid-cols-[1fr_auto] gap-4 items-stretch">
            <PartyBlock c={customer} />
            <div className="rounded-lg p-3 text-right" style={{ border: '1px solid #cbd5e1', minWidth: 190 }}>
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#64748b' }}>Closing balance</div>
              <div className="text-[18px] font-extrabold tabular-nums" style={{ color: st.closing > 0 ? '#be123c' : '#047857' }}>{drCr(st.closing)}</div>
              <div className="text-[11px]" style={{ color: '#475569' }}>as on {fmtDate(to ?? todayIso())}</div>
            </div>
          </div>

          <table className="mt-5 w-full border-collapse tabular-nums">
            <thead>
              <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                <th className={printTh}>Date</th><th className={printTh}>Particulars</th><th className={printTh}>Doc No.</th>
                <th className={`${printTh} text-right`}>Debit</th><th className={`${printTh} text-right`}>Credit</th><th className={`${printTh} text-right`}>Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td className={printTd}>{from ? fmtDate(from) : ''}</td><td className={`${printTd} font-semibold`} colSpan={4}>Opening balance</td>
                <td className={`${printTd} text-right font-semibold`}>{drCr(st.opening)}</td>
              </tr>
              {st.rows.map(r => (
                <tr key={`${r.entry_type}-${r.ref_id}`} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td className={`${printTd} whitespace-nowrap`}>{fmtDate(r.entry_date)}</td>
                  <td className={printTd}>{r.entry_type === 'bill' ? ENTRY_LABEL.bill : r.narration}</td>
                  <td className={`${printTd} font-mono whitespace-nowrap`}>{r.doc_no ?? ''}</td>
                  <td className={`${printTd} text-right whitespace-nowrap`}>{r.debit ? money(r.debit) : ''}</td>
                  <td className={`${printTd} text-right whitespace-nowrap`}>{r.credit ? money(r.credit) : ''}</td>
                  <td className={`${printTd} text-right whitespace-nowrap`}>{drCr(r.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '1.5px solid #0f172a', fontWeight: 700 }}>
                <td className={printTd} colSpan={3}>Total</td>
                <td className={`${printTd} text-right`}>{money(st.debit)}</td>
                <td className={`${printTd} text-right`}>{money(st.credit)}</td>
                <td className={`${printTd} text-right`}>{drCr(st.closing)}</td>
              </tr>
            </tfoot>
          </table>

          {items.length > 0 && (
            <div className="mt-6" style={{ breakInside: 'avoid' }}>
              <div className="text-[11px] font-bold uppercase tracking-wider mb-1.5" style={{ color: '#475569' }}>Outstanding bills as on today</div>
              <table className="w-full border-collapse tabular-nums">
                <thead>
                  <tr style={{ background: '#f1f5f9' }}>
                    <th className={printTh}>Doc No.</th><th className={printTh}>Date</th><th className={printTh}>Due by</th>
                    <th className={`${printTh} text-right`}>Amount</th><th className={`${printTh} text-right`}>Pending</th><th className={`${printTh} text-right`}>Days</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map(i => (
                    <tr key={i.item_id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td className={`${printTd} font-mono`}>{i.doc_no}</td><td className={printTd}>{fmtDate(i.doc_date)}</td><td className={printTd}>{fmtDate(i.due_date)}</td>
                      <td className={`${printTd} text-right`}>{money(i.amount)}</td><td className={`${printTd} text-right font-semibold`}>{money(i.due)}</td>
                      <td className={`${printTd} text-right`}>{Math.max(0, i.age_days)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                {[['0–30 days', ageing.a], ['31–60 days', ageing.b], ['61–90 days', ageing.c], ['Over 90 days', ageing.d]].map(([l, v]) => (
                  <div key={l as string} className="rounded-md py-1.5" style={{ border: '1px solid #cbd5e1' }}>
                    <div className="text-[10px] font-bold uppercase" style={{ color: '#64748b' }}>{l}</div>
                    <div className="font-bold tabular-nums">{money(v as number)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </PrintDocument>
  )
}

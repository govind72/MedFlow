'use client'

import React, { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { PrintDocument, printTh, printTd } from '@/components/accounts/PrintDocument'
import { owedWords } from '@/components/staff/StaffLedgerTab'
import { fmtDate, money, toNumbers, todayIso } from '@/lib/accounts'
import { type CommissionLine, type Staff, type StaffPayment, buildStaffLedger, staffError } from '@/lib/staff'

/** An MR's ledger on A4: commission earned, payments made and the balance still to pay. */
export default function StaffLedgerPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  return <Suspense><Ledger id={id} /></Suspense>
}

function Ledger({ id }: { id: string }) {
  const sp = useSearchParams()
  const from = sp.get('from') || null
  const to = sp.get('to') || null
  const [staff, setStaff] = useState<Staff | null>(null)
  const [lines, setLines] = useState<CommissionLine[]>([])
  const [payments, setPayments] = useState<StaffPayment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from('staff').select('*').eq('id', id).single(),
      sb.from('v_commission_lines').select('*').eq('staff_id', id),
      sb.from('staff_payments').select('*').eq('staff_id', id),
    ]).then(([s, l, p]) => {
      const err = s.error ?? l.error ?? p.error
      if (s.error || !s.data) setError('Staff member not found.')
      else if (err) setError(staffError(err.message))
      else {
        setStaff(s.data as Staff)
        setLines(((l.data ?? []) as CommissionLine[]).map(r => toNumbers(r, ['collected', 'rate', 'commission', 'bill_amount', 'bill_commission'])))
        setPayments(((p.data ?? []) as StaffPayment[]).map(r => toNumbers(r, ['amount'])))
      }
      setLoading(false)
    })
  }, [id])

  const st = useMemo(() => buildStaffLedger(lines, payments, from, to), [lines, payments, from, to])
  const period = from ? `${fmtDate(from)} to ${fmtDate(to ?? todayIso())}` : `Up to ${fmtDate(to ?? todayIso())}`

  return (
    <PrintDocument title="MR Ledger" docNo={staff?.name ?? null} docDate={period} loading={loading} error={error}
      footerNote="Earned = commission on money collected from this MR’s bills. Paid = payments made to the MR. Balance = still to pay.">
      {staff && (
        <>
          <div className="grid grid-cols-[1fr_auto] gap-4 items-stretch">
            <div className="rounded-lg p-3" style={{ border: '1px solid #cbd5e1' }}>
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#64748b' }}>{staff.role}</div>
              <div className="text-[14px] font-bold">{staff.name}</div>
              <div className="text-[11.5px]" style={{ color: '#334155' }}>
                {[staff.phone && `Ph: ${staff.phone}`, `Usual commission ${staff.commission_pct}%`].filter(Boolean).join('  ·  ')}
              </div>
            </div>
            <div className="rounded-lg p-3 text-right" style={{ border: '1px solid #cbd5e1', minWidth: 190 }}>
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#64748b' }}>Closing balance</div>
              <div className="text-[18px] font-extrabold tabular-nums" style={{ color: st.closing > 0.004 ? '#b45309' : '#047857' }}>{owedWords(st.closing)}</div>
              <div className="text-[11px]" style={{ color: '#475569' }}>as on {fmtDate(to ?? todayIso())}</div>
            </div>
          </div>

          <table className="mt-5 w-full border-collapse tabular-nums">
            <thead>
              <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                <th className={printTh}>Date</th><th className={printTh}>Particulars</th><th className={printTh}>Receipt / ref</th>
                <th className={`${printTh} text-right`}>Paid</th><th className={`${printTh} text-right`}>Earned</th><th className={`${printTh} text-right`}>Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td className={printTd}>{from ? fmtDate(from) : ''}</td><td className={`${printTd} font-semibold`} colSpan={4}>Balance brought forward</td>
                <td className={`${printTd} text-right font-semibold whitespace-nowrap`}>{owedWords(st.opening)}</td>
              </tr>
              {st.rows.map(r => (
                <tr key={r.key} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td className={`${printTd} whitespace-nowrap`}>{fmtDate(r.date)}</td>
                  <td className={printTd}>{r.kind === 'commission' ? 'Commission: ' : ''}{r.particulars}</td>
                  <td className={`${printTd} font-mono whitespace-nowrap`}>{r.doc ?? ''}</td>
                  <td className={`${printTd} text-right whitespace-nowrap`}>{r.debit ? money(r.debit) : ''}</td>
                  <td className={`${printTd} text-right whitespace-nowrap`}>{r.credit ? money(r.credit) : ''}</td>
                  <td className={`${printTd} text-right whitespace-nowrap`}>{owedWords(r.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '1.5px solid #0f172a', fontWeight: 700 }}>
                <td className={printTd} colSpan={3}>Total</td>
                <td className={`${printTd} text-right`}>{money(st.debit)}</td>
                <td className={`${printTd} text-right`}>{money(st.credit)}</td>
                <td className={`${printTd} text-right whitespace-nowrap`}>{owedWords(st.closing)}</td>
              </tr>
            </tfoot>
          </table>
        </>
      )}
    </PrintDocument>
  )
}

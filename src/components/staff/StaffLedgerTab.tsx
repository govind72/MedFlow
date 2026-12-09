'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { BookOpen, FileSpreadsheet, Printer } from 'lucide-react'
import { EmptyState } from '@/components/shared/EmptyState'
import { type Preset, PRESETS, rangeFor } from '@/components/accounts/LedgerTab'
import { BalanceText } from '@/components/staff/StaffBits'
import { downloadCsv } from '@/lib/export/csv'
import { fmtDate, money, todayIso } from '@/lib/accounts'
import { type CommissionLine, type StaffPayment, buildStaffLedger } from '@/lib/staff'
import { useUrlState } from '@/hooks/useUrlState'

/** Words for a balance in a file or on paper: owed to the MR, or paid ahead. */
export function owedWords(n: number): string {
  if (n > 0.004) return `${money(n)} to pay`
  if (n < -0.004) return `${money(-n)} advance`
  return 'Nil'
}

/** An MR's account: commission earned (credit) and payments made (debit) with a running balance to pay. */
export function StaffLedgerTab({ staffId, staffName, lines, payments }: {
  staffId: string; staffName: string; lines: CommissionLine[]; payments: StaffPayment[]
}) {
  // Kept in the address bar, like the customer ledger.
  const [preset, setPreset] = useUrlState<Preset>('period', 'fy', ['fy', 'last_fy', '90', 'all', 'custom'])
  const [defaultRange] = useState(() => rangeFor('fy'))
  const [customFrom, setCustomFrom] = useUrlState('from', defaultRange.from)
  const [customTo, setCustomTo] = useUrlState('to', defaultRange.to)
  const range = preset === 'custom' ? { from: customFrom, to: customTo } : rangeFor(preset)
  const st = useMemo(() => buildStaffLedger(lines, payments, range.from || null, range.to || null), [lines, payments, range.from, range.to])
  const periodText = range.from ? `${fmtDate(range.from)} to ${fmtDate(range.to)}` : 'All time'
  const qs = new URLSearchParams({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}) }).toString()

  function exportCsv() {
    downloadCsv(`MR ledger ${staffName} ${range.from || 'all'}_${range.to || todayIso()}.csv`,
      ['Date', 'Type', 'Receipt / ref', 'Particulars', 'Paid to MR (Dr)', 'Commission earned (Cr)', 'Balance to pay'],
      [
        [range.from || '', 'Opening', '', 'Balance brought forward', '', '', st.opening.toFixed(2)],
        ...st.rows.map(r => [r.date, r.kind === 'commission' ? 'Commission' : 'Payment', r.doc ?? '', r.particulars, r.debit ? r.debit.toFixed(2) : '', r.credit ? r.credit.toFixed(2) : '', r.balance.toFixed(2)]),
        ['', '', '', 'Total', st.debit.toFixed(2), st.credit.toFixed(2), ''],
        [range.to || todayIso(), 'Closing', '', 'Closing balance', '', '', st.closing.toFixed(2)],
      ])
  }

  const empty = lines.length === 0 && payments.length === 0

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 py-3.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">
            <span className="micro-label">Period</span>
            <select className="form-input" style={{ height: 36, width: 'auto' }} value={preset} onChange={e => setPreset(e.target.value as Preset)}>
              {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          {preset === 'custom' && (
            <>
              <label className="grid gap-1"><span className="micro-label">From</span>
                <input type="date" className="form-input" style={{ height: 36 }} value={customFrom} max={customTo} onChange={e => setCustomFrom(e.target.value)} /></label>
              <label className="grid gap-1"><span className="micro-label">To</span>
                <input type="date" className="form-input" style={{ height: 36 }} value={customTo} min={customFrom} onChange={e => setCustomTo(e.target.value)} /></label>
            </>
          )}
        </div>
        {!empty && (
          <div className="flex flex-wrap gap-2">
            <Link href={`/print/staff-ledger/${staffId}${qs ? `?${qs}` : ''}`} target="_blank" className="btn-outline" style={{ height: 36 }}>
              <Printer size={15} aria-hidden="true" />Print / PDF
              <span className="sr-only">(opens in a new tab)</span>
            </Link>
            <button type="button" className="btn-outline" style={{ height: 36 }} onClick={exportCsv}>
              <FileSpreadsheet size={15} aria-hidden="true" />Excel
            </button>
          </div>
        )}
      </div>

      {empty ? (
        <EmptyState icon={BookOpen} title="Nothing in the ledger yet" description={`Commission on collections from ${staffName}’s customers and payments you make to them will appear here with a running balance.`} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" style={{ minWidth: 780 }}>
            <caption className="sr-only">{staffName}’s ledger for {periodText}, oldest first</caption>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Date</th>
                <th scope="col" className="micro-label px-3 py-2.5 text-left">Particulars</th>
                <th scope="col" className="micro-label px-3 py-2.5 text-left">Receipt / ref</th>
                <th scope="col" className="micro-label px-3 py-2.5 text-right">Paid</th>
                <th scope="col" className="micro-label px-3 py-2.5 text-right">Earned</th>
                <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right">Balance to pay</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                <td className="pl-5 pr-3 py-2.5 text-[13.5px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{range.from ? fmtDate(range.from) : '—'}</td>
                <td className="px-3 py-2.5 text-[13.5px] font-semibold" style={{ color: 'var(--text-secondary)' }} colSpan={4}>Balance brought forward</td>
                <td className="pl-3 pr-5 py-2.5 text-right"><BalanceText balance={st.opening} size={13.5} /></td>
              </tr>
              {st.rows.map(r => {
                const isPay = r.kind === 'payment'
                return (
                  <tr key={r.key} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td className="pl-5 pr-3 py-2.5 text-[13.5px] whitespace-nowrap tabular-nums" style={{ color: 'var(--text-primary)' }}>{fmtDate(r.date)}</td>
                    <td className="px-3 py-2.5 text-[13.5px]">
                      <span className="inline-flex rounded-full px-2 py-px text-[11px] font-bold mr-2"
                        style={{ background: isPay ? 'var(--success-bg)' : 'var(--info-bg)', color: isPay ? 'var(--success-text)' : 'var(--info-text)' }}>
                        {isPay ? 'Payment' : 'Commission'}
                      </span>
                      {r.customerId
                        ? <Link href={`/customers/${r.customerId}`} className="product-link" style={{ color: 'var(--text-secondary)' }}>{r.particulars}</Link>
                        : <span style={{ color: 'var(--text-secondary)' }}>{r.particulars}</span>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {r.receiptId
                        ? <Link href={`/print/receipt/${r.receiptId}`} target="_blank" className="product-link font-mono text-[13px] font-semibold">{r.doc}</Link>
                        : r.doc ? <span className="font-mono text-[13px]">{r.doc}</span> : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--success-text)' }}>{r.debit ? money(r.debit) : ''}</td>
                    <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{r.credit ? money(r.credit) : ''}</td>
                    <td className="pl-3 pr-5 py-2.5 text-right whitespace-nowrap"><BalanceText balance={r.balance} size={13.5} /></td>
                  </tr>
                )
              })}
              {st.rows.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>No commission or payments in this period.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr style={{ background: 'var(--bg-subtle)' }}>
                <td colSpan={3} className="pl-5 pr-3 py-3 text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>Totals for {periodText}</td>
                <td className="px-3 py-3 text-right text-[13.5px] font-bold tabular-nums" style={{ color: 'var(--success-text)' }}>{money(st.debit)}</td>
                <td className="px-3 py-3 text-right text-[13.5px] font-bold tabular-nums">{money(st.credit)}</td>
                <td className="pl-3 pr-5 py-3 text-right"><BalanceText balance={st.closing} /></td>
              </tr>
            </tfoot>
          </table>
          <p className="px-5 py-2.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>Earned is commission on money collected from this MR’s bills. Balance to pay is what you still owe them.</p>
        </div>
      )}
    </div>
  )
}

'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { BookOpen, Printer, FileSpreadsheet, MessageCircle, Trash2, Lock } from 'lucide-react'
import { useLedgerEditable } from '@/lib/ledgerLock'
import { RemoveLedgerEntryDialog } from './RemoveLedgerEntryDialog'
import { createClient } from '@/lib/supabase/client'
import { EmptyState } from '@/components/shared/EmptyState'
import { downloadCsv } from '@/lib/export/csv'
import {
  type LedgerEntry, ENTRY_LABEL, LEDGER_NUM, buildStatement, drCr, fmtDate, fyStart, money, toNumbers, todayIso, whatsappLink,
} from '@/lib/accounts'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useUrlState } from '@/hooks/useUrlState'

export type Preset = 'fy' | 'last_fy' | '90' | 'all' | 'custom'
export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'fy', label: 'This financial year' },
  { id: 'last_fy', label: 'Last financial year' },
  { id: '90', label: 'Last 90 days' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom' },
]

export function rangeFor(p: Preset): { from: string; to: string } {
  const t = todayIso()
  const fy = fyStart(t)
  if (p === 'fy') return { from: fy, to: t }
  if (p === 'last_fy') { const y = Number(fy.slice(0, 4)); return { from: `${y - 1}-04-01`, to: `${y}-03-31` } }
  if (p === '90') { const d = new Date(`${t}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 89); return { from: d.toISOString().slice(0, 10), to: t } }
  return { from: '', to: '' }
}

const TYPE_TONE: Record<LedgerEntry['entry_type'], { bg: string; fg: string }> = {
  opening: { bg: 'var(--bg-subtle)', fg: 'var(--text-secondary)' },
  bill: { bg: 'var(--info-bg)', fg: 'var(--info-text)' },
  debit_note: { bg: 'var(--warning-bg)', fg: 'var(--warning-text)' },
  receipt: { bg: 'var(--success-bg)', fg: 'var(--success-text)' },
  credit_note: { bg: 'var(--teal-50)', fg: 'var(--teal-text)' },
}

/** Tally-style statement for one customer: every bill, receipt and note with a running balance. */
export function LedgerTab({ customerId, customerName, mobile, refreshKey, onCount, onChanged }: {
  customerId: string; customerName: string; mobile?: string | null; refreshKey?: number; onCount?: (n: number) => void
  /** After an entry is removed, so balances elsewhere on the page reload. */
  onChanged?: () => void
}) {
  const { businessName, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const ledgerLock = useLedgerEditable()
  // Owners and admins get a Remove button on each line while Settings allows it.
  const canRemove = isAdmin && ledgerLock.allowed === true
  const [removing, setRemoving] = useState<LedgerEntry | null>(null)
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Kept in the address bar, so the period is still set after opening a bill and coming back.
  const [preset, setPreset] = useUrlState<Preset>('period', 'fy', ['fy', 'last_fy', '90', 'all', 'custom'])
  const [defaultRange] = useState(() => rangeFor('fy'))
  const [customFrom, setCustomFrom] = useUrlState('from', defaultRange.from)
  const [customTo, setCustomTo] = useUrlState('to', defaultRange.to)
  const custom = useMemo(() => ({ from: customFrom, to: customTo }), [customFrom, customTo])

  useEffect(() => {
    let cancelled = false
    createClient().from('v_customer_ledger').select('*').eq('customer_id', customerId).then(({ data, error: err }) => {
      if (cancelled) return
      if (err) setError(err.message.includes('does not exist') ? 'Accounts aren’t set up yet. Run the accounts database update first.' : err.message)
      else {
        const rows = ((data ?? []) as LedgerEntry[]).map(r => toNumbers(r, LEDGER_NUM))
        setEntries(rows)
        onCount?.(rows.length)
      }
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [customerId, refreshKey, onCount])

  const range = preset === 'custom' ? custom : rangeFor(preset)
  const st = useMemo(() => buildStatement(entries, range.from || null, range.to || null), [entries, range.from, range.to])
  const periodText = range.from ? `${fmtDate(range.from)} to ${fmtDate(range.to)}` : 'All time'
  const qs = new URLSearchParams({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}) }).toString()

  function exportCsv() {
    downloadCsv(`Ledger ${customerName} ${range.from || 'all'}_${range.to || todayIso()}.csv`,
      ['Date', 'Type', 'Document', 'Particulars', 'Debit', 'Credit', 'Balance', 'Dr/Cr'],
      [
        [range.from || '', 'Opening', '', 'Balance brought forward', '', '', Math.abs(st.opening).toFixed(2), st.opening >= 0 ? 'Dr' : 'Cr'],
        ...st.rows.map(r => [r.entry_date, ENTRY_LABEL[r.entry_type], r.doc_no ?? '', r.narration, r.debit ? r.debit.toFixed(2) : '', r.credit ? r.credit.toFixed(2) : '', Math.abs(r.balance).toFixed(2), r.balance >= 0 ? 'Dr' : 'Cr']),
        ['', '', '', 'Total', st.debit.toFixed(2), st.credit.toFixed(2), '', ''],
        [range.to || todayIso(), 'Closing', '', 'Closing balance', '', '', Math.abs(st.closing).toFixed(2), st.closing >= 0 ? 'Dr' : 'Cr'],
      ])
  }

  const shareText = `Dear ${customerName},\n\nYour account statement with ${businessName} (${periodText}):\nOpening: ${drCr(st.opening)}\nBilled: ${money(st.debit)}\nReceived/credited: ${money(st.credit)}\nClosing balance: ${drCr(st.closing)}\n\nPlease let us know if anything doesn't match your books.\n\nThank you.`

  if (loading) return <div className="grid gap-2 p-5">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 40 }} />)}</div>
  if (error) return <p role="alert" className="m-5 rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', border: '1px solid var(--danger-bg)' }}>{error}</p>

  return (
    <div>
      {/* Period and actions */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 py-3.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">
            <span className="micro-label">Period</span>
            <select className="form-input" style={{ height: 36, width: 'auto' }} value={preset} onChange={e => { const p = e.target.value as Preset; setPreset(p) }}>
              {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          {preset === 'custom' && (
            <>
              <label className="grid gap-1"><span className="micro-label">From</span>
                <input type="date" className="form-input" style={{ height: 36 }} value={custom.from} max={custom.to} onChange={e => setCustomFrom(e.target.value)} /></label>
              <label className="grid gap-1"><span className="micro-label">To</span>
                <input type="date" className="form-input" style={{ height: 36 }} value={custom.to} min={custom.from} onChange={e => setCustomTo(e.target.value)} /></label>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/print/statement/${customerId}${qs ? `?${qs}` : ''}`} target="_blank" className="btn-outline" style={{ height: 36 }}>
            <Printer size={15} aria-hidden="true" />Print / PDF
          </Link>
          <button type="button" className="btn-outline" style={{ height: 36 }} onClick={exportCsv}>
            <FileSpreadsheet size={15} aria-hidden="true" />Excel
          </button>
          <a href={whatsappLink(mobile, shareText)} target="_blank" rel="noreferrer" className="btn-outline" style={{ height: 36 }}>
            <MessageCircle size={15} aria-hidden="true" />WhatsApp
          </a>
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState icon={BookOpen} title="Nothing in the ledger yet" description="Bills, receipts and notes for this customer will appear here with a running balance." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" style={{ minWidth: 760 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Date</th>
                <th scope="col" className="micro-label px-3 py-2.5 text-left">Particulars</th>
                <th scope="col" className="micro-label px-3 py-2.5 text-left">Document</th>
                <th scope="col" className="micro-label px-3 py-2.5 text-right">Debit</th>
                <th scope="col" className="micro-label px-3 py-2.5 text-right">Credit</th>
                <th scope="col" className={`micro-label pl-3 ${canRemove ? 'pr-3' : 'pr-5'} py-2.5 text-right`}>Balance</th>
                {canRemove && <th scope="col" className="pl-1 pr-4 py-2.5"><span className="sr-only">Remove</span></th>}
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                <td className="pl-5 pr-3 py-2.5 text-[13.5px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{range.from ? fmtDate(range.from) : '—'}</td>
                <td className="px-3 py-2.5 text-[13.5px] font-semibold" style={{ color: 'var(--text-secondary)' }} colSpan={4}>Balance brought forward</td>
                <td className="pl-3 pr-5 py-2.5 text-right text-[13.5px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{drCr(st.opening)}</td>
                {canRemove && <td />}
              </tr>
              {st.rows.map(r => {
                const tone = TYPE_TONE[r.entry_type]
                const href = r.entry_type === 'bill' ? (r.doc_no ? `/orders?q=${encodeURIComponent(r.doc_no)}` : null)
                  : r.entry_type === 'receipt' ? `/print/receipt/${r.ref_id}` : r.entry_type === 'opening' ? null : `/print/note/${r.ref_id}`
                return (
                  <tr key={`${r.entry_type}-${r.ref_id}`} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td className="pl-5 pr-3 py-2.5 text-[13.5px] whitespace-nowrap tabular-nums" style={{ color: 'var(--text-primary)' }}>{fmtDate(r.entry_date)}</td>
                    <td className="px-3 py-2.5 text-[13.5px]">
                      <span className="inline-flex rounded-full px-2 py-px text-[11px] font-bold uppercase mr-2" style={{ background: tone.bg, color: tone.fg, letterSpacing: '0.03em' }}>{ENTRY_LABEL[r.entry_type]}</span>
                      <span style={{ color: 'var(--text-secondary)' }}>{r.narration.replace(/^(Receipt|Credit note|Debit note|Sales bill)( · )?/, '') || ''}</span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {r.doc_no ? (href
                        ? <Link href={href} target={href.startsWith('/print') ? '_blank' : undefined} className="product-link font-mono text-[13px] font-semibold">{r.doc_no}</Link>
                        : <span className="font-mono text-[13px]">{r.doc_no}</span>)
                        : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{r.debit ? money(r.debit) : ''}</td>
                    <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--success-text)' }}>{r.credit ? money(r.credit) : ''}</td>
                    <td className={`pl-3 ${canRemove ? 'pr-3' : 'pr-5'} py-2.5 text-right text-[13.5px] font-semibold tabular-nums whitespace-nowrap`} style={{ color: 'var(--text-primary)' }}>{drCr(r.balance)}</td>
                    {canRemove && (
                      <td className="pl-1 pr-4 py-2 text-right">
                        <button type="button" className="row-icon-btn row-icon-btn--danger" style={{ width: 32, height: 32 }} onClick={() => setRemoving(r)}
                          aria-label={`Remove ${r.entry_type === 'opening' ? 'opening balance' : `${ENTRY_LABEL[r.entry_type]} ${r.doc_no ?? ''}`} of ${money(r.debit || r.credit)}`} title="Remove from ledger">
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                )
              })}
              {st.rows.length === 0 && (
                <tr><td colSpan={canRemove ? 7 : 6} className="px-5 py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>No entries in this period.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr style={{ background: 'var(--bg-subtle)' }}>
                <td colSpan={3} className="pl-5 pr-3 py-3 text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>Totals for {periodText}</td>
                <td className="px-3 py-3 text-right text-[13.5px] font-bold tabular-nums">{money(st.debit)}</td>
                <td className="px-3 py-3 text-right text-[13.5px] font-bold tabular-nums" style={{ color: 'var(--success-text)' }}>{money(st.credit)}</td>
                <td className="pl-3 pr-5 py-3 text-right text-[14px] font-extrabold tabular-nums" style={{ color: st.closing > 0 ? 'var(--danger-text)' : 'var(--success-text)' }}>{drCr(st.closing)}</td>
                {canRemove && <td style={{ background: 'var(--bg-subtle)' }} />}
              </tr>
            </tfoot>
          </table>
          <p className="flex flex-wrap items-center gap-x-1.5 px-5 py-2.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Dr means the customer owes you. Cr means you hold their advance.
            {isAdmin && ledgerLock.allowed === false && (
              <span className="inline-flex items-center gap-1"><Lock size={12} aria-hidden="true" />The ledger is locked, so entries can’t be removed. <Link href="/settings?tab=accounts" className="product-link">Change in Settings</Link></span>
            )}
          </p>
        </div>
      )}
      <RemoveLedgerEntryDialog entry={removing} onClose={() => setRemoving(null)} onDone={() => { setRemoving(null); onChanged?.() }} />
    </div>
  )
}

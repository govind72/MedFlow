'use client'

import { useLedgerEditable } from '@/lib/ledgerLock'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ReceiptIndianRupee, Wallet, FileMinus2, FilePlus2, FileSpreadsheet, Banknote } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { ListCard } from '@/components/shared/ListCard'
import { EmptyState } from '@/components/shared/EmptyState'
import { SearchBar, FilterGroup, FilterChip } from '@/components/shared/SearchBar'
import { ListPagination } from '@/components/ui/list-pagination'
import { useUrlFlag, useUrlNumber, useUrlState } from '@/hooks/useUrlState'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { RecordReceiptModal } from '@/components/accounts/RecordReceiptModal'
import { NoteModal } from '@/components/accounts/NoteModal'
import { VoucherTable, CancelVoucherDialog, toVouchers, VOUCHER_LABEL, type Voucher } from '@/components/accounts/ReceiptsNotesTab'
import { type CustomerNote, type Receipt, fmtDate, fyStart, money, todayIso } from '@/lib/accounts'
import { downloadCsv } from '@/lib/export/csv'

type Kind = 'all' | Voucher['kind']
type Period = 'month' | 'fy' | 'last_fy' | 'all'
const PERIODS: { id: Period; label: string }[] = [
  { id: 'month', label: 'This month' }, { id: 'fy', label: 'This financial year' }, { id: 'last_fy', label: 'Last financial year' }, { id: 'all', label: 'All time' },
]
function periodRange(p: Period) {
  const t = todayIso()
  if (p === 'month') return { from: `${t.slice(0, 7)}-01`, to: t }
  if (p === 'fy') return { from: fyStart(t), to: t }
  if (p === 'last_fy') { const y = Number(fyStart(t).slice(0, 4)); return { from: `${y - 1}-04-01`, to: `${y}-03-31` } }
  return { from: '', to: '' }
}

/** Receipts, credit notes and debit notes for every customer, like a day book. */
export default function AccountsPage() {
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const ledgerLock = useLedgerEditable()
  const [rows, setRows] = useState<Voucher[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Kept in the address bar, so they are still set after leaving the page and coming back.
  const [period, setPeriod] = useUrlState<Period>('period', 'fy', ['month', 'fy', 'last_fy', 'all'])
  const [kind, setKind] = useUrlState<Kind>('kind', 'all')
  const [showCancelled, setShowCancelled] = useUrlFlag('cancelled')
  const [q, setQ] = useUrlState('q', '')
  const [page, setPage] = useUrlNumber('page', 1)
  const [pageSize, setPageSize] = useUrlNumber('size', 25, { allowed: [25, 50, 100] })
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [note, setNote] = useState<'credit' | 'debit' | null>(null)
  const [cancelling, setCancelling] = useState<Voucher | null>(null)

  const range = periodRange(period)
  const load = useCallback(async () => {
    setError(null)
    const sb = createClient()
    let rq = sb.from('receipts').select('*, customers(business_name)').eq('business_id', businessId)
    let nq = sb.from('customer_notes').select('*, customers(business_name)').eq('business_id', businessId).eq('is_opening', false)
    if (range.from) { rq = rq.gte('receipt_date', range.from).lte('receipt_date', range.to); nq = nq.gte('note_date', range.from).lte('note_date', range.to) }
    const [r, n] = await Promise.all([rq, nq])
    if (r.error || n.error) {
      const m = (r.error ?? n.error)!.message
      setError(m.includes('does not exist') ? 'Accounts aren’t set up yet. Run the accounts database update first.' : m)
    } else {
      setRows(toVouchers(r.data as (Receipt & { customers: { business_name: string } })[], n.data as (CustomerNote & { customers: { business_name: string } })[]))
    }
    setLoading(false)
  }, [businessId, range.from, range.to])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  const active = useMemo(() => rows.filter(r => r.status === 'Active'), [rows])
  const totals = useMemo(() => ({
    receipt: active.filter(r => r.kind === 'receipt').reduce((s, r) => s + r.amount, 0),
    credit_note: active.filter(r => r.kind === 'credit_note').reduce((s, r) => s + r.amount, 0),
    debit_note: active.filter(r => r.kind === 'debit_note').reduce((s, r) => s + r.amount, 0),
    cash: active.filter(r => r.kind === 'receipt' && r.detail.startsWith('Cash')).reduce((s, r) => s + r.amount, 0),
  }), [active])

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter(r => (showCancelled || r.status === 'Active') && (kind === 'all' || r.kind === kind)
      && (!t || r.no.toLowerCase().includes(t) || (r.customer_name ?? '').toLowerCase().includes(t) || r.detail.toLowerCase().includes(t)))
  }, [rows, kind, q, showCancelled])
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize)

  function exportCsv() {
    downloadCsv(`Receipts and notes ${range.from || 'all'}_${range.to || todayIso()}.csv`,
      ['Date', 'Type', 'Number', 'Customer', 'Details', 'Amount', 'Status'],
      filtered.map(v => [v.date, VOUCHER_LABEL[v.kind], v.no, v.customer_name ?? '', v.detail, v.amount.toFixed(2), v.status]))
  }

  const filterCount = (kind !== 'all' ? 1 : 0) + (showCancelled ? 1 : 0)

  return (
    <div className="space-y-6">
      <PageHeader icon={ReceiptIndianRupee} title="Receipts & Notes" subtitle="Money received, credit notes and debit notes for all customers"
        actions={<>
          <button type="button" className="btn-outline" onClick={() => setNote('credit')}><FileMinus2 size={16} aria-hidden="true" />Credit Note</button>
          <button type="button" className="btn-outline" onClick={() => setNote('debit')}><FilePlus2 size={16} aria-hidden="true" />Debit Note</button>
          <button type="button" className="btn-primary shadow-md" onClick={() => setReceiptOpen(true)}><Wallet size={16} aria-hidden="true" />Record Receipt</button>
        </>} />

      <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Received" value={money(totals.receipt)} subtitle={PERIODS.find(p => p.id === period)!.label} icon={<Wallet size={18} />} accent="var(--success)" accentBg="var(--success-bg)" loading={loading} />
        <KpiCard title="In cash" value={money(totals.cash)} subtitle="Receipts marked Cash" icon={<Banknote size={18} />} loading={loading} />
        <KpiCard title="Credit notes" value={money(totals.credit_note)} subtitle="Returns, discounts, rate diff." icon={<FileMinus2 size={18} />} accent="var(--info)" accentBg="var(--info-bg)" loading={loading} />
        <KpiCard title="Debit notes" value={money(totals.debit_note)} subtitle="Freight, interest, short billing" icon={<FilePlus2 size={18} />} accent="var(--warning)" accentBg="var(--warning-bg)" loading={loading} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchBar id="vouchers-search" className="flex-1 min-w-[260px]" value={q} onChange={v => { setQ(v); setPage(1) }} label="Search receipts and notes"
          placeholder="Search number, customer, UTR or reason" activeFilterCount={filterCount}
          filters={<>
            <FilterGroup label="Type" htmlFor="voucher-kind">
              <select id="voucher-kind" className="form-input" value={kind} onChange={e => { setKind(e.target.value as Kind); setPage(1) }}>
                <option value="all">All types</option><option value="receipt">Receipts</option><option value="credit_note">Credit notes</option><option value="debit_note">Debit notes</option>
              </select>
            </FilterGroup>
            <FilterGroup label="Cancelled entries" htmlFor="voucher-cancelled">
              <select id="voucher-cancelled" className="form-input" value={showCancelled ? 'show' : 'hide'} onChange={e => { setShowCancelled(e.target.value === 'show'); setPage(1) }}>
                <option value="hide">Hide cancelled</option><option value="show">Show cancelled</option>
              </select>
            </FilterGroup>
          </>} />
        <select className="form-input" style={{ width: 'auto', height: 44 }} value={period} onChange={e => { setPeriod(e.target.value as Period); setPage(1) }} aria-label="Period">
          {PERIODS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <button type="button" className="btn-outline" style={{ height: 44 }} onClick={exportCsv} disabled={!filtered.length}><FileSpreadsheet size={16} aria-hidden="true" />Excel</button>
      </div>

      {(kind !== 'all' || showCancelled) && (
        <div className="flex flex-wrap gap-2 -mt-3">
          {kind !== 'all' && <FilterChip label={VOUCHER_LABEL[kind] + 's'} onRemove={() => setKind('all')} />}
          {showCancelled && <FilterChip label="Showing cancelled" onRemove={() => setShowCancelled(false)} />}
        </div>
      )}

      {error && <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{error}</p>}

      <ListCard icon={ReceiptIndianRupee} title="Day book" count={`${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}${range.from ? ` · ${fmtDate(range.from)} – ${fmtDate(range.to)}` : ''}`}>
        {loading ? <div className="grid gap-2 p-5">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
          : filtered.length === 0 ? (period !== 'all' || q || kind !== 'all'
            ? <EmptyState icon={ReceiptIndianRupee} title="Nothing in this view" description="Older receipts and notes may be outside the period or filter you picked."
                action={<button type="button" className="btn-outline" onClick={() => { setPeriod('all'); setKind('all'); setQ(''); setPage(1) }}>Show all time</button>} />
            : <EmptyState icon={ReceiptIndianRupee} title="Nothing here yet" description="Receipts and notes you record will show here." action={<button type="button" className="btn-primary" onClick={() => setReceiptOpen(true)}><Wallet size={16} aria-hidden="true" />Record Receipt</button>} />)
          : <VoucherTable rows={shown} showCustomer onCancel={isAdmin && ledgerLock.allowed !== false ? setCancelling : undefined} />}
      </ListCard>
      <ListPagination page={page} pageSize={pageSize} total={filtered.length} noun="entries" onPage={setPage} onPageSize={s => { setPageSize(s); setPage(1) }} />

      <RecordReceiptModal open={receiptOpen} onClose={() => setReceiptOpen(false)} onSaved={load} />
      <NoteModal open={!!note} onClose={() => setNote(null)} type={note ?? 'credit'} onSaved={load} />
      <CancelVoucherDialog voucher={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); load() }} />
    </div>
  )
}

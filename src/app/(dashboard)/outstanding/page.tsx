'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlarmClock, IndianRupee, Hourglass, PiggyBank, FileSpreadsheet, MessageCircle, Wallet, Users } from 'lucide-react'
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
import { type CustomerBalance, BALANCE_NUM, drCr, fetchOpenItems, fmtDate, money, reminderText, toNumbers, whatsappLink } from '@/lib/accounts'
import { downloadCsv } from '@/lib/export/csv'

type Bucket = 'all' | 'overdue' | '0_30' | '31_60' | '61_90' | '90_plus' | 'over_limit' | 'advance'
type Sort = 'balance' | 'overdue' | 'oldest' | 'name'
const BUCKETS: { id: Exclude<Bucket, 'all' | 'over_limit' | 'advance' | 'overdue'>; label: string; key: keyof CustomerBalance; tone: string }[] = [
  { id: '0_30', label: '0–30 days', key: 'age_0_30', tone: 'var(--success)' },
  { id: '31_60', label: '31–60 days', key: 'age_31_60', tone: 'var(--warning)' },
  { id: '61_90', label: '61–90 days', key: 'age_61_90', tone: 'var(--viz-orange)' },
  { id: '90_plus', label: 'Over 90 days', key: 'age_90_plus', tone: 'var(--danger)' },
]

/** Who owes what and for how long: ageing by bill date, overdue by credit days. */
export default function OutstandingPage() {
  const { businessId, businessName } = useBusinessContext()
  const [rows, setRows] = useState<CustomerBalance[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Kept in the address bar, so they are still set after opening a customer and coming back.
  const [bucket, setBucket] = useUrlState<Bucket>('bucket', 'all', ['all', 'overdue', '0_30', '31_60', '61_90', '90_plus', 'over_limit', 'advance'])
  const [sort, setSort] = useUrlState<Sort>('sort', 'balance', ['balance', 'overdue', 'oldest', 'name'])
  const [q, setQ] = useUrlState('q', '')
  const [page, setPage] = useUrlNumber('page', 1)
  const [pageSize, setPageSize] = useUrlNumber('size', 25, { allowed: [25, 50, 100] })
  const [receiptFor, setReceiptFor] = useState<string | null>(null)
  const [sending, setSending] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error: err } = await createClient().from('v_customer_balances').select('*').eq('business_id', businessId)
    if (err) setError(err.message.includes('does not exist') ? 'Accounts aren’t set up yet. Run the accounts database update first.' : err.message)
    else setRows(((data ?? []) as CustomerBalance[]).map(r => toNumbers(r, BALANCE_NUM)).filter(r => Math.abs(r.balance) > 0.004 || r.outstanding > 0))
    setLoading(false)
  }, [businessId])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  const totals = useMemo(() => {
    const t = { outstanding: 0, overdue: 0, advance: 0, age_0_30: 0, age_31_60: 0, age_61_90: 0, age_90_plus: 0, debtors: 0 }
    for (const r of rows) {
      t.outstanding += r.outstanding; t.overdue += r.overdue; t.advance += r.unused_credit
      t.age_0_30 += r.age_0_30; t.age_31_60 += r.age_31_60; t.age_61_90 += r.age_61_90; t.age_90_plus += r.age_90_plus
      if (r.outstanding > 0) t.debtors++
    }
    return t
  }, [rows])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = rows.filter(r => {
      if (term && !r.business_name.toLowerCase().includes(term) && !(r.city ?? '').toLowerCase().includes(term) && !r.mobile.includes(term)) return false
      switch (bucket) {
        case 'overdue': return r.overdue > 0
        case 'over_limit': return r.credit_limit != null && r.balance > r.credit_limit
        case 'advance': return r.unused_credit > 0
        case 'all': return true
        default: return (r[BUCKETS.find(b => b.id === bucket)!.key] as number) > 0
      }
    })
    return list.sort((a, b) => sort === 'name' ? a.business_name.localeCompare(b.business_name)
      : sort === 'overdue' ? b.overdue - a.overdue
      : sort === 'oldest' ? (a.oldest_due_date ?? '9999').localeCompare(b.oldest_due_date ?? '9999')
      : b.balance - a.balance)
  }, [rows, q, bucket, sort])
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize)

  async function remind(r: CustomerBalance) {
    setSending(r.customer_id)
    const items = await fetchOpenItems(r.customer_id)
    const overdue = items.filter(i => i.days_overdue > 0)
    window.open(whatsappLink(r.mobile, reminderText({ businessName, customerName: r.business_name, items: overdue.length ? overdue : items, total: r.outstanding })), '_blank')
    setSending(null)
  }

  function exportCsv() {
    downloadCsv(`Outstanding ageing ${new Date().toISOString().slice(0, 10)}.csv`,
      ['Customer', 'City', 'Mobile', 'Credit days', 'Credit limit', 'Balance', 'Dr/Cr', 'Outstanding', 'Overdue', '0-30', '31-60', '61-90', '90+', 'Advance', 'Last receipt'],
      filtered.map(r => [r.business_name, r.city ?? '', r.mobile, r.credit_days, r.credit_limit ?? '', Math.abs(r.balance).toFixed(2), r.balance >= 0 ? 'Dr' : 'Cr',
        r.outstanding.toFixed(2), r.overdue.toFixed(2), r.age_0_30.toFixed(2), r.age_31_60.toFixed(2), r.age_61_90.toFixed(2), r.age_90_plus.toFixed(2), r.unused_credit.toFixed(2), r.last_receipt_date ?? '']))
  }

  const bucketLabel: Record<Bucket, string> = { all: 'All', overdue: 'Overdue only', over_limit: 'Over credit limit', advance: 'Holding advance', ...Object.fromEntries(BUCKETS.map(b => [b.id, b.label])) } as Record<Bucket, string>
  const maxBucket = Math.max(1, ...BUCKETS.map(b => totals[b.key as keyof typeof totals] as number))

  return (
    <div className="space-y-6">
      <PageHeader icon={AlarmClock} title="Outstanding" subtitle="Who owes you, how much is overdue, and for how long"
        actions={<>
          <button type="button" className="btn-outline" onClick={exportCsv} disabled={!filtered.length}><FileSpreadsheet size={16} aria-hidden="true" />Excel</button>
          <button type="button" className="btn-primary shadow-md" onClick={() => setReceiptFor('')}><Wallet size={16} aria-hidden="true" />Record Receipt</button>
        </>} />

      <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Total outstanding" value={money(totals.outstanding)} subtitle={`${totals.debtors} ${totals.debtors === 1 ? 'customer' : 'customers'} owe you`} icon={<IndianRupee size={18} />} accent="var(--danger)" accentBg="var(--danger-bg)" loading={loading} />
        <KpiCard title="Overdue" value={money(totals.overdue)} subtitle={totals.outstanding ? `${Math.round((totals.overdue / totals.outstanding) * 100)}% of outstanding` : 'Nothing overdue'} icon={<AlarmClock size={18} />} accent="var(--warning)" accentBg="var(--warning-bg)" loading={loading} />
        <KpiCard title="Over 90 days" value={money(totals.age_90_plus)} subtitle="Bills older than 3 months" icon={<Hourglass size={18} />} accent="var(--danger)" accentBg="var(--danger-bg)" loading={loading} />
        <KpiCard title="Advances held" value={money(totals.advance)} subtitle="Received, not yet adjusted" icon={<PiggyBank size={18} />} accent="var(--info)" accentBg="var(--info-bg)" loading={loading} />
      </div>

      {/* Ageing buckets double as filters */}
      <section aria-label="Ageing" className="rounded-2xl p-5 shadow-sm" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[13px] font-bold uppercase" style={{ letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>Ageing by bill date</h2>
          {bucket !== 'all' && <button type="button" className="product-link text-[13px] font-medium" onClick={() => setBucket('all')}>Show all</button>}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-4">
          {BUCKETS.map(b => {
            const v = totals[b.key as keyof typeof totals] as number
            const on = bucket === b.id
            return (
              <button key={b.id} type="button" aria-pressed={on} onClick={() => { setBucket(on ? 'all' : b.id); setPage(1) }}
                className="rounded-xl p-3 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                style={{ border: `1.5px solid ${on ? b.tone : 'var(--border-color)'}`, background: on ? 'var(--bg-subtle)' : 'var(--bg-card)' }}>
                <div className="micro-label">{b.label}</div>
                <div className="mt-1 text-lg font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{money(v)}</div>
                <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
                  <div className="h-full rounded-full" style={{ width: `${(v / maxBucket) * 100}%`, background: b.tone }} />
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <SearchBar id="outstanding-search" className="flex-1 min-w-[260px]" value={q} onChange={v => { setQ(v); setPage(1) }} label="Search customers" placeholder="Search customer, city or mobile"
          activeFilterCount={bucket !== 'all' ? 1 : 0}
          filters={<FilterGroup label="Show" htmlFor="bucket">
            <select id="bucket" className="form-input" value={bucket} onChange={e => { setBucket(e.target.value as Bucket); setPage(1) }}>
              {(Object.keys(bucketLabel) as Bucket[]).map(k => <option key={k} value={k}>{bucketLabel[k]}</option>)}
            </select>
          </FilterGroup>} />
        <select className="form-input" style={{ width: 'auto', height: 44 }} value={sort} onChange={e => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="balance">Highest balance first</option><option value="overdue">Most overdue first</option><option value="oldest">Oldest due first</option><option value="name">Name (A–Z)</option>
        </select>
      </div>
      {bucket !== 'all' && <div className="-mt-3"><FilterChip label={bucketLabel[bucket]} onRemove={() => setBucket('all')} /></div>}

      {error && <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{error}</p>}

      <ListCard icon={Users} title="Customers" count={`${filtered.length} ${filtered.length === 1 ? 'customer' : 'customers'}`}>
        {loading ? <div className="grid gap-2 p-5">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 48 }} />)}</div>
          : filtered.length === 0 ? <EmptyState icon={AlarmClock} title={rows.length ? 'No customers match' : 'Nobody owes you anything'} description={rows.length ? 'Try another filter or search.' : 'Unpaid bills will show here with their age.'} />
          : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" style={{ minWidth: 980 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                    <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Customer</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Balance</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Overdue</th>
                    {BUCKETS.map(b => <th key={b.id} scope="col" className="micro-label px-3 py-2.5 text-right whitespace-nowrap">{b.label}</th>)}
                    <th scope="col" className="micro-label px-3 py-2.5 text-left">Last paid</th>
                    <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(r => {
                    const over = r.credit_limit != null && r.balance > r.credit_limit
                    return (
                      <tr key={r.customer_id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td className="pl-5 pr-3 py-2.5 max-w-[260px]">
                          <Link href={`/customers/${r.customer_id}`} className="product-link font-semibold text-[14px] truncate block">{r.business_name}</Link>
                          <div className="text-[12px] flex flex-wrap gap-x-2" style={{ color: 'var(--text-muted)' }}>
                            <span>{r.city ?? '—'}</span><span>· {r.credit_days} days credit</span>
                            {over && <span className="font-bold" style={{ color: 'var(--danger-text)' }}>· Over limit</span>}
                            {r.unused_credit > 0 && <span style={{ color: 'var(--info-text)' }}>· {money(r.unused_credit)} advance</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] font-bold tabular-nums whitespace-nowrap">{drCr(r.balance)}</td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] font-semibold tabular-nums whitespace-nowrap" style={{ color: r.overdue ? 'var(--danger-text)' : 'var(--text-muted)' }}>{r.overdue ? money(r.overdue) : '—'}</td>
                        {BUCKETS.map(b => {
                          const v = r[b.key] as number
                          return <td key={b.id} className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap" style={{ color: v ? 'var(--text-primary)' : 'var(--text-muted)' }}>{v ? money(v) : '—'}</td>
                        })}
                        <td className="px-3 py-2.5 text-[13px] whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>{fmtDate(r.last_receipt_date)}</td>
                        <td className="pl-3 pr-5 py-2.5">
                          <div className="flex justify-end gap-1">
                            {r.outstanding > 0 && (
                              <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} disabled={sending === r.customer_id} onClick={() => remind(r)}
                                aria-label={`Send WhatsApp reminder to ${r.business_name}`} title="WhatsApp reminder">
                                <MessageCircle size={15} aria-hidden="true" />
                              </button>
                            )}
                            <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setReceiptFor(r.customer_id)}
                              aria-label={`Record receipt from ${r.business_name}`} title="Record receipt">
                              <Wallet size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
      </ListCard>
      <ListPagination page={page} pageSize={pageSize} total={filtered.length} noun="customers" onPage={setPage} onPageSize={s => { setPageSize(s); setPage(1) }} />

      <RecordReceiptModal open={receiptFor != null} onClose={() => setReceiptFor(null)} customerId={receiptFor || null} onSaved={load} />
    </div>
  )
}

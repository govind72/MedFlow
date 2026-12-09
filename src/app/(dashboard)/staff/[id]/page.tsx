'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useListHref, useUrlState } from '@/hooks/useUrlState'
import Link from 'next/link'
import { ArrowLeft, BadgePercent, BookOpen, CalendarDays, CheckCircle2, FileSpreadsheet, HandCoins, History, ListChecks, Lock, Pencil, Phone, ReceiptText, Trash2, UserPlus, UserRound, Users, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { ListCard } from '@/components/shared/ListCard'
import { EmptyState } from '@/components/shared/EmptyState'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { SectionTitle, TabbedCard, type TabDef } from '@/components/shared/TabbedCard'
import { StaffModal } from '@/components/staff/StaffModal'
import { StaffPaymentModal } from '@/components/staff/StaffPaymentModal'
import { AssignCustomersModal } from '@/components/staff/AssignCustomersModal'
import { BalanceText, StaffAvatar, billCommissionLabel } from '@/components/staff/StaffBits'
import { StaffLedgerTab } from '@/components/staff/StaffLedgerTab'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { fmtDate, money, round2, toNumbers } from '@/lib/accounts'
import { type CommissionLine, type Staff, type StaffBalance, type StaffPayment, BASIS_LABEL, fetchStaff, monthLabel, monthStart, staffError } from '@/lib/staff'
import { downloadCsv } from '@/lib/export/csv'

type Tab = 'ledger' | 'history' | 'collections' | 'bills' | 'payments' | 'customers'
const TABS: TabDef<Tab>[] = [
  { key: 'ledger', label: 'Ledger', Icon: BookOpen },
  { key: 'history', label: 'Monthly History', Icon: CalendarDays },
  { key: 'collections', label: 'Collections', Icon: ListChecks },
  { key: 'bills', label: 'Bills', Icon: ReceiptText },
  { key: 'payments', label: 'Payments', Icon: Wallet },
  { key: 'customers', label: 'Customers', Icon: Users },
]

interface Bill {
  id: string; bill_number: string | null; order_date: string; customer_id: string; customer_name: string
  total_amount: number; amount_received: number; amount_credited: number; payment_status: string
  commission_type: 'percent' | 'amount' | null; commission_value: number | null
}
interface AssignedCustomer { id: string; business_name: string; city: string | null; district: string | null; commission_pct: number | null; status: string }
interface MonthRow { month: string; bills: number; collected: number; earned: number; paid: number; closing: number }

const th = 'micro-label px-3 py-2.5'
const first = 'pl-5 pr-3'
const last = 'pl-3 pr-5'

/** One MR: who they are, their customers and bills, every collection, every payment, and how the balance moved month by month. */
export default function StaffProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  // Back to the list with the filters it had when you left it.
  const listHref = useListHref('/staff')
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'

  const [allStaff, setAllStaff] = useState<Staff[]>([])
  const [balance, setBalance] = useState<StaffBalance | null>(null)
  const [lines, setLines] = useState<CommissionLine[]>([])
  const [payments, setPayments] = useState<StaffPayment[]>([])
  const [bills, setBills] = useState<Bill[]>([])
  const [customers, setCustomers] = useState<AssignedCustomer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useUrlState<Tab>('tab', 'ledger', ['ledger', 'history', 'collections', 'bills', 'payments', 'customers'])
  const [monthFilter, setMonthFilter] = useUrlState('month', 'all')
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [removing, setRemoving] = useState<StaffPayment | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!isAdmin) { setLoading(false); return }
    setLoading(true)
    const sb = createClient()
    const [s, b, l, p, o, c] = await Promise.all([
      fetchStaff(businessId),
      sb.from('v_staff_balances').select('*').eq('staff_id', id).maybeSingle(),
      sb.from('v_commission_lines').select('*').eq('staff_id', id).order('payment_date', { ascending: false }),
      sb.from('staff_payments').select('*').eq('staff_id', id).order('paid_on', { ascending: false }).order('created_at', { ascending: false }),
      sb.from('orders').select('id, bill_number, order_date, customer_id, total_amount, amount_received, amount_credited, payment_status, commission_type, commission_value, customers(business_name)')
        .eq('staff_id', id).order('order_date', { ascending: false }).limit(500),
      sb.from('customers').select('id, business_name, city, district, commission_pct, status').eq('assigned_staff_id', id).order('business_name'),
    ])
    const firstErr = [b.error, l.error, p.error, o.error, c.error].find(Boolean)
    setError(s.error ?? (firstErr ? staffError(firstErr.message) : null))
    setAllStaff(s.data)
    setBalance(b.data ? toNumbers(b.data as StaffBalance, ['earned', 'paid', 'balance']) : null)
    setLines(((l.data ?? []) as CommissionLine[]).map(r => toNumbers(r, ['collected', 'rate', 'commission', 'bill_amount', 'bill_commission'])))
    setPayments(((p.data ?? []) as StaffPayment[]).map(r => toNumbers(r, ['amount'])))
    type RawBill = Omit<Bill, 'customer_name'> & { customers: { business_name: string } | { business_name: string }[] | null }
    setBills(((o.data ?? []) as unknown as RawBill[]).map(({ customers: cu, ...r }) => ({
      ...toNumbers(r, ['total_amount', 'amount_received', 'amount_credited', 'commission_value']),
      amount_credited: Number(r.amount_credited ?? 0),
      customer_name: (Array.isArray(cu) ? cu[0]?.business_name : cu?.business_name) ?? 'Customer',
    })))
    setCustomers(((c.data ?? []) as AssignedCustomer[]).map(r => ({ ...r, commission_pct: r.commission_pct == null ? null : Number(r.commission_pct) })))
    setLoading(false)
  }, [businessId, id, isAdmin])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  const staff = allStaff.find(s => s.id === id) ?? null
  const earned = balance?.earned ?? round2(lines.reduce((s, l) => s + l.commission, 0))
  const paid = balance?.paid ?? round2(payments.reduce((s, p) => s + p.amount, 0))
  const owed = round2(earned - paid)
  const collectedAll = round2(lines.reduce((s, l) => s + l.collected, 0))

  // Month by month: what was collected and earned, what was paid, and the balance at the end of each month.
  const history: MonthRow[] = useMemo(() => {
    const map = new Map<string, { bills: Set<string>; collected: number; earned: number; paid: number }>()
    const get = (m: string) => map.get(m) ?? (map.set(m, { bills: new Set(), collected: 0, earned: 0, paid: 0 }), map.get(m)!)
    for (const l of lines) { const e = get(l.month.slice(0, 10)); e.bills.add(l.order_id); e.collected += l.collected; e.earned += l.commission }
    for (const p of payments) get(monthStart(p.paid_on)).paid += p.amount
    const out: MonthRow[] = []
    for (const [month, e] of [...map.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const prev = out.length ? out[out.length - 1].closing : 0
      out.push({ month, bills: e.bills.size, collected: round2(e.collected), earned: round2(e.earned), paid: round2(e.paid), closing: round2(prev + e.earned - e.paid) })
    }
    return out.reverse()
  }, [lines, payments])

  const earnedByBill = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of lines) m.set(l.order_id, round2((m.get(l.order_id) ?? 0) + l.commission))
    return m
  }, [lines])

  const shownLines = monthFilter === 'all' ? lines : lines.filter(l => l.month.slice(0, 10) === monthFilter)
  const lineMonths = history.filter(h => h.bills > 0).map(h => h.month)

  function openMonth(month: string) { setMonthFilter(month); setTab('collections') }

  async function removePayment() {
    if (!removing) return
    setBusy(true)
    const { error: err } = await createClient().from('staff_payments').delete().eq('id', removing.id)
    setBusy(false)
    if (err) { toast.error(staffError(err.message)); return }
    toast.success('Payment removed.')
    setRemoving(null)
    load()
  }

  function exportCsv() {
    if (!staff) return
    const n = staff.name
    if (tab === 'ledger') return
    if (tab === 'history') downloadCsv(`${n} monthly history.csv`, ['Month', 'Bills collected', 'Collected', 'Commission earned', 'Paid', 'Balance at month end'],
      history.map(h => [monthLabel(h.month), h.bills, h.collected.toFixed(2), h.earned.toFixed(2), h.paid.toFixed(2), h.closing.toFixed(2)]))
    else if (tab === 'collections') downloadCsv(`${n} collections${monthFilter === 'all' ? '' : ` ${monthLabel(monthFilter)}`}.csv`, ['Date', 'Receipt', 'Bill', 'Bill amount', 'Customer', 'Collected', 'Commission basis', 'Rate %', 'Commission'],
      shownLines.map(l => [l.payment_date, l.receipt_no, l.bill_number ?? '', l.bill_amount.toFixed(2), l.customer_name, l.collected.toFixed(2), BASIS_LABEL[l.basis], l.rate, l.commission.toFixed(2)]))
    else if (tab === 'bills') downloadCsv(`${n} bills.csv`, ['Date', 'Bill', 'Customer', 'Amount', 'Received', 'Status', 'Commission set', 'Commission earned'],
      bills.map(b => [b.order_date, b.bill_number ?? '', b.customer_name, b.total_amount.toFixed(2), (b.amount_received + b.amount_credited).toFixed(2), b.payment_status, billCommissionLabel(b.commission_type, b.commission_value), (earnedByBill.get(b.id) ?? 0).toFixed(2)]))
    else if (tab === 'payments') downloadCsv(`${n} payments.csv`, ['Date', 'Amount', 'Mode', 'Reference', 'Notes'],
      payments.map(p => [p.paid_on, p.amount.toFixed(2), p.mode ?? '', p.reference ?? '', p.notes ?? '']))
    else downloadCsv(`${n} customers.csv`, ['Customer', 'City', 'Rate %', 'Status'],
      customers.map(c => [c.business_name, c.city ?? c.district ?? '', c.commission_pct ?? staff.commission_pct, c.status]))
  }

  const back = (
    <Link href={listHref} className="product-link inline-flex items-center gap-1.5 text-[13.5px] font-medium">
      <ArrowLeft size={16} aria-hidden="true" />Staff & Commission
    </Link>
  )

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        {back}
        <ListCard icon={Lock} title="Owners and admins only">
          <EmptyState icon={Lock} title="You don’t have access to staff profiles" description="Ask the owner of your business to show you this page." />
        </ListCard>
      </div>
    )
  }

  if (loading && !staff) {
    return (
      <div className="space-y-5" aria-busy="true">
        {back}
        <div className="skeleton rounded-2xl" style={{ height: 132 }} />
        <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton rounded-2xl" style={{ height: 104 }} />)}</div>
        <div className="skeleton rounded-2xl" style={{ height: 320 }} />
      </div>
    )
  }

  if (!staff) {
    return (
      <div className="space-y-5">
        {back}
        <ListCard icon={UserRound} title="Staff member">
          <EmptyState icon={UserRound} title="This staff member wasn’t found" description={error ?? 'They may have been removed. Go back to the staff list to pick someone else.'} />
        </ListCard>
      </div>
    )
  }

  const muted = <span style={{ color: 'var(--text-muted)' }}>—</span>
  const counts: Partial<Record<Tab, number>> = { ledger: lines.length + payments.length, collections: lines.length, bills: bills.length, payments: payments.length, customers: customers.length }

  return (
    <div className="space-y-6">
      {back}

      {/* 1. Who they are */}
      <section aria-labelledby="staff-name" className="rounded-2xl p-5 shadow-sm" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <StaffAvatar name={staff.name} size={56} inactive={!staff.is_active} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 id="staff-name" className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>{staff.name}</h1>
                <span className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: 'var(--teal-50)', color: 'var(--teal-500)' }}>{staff.role}</span>
                {!staff.is_active && <span className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>Inactive</span>}
              </div>
              <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
                <div className="flex items-center gap-1.5">
                  <dt className="sr-only">Mobile</dt>
                  <Phone size={14} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
                  <dd>{staff.phone ? <a href={`tel:${staff.phone}`} className="product-link">{staff.phone}</a> : <span style={{ color: 'var(--text-muted)' }}>No mobile</span>}</dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <dt className="sr-only">Usual commission</dt>
                  <BadgePercent size={14} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
                  <dd>Usual rate <strong style={{ color: 'var(--text-primary)' }}>{staff.commission_pct}%</strong></dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <dt className="sr-only">Added on</dt>
                  <CalendarDays size={14} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
                  <dd>Since {fmtDate(staff.created_at.slice(0, 10))}</dd>
                </div>
              </dl>
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Staff actions">
            <button type="button" className="btn-primary shadow-md" onClick={() => setPaying(true)}><HandCoins size={16} aria-hidden="true" />Pay {staff.name.split(' ')[0]}</button>
            <button type="button" className="btn-outline" onClick={() => setAssigning(true)}><UserPlus size={16} aria-hidden="true" />Assign Customers</button>
            <button type="button" className="btn-outline" onClick={() => setEditing(true)}><Pencil size={16} aria-hidden="true" />Edit</button>
          </div>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{error}</p>}

      {/* 2. Money to date */}
      <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
        <KpiCard title={owed < -0.004 ? 'Paid in advance' : 'Balance to pay'} value={money(Math.abs(owed))} subtitle={owed > 0.004 ? 'Still owed to date' : owed < -0.004 ? 'More paid than earned' : 'Paid up'}
          icon={<HandCoins size={18} />} accent={owed < -0.004 ? 'var(--info)' : 'var(--warning)'} accentBg={owed < -0.004 ? 'var(--info-bg)' : 'var(--warning-bg)'} loading={loading} />
        <KpiCard title="Commission earned" value={money(earned)} subtitle={collectedAll ? `On ${money(collectedAll)} collected` : 'No collections yet'} icon={<BadgePercent size={18} />} accent="var(--info)" accentBg="var(--info-bg)" loading={loading} />
        <KpiCard title="Paid so far" value={money(paid)} subtitle={balance?.last_paid_on ? `Last paid ${fmtDate(balance.last_paid_on)}` : 'No payments yet'} icon={<CheckCircle2 size={18} />} accent="var(--success)" accentBg="var(--success-bg)" loading={loading} />
        <KpiCard title="Customers" value={customers.length} subtitle={`${bills.length} ${bills.length === 1 ? 'bill' : 'bills'} made`} icon={<Users size={18} />} loading={loading} />
      </div>

      {/* 3. Everything that happened */}
      <section aria-labelledby="staff-records" className="space-y-4">
        <SectionTitle id="staff-records" icon={History} title="History" sub="Ledger, month by month, every collection, bill, payment and customer"
          actions={tab === 'ledger' ? undefined : <button type="button" className="btn-outline" onClick={exportCsv} disabled={loading}><FileSpreadsheet size={16} aria-hidden="true" />Excel</button>} />
        <TabbedCard id="staff" label="Staff records" tabs={TABS} active={tab} onChange={setTab} counts={counts}>
          {tab === 'ledger' && <StaffLedgerTab staffId={staff.id} staffName={staff.name} lines={lines} payments={payments} />}

          {tab === 'history' && (history.length === 0 ? <EmptyState icon={CalendarDays} title="No history yet" description="Collections on this MR’s bills and payments you make will build up here month by month." /> : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" style={{ minWidth: 720 }}>
                <caption className="sr-only">Commission and payments by month, newest first</caption>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <th scope="col" className={`${th} ${first} text-left`}>Month</th>
                    <th scope="col" className={`${th} text-right`}>Collected</th>
                    <th scope="col" className={`${th} text-right`}>Earned</th>
                    <th scope="col" className={`${th} text-right`}>Paid</th>
                    <th scope="col" className={`${th} ${last} text-right`}>Balance at month end</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map(h => (
                    <tr key={h.month} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <th scope="row" className={`${first} py-2.5 text-left font-normal`}>
                        {h.bills > 0
                          ? <button type="button" className="product-link text-[14px] font-semibold text-left" onClick={() => openMonth(h.month)} aria-label={`${monthLabel(h.month)}: show collections`}>{monthLabel(h.month)}</button>
                          : <span className="text-[14px] font-semibold">{monthLabel(h.month)}</span>}
                        {h.bills > 0 && <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{h.bills} {h.bills === 1 ? 'bill' : 'bills'}</div>}
                      </th>
                      <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">{h.collected ? money(h.collected) : muted}</td>
                      <td className="px-3 py-2.5 text-right text-[14px] font-bold tabular-nums">{h.earned ? money(h.earned) : muted}</td>
                      <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums" style={{ color: h.paid ? 'var(--success-text)' : undefined }}>{h.paid ? money(h.paid) : muted}</td>
                      <td className={`${last} py-2.5 text-right`}><BalanceText balance={h.closing} /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: 'var(--bg-subtle)' }}>
                    <th scope="row" className={`${first} py-2.5 text-left text-[13px] font-bold`}>All time</th>
                    <td className="px-3 py-2.5 text-right text-[13.5px] font-bold tabular-nums">{money(collectedAll)}</td>
                    <td className="px-3 py-2.5 text-right text-[14px] font-extrabold tabular-nums">{money(earned)}</td>
                    <td className="px-3 py-2.5 text-right text-[13.5px] font-bold tabular-nums">{money(paid)}</td>
                    <td className={`${last} py-2.5 text-right`}><BalanceText balance={owed} /></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ))}

          {tab === 'collections' && (
            <>
              <div className="flex flex-wrap items-center gap-2 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <label htmlFor="collections-month" className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>Month</label>
                <select id="collections-month" className="form-input" style={{ width: 'auto', height: 36 }} value={monthFilter} onChange={e => setMonthFilter(e.target.value)}>
                  <option value="all">All months</option>
                  {lineMonths.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select>
                <span className="ml-auto text-[13px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {money(round2(shownLines.reduce((s, l) => s + l.collected, 0)))} collected, {money(round2(shownLines.reduce((s, l) => s + l.commission, 0)))} earned
                </span>
              </div>
              {shownLines.length === 0 ? <EmptyState icon={ListChecks} title="No collections" description="Receipts against this MR’s bills show here, with the commission each one earned." /> : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse" style={{ minWidth: 760 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <th scope="col" className={`${th} ${first} text-left`}>Date</th>
                        <th scope="col" className={`${th} text-left`}>Bill</th>
                        <th scope="col" className={`${th} text-left`}>Customer</th>
                        <th scope="col" className={`${th} text-right`}>Collected</th>
                        <th scope="col" className={`${th} text-left`}>Based on</th>
                        <th scope="col" className={`${th} ${last} text-right`}>Commission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownLines.map(l => (
                        <tr key={l.payment_id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td className={`${first} py-2.5 text-[13px] whitespace-nowrap`}>
                            {fmtDate(l.payment_date)}
                            <div><Link href={`/print/receipt/${l.receipt_id}`} target="_blank" className="product-link font-mono text-[12px]">{l.receipt_no}</Link></div>
                          </td>
                          <td className="px-3 py-2.5 text-[13px] whitespace-nowrap"><span className="font-mono">{l.bill_number ?? '—'}</span><div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>of {money(l.bill_amount)}</div></td>
                          <td className="px-3 py-2.5 text-[13px]"><Link href={`/customers/${l.customer_id}`} className="product-link">{l.customer_name}</Link></td>
                          <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">{money(l.collected)}</td>
                          <td className="px-3 py-2.5 text-[12.5px] whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                            {l.basis === 'amount' ? `${money(l.bill_commission ?? 0)} on bill` : `${l.rate}%`}
                            <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{BASIS_LABEL[l.basis]}</div>
                          </td>
                          <td className={`${last} py-2.5 text-right text-[13.5px] font-bold tabular-nums`}>{money(l.commission)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {tab === 'bills' && (bills.length === 0 ? <EmptyState icon={ReceiptText} title="No bills yet" description="Bills for this MR’s customers show here once you add them in Orders." /> : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" style={{ minWidth: 820 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <th scope="col" className={`${th} ${first} text-left`}>Bill</th>
                    <th scope="col" className={`${th} text-left`}>Customer</th>
                    <th scope="col" className={`${th} text-right`}>Amount</th>
                    <th scope="col" className={`${th} text-right`}>Received</th>
                    <th scope="col" className={`${th} text-left`}>Commission</th>
                    <th scope="col" className={`${th} ${last} text-right`}>Earned so far</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map(b => {
                    const got = round2(b.amount_received + b.amount_credited)
                    const statusColor = b.payment_status === 'Paid' ? 'var(--success-text)' : b.payment_status === 'Partially Paid' ? 'var(--warning-text)' : 'var(--danger-text)'
                    return (
                      <tr key={b.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td className={`${first} py-2.5 text-[13px] whitespace-nowrap`}>
                          <span className="font-mono font-semibold">{b.bill_number || '—'}</span>
                          <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{fmtDate(b.order_date)}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[13px]"><Link href={`/customers/${b.customer_id}`} className="product-link">{b.customer_name}</Link></td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">{money(b.total_amount)}</td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap">
                          {got ? money(got) : muted}
                          <div className="text-[12px] font-semibold" style={{ color: statusColor }}>{b.payment_status}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[12.5px] whitespace-nowrap" style={{ color: b.commission_type ? 'var(--text-primary)' : 'var(--text-muted)' }}>{billCommissionLabel(b.commission_type, b.commission_value)}</td>
                        <td className={`${last} py-2.5 text-right text-[13.5px] font-bold tabular-nums`}>{earnedByBill.get(b.id) ? money(earnedByBill.get(b.id)!) : muted}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ))}

          {tab === 'payments' && (
            <>
              <div className="flex flex-wrap items-center gap-2 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <span className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>Earned {money(earned)}, paid {money(paid)}. Balance <BalanceText balance={owed} size={13} /></span>
                <button type="button" className="btn-primary ml-auto" style={{ height: 34, padding: '0 12px', fontSize: 13 }} onClick={() => setPaying(true)}><HandCoins size={14} aria-hidden="true" />Pay</button>
              </div>
              {payments.length === 0 ? <EmptyState icon={HandCoins} title="No payments yet" description={`Payments you make to ${staff.name} show here.`} /> : (
                <ul>
                  {payments.map(p => (
                    <li key={p.id} className="flex items-start gap-3 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <span aria-hidden="true" className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}><Wallet size={15} /></span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[14px] font-bold tabular-nums">{money(p.amount)}</div>
                        <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{fmtDate(p.paid_on)}{p.mode ? `, ${p.mode}` : ''}{p.reference ? `, ref ${p.reference}` : ''}</div>
                        {p.notes && <div className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>{p.notes}</div>}
                      </div>
                      <button type="button" className="row-icon-btn row-icon-btn--danger" style={{ width: 32, height: 32 }} onClick={() => setRemoving(p)} aria-label={`Remove payment of ${money(p.amount)} on ${fmtDate(p.paid_on)}`} title="Remove payment">
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {tab === 'customers' && (
            <>
              <div className="flex flex-wrap items-center gap-2 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <span className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>New bills for these customers go to {staff.name}.</span>
                <button type="button" className="btn-outline ml-auto" style={{ height: 34, padding: '0 12px', fontSize: 13 }} onClick={() => setAssigning(true)}><UserPlus size={14} aria-hidden="true" />Assign Customers</button>
              </div>
              {customers.length === 0 ? <EmptyState icon={Users} title="No customers yet" description={`Assign customers to ${staff.name} to start earning commission on their bills.`} /> : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse" style={{ minWidth: 560 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <th scope="col" className={`${th} ${first} text-left`}>Customer</th>
                        <th scope="col" className={`${th} text-left`}>City</th>
                        <th scope="col" className={`${th} text-right`}>Rate</th>
                        <th scope="col" className={`${th} ${last} text-right`}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map(c => (
                        <tr key={c.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td className={`${first} py-2.5 text-[14px]`}><Link href={`/customers/${c.id}`} className="product-link font-semibold">{c.business_name}</Link></td>
                          <td className="px-3 py-2.5 text-[13px]" style={{ color: 'var(--text-secondary)' }}>{c.city ?? c.district ?? muted}</td>
                          <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">
                            {c.commission_pct ?? staff.commission_pct}%
                            <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{c.commission_pct != null ? 'Customer rate' : 'Usual rate'}</div>
                          </td>
                          <td className={`${last} py-2.5 text-right text-[12.5px] font-semibold`} style={{ color: c.status === 'Active' ? 'var(--success-text)' : 'var(--text-muted)' }}>{c.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </TabbedCard>
      </section>

      <StaffModal open={editing} onClose={() => setEditing(false)} staff={staff} onSaved={load} />
      <AssignCustomersModal open={assigning} onClose={() => setAssigning(false)} staff={assigning ? staff : null} staffNames={Object.fromEntries(allStaff.map(s => [s.id, s.name]))} onSaved={load} />
      <StaffPaymentModal open={paying} onClose={() => setPaying(false)} staff={paying ? staff : null} balance={Math.max(0, owed)} onSaved={load} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={removePayment} loading={busy} icon={<Trash2 size={20} />}
        title="Remove this payment?"
        description={removing ? <>The payment of {money(removing.amount)} on {fmtDate(removing.paid_on)} will be removed and {staff.name}’s balance goes back up. This can’t be undone.</> : ''}
        confirmLabel="Remove Payment" busyLabel="Removing…" />
    </div>
  )
}

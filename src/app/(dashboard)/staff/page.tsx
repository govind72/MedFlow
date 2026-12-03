'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { BadgePercent, ChevronLeft, ChevronRight, FileSpreadsheet, HandCoins, IndianRupee, Pencil, Plus, UserRound, Users, CheckCircle2, ListChecks, Lock, Trash2, Scale, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { ListCard } from '@/components/shared/ListCard'
import { EmptyState } from '@/components/shared/EmptyState'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { StaffModal } from '@/components/staff/StaffModal'
import { StaffPaymentModal } from '@/components/staff/StaffPaymentModal'
import { AssignCustomersModal } from '@/components/staff/AssignCustomersModal'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { fmtDate, money, toNumbers, todayIso, round2 } from '@/lib/accounts'
import { type CommissionLine, type Staff, type StaffBalance, type StaffPayment, BASIS_LABEL, fetchStaff, monthEnd, monthLabel, monthStart, shiftMonth, staffError } from '@/lib/staff'
import { downloadCsv } from '@/lib/export/csv'

interface Row { staff: Staff; customers: number; collected: number; commission: number; bills: number; paidMonth: number; balance: StaffBalance | null }

/** MRs, the commission they earn on collections, and what you have paid them. */
export default function StaffCommissionPage() {
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const [month, setMonth] = useState(monthStart())
  const [staff, setStaff] = useState<Staff[]>([])
  const [lines, setLines] = useState<CommissionLine[]>([])
  const [monthPayments, setMonthPayments] = useState<StaffPayment[]>([])
  const [balances, setBalances] = useState<StaffBalance[]>([])
  const [custCounts, setCustCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [history, setHistory] = useState<StaffPayment[]>([])
  const [editing, setEditing] = useState<Staff | null | undefined>(undefined)
  const [paying, setPaying] = useState<Row | null>(null)
  const [removing, setRemoving] = useState<StaffPayment | null>(null)
  const [assigning, setAssigning] = useState<Staff | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!isAdmin) { setLoading(false); return }
    setLoading(true)
    const sb = createClient()
    const [s, l, p, b, c] = await Promise.all([
      fetchStaff(businessId),
      sb.from('v_commission_lines').select('*').eq('business_id', businessId).eq('month', month).order('payment_date'),
      sb.from('staff_payments').select('*').eq('business_id', businessId).gte('paid_on', month).lte('paid_on', monthEnd(month)),
      sb.from('v_staff_balances').select('*').eq('business_id', businessId),
      sb.from('customers').select('assigned_staff_id').eq('business_id', businessId).not('assigned_staff_id', 'is', null),
    ])
    const firstErr = [l.error, p.error, b.error].find(Boolean)
    setError(s.error ?? (firstErr ? staffError(firstErr.message) : null))
    setStaff(s.data)
    setLines(((l.data ?? []) as CommissionLine[]).map(r => toNumbers(r, ['collected', 'rate', 'commission', 'bill_amount', 'bill_commission'])))
    setMonthPayments(((p.data ?? []) as StaffPayment[]).map(r => toNumbers(r, ['amount'])))
    setBalances(((b.data ?? []) as StaffBalance[]).map(r => toNumbers(r, ['earned', 'paid', 'balance'])))
    const counts: Record<string, number> = {}
    for (const r of (c.data ?? []) as { assigned_staff_id: string }[]) counts[r.assigned_staff_id] = (counts[r.assigned_staff_id] ?? 0) + 1
    setCustCounts(counts)
    setLoading(false)
  }, [businessId, month, isAdmin])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  // Payment history of the open staff member.
  const loadHistory = useCallback(async (staffId: string) => {
    const { data } = await createClient().from('staff_payments').select('*').eq('staff_id', staffId).order('paid_on', { ascending: false }).order('created_at', { ascending: false }).limit(100)
    setHistory(((data ?? []) as StaffPayment[]).map(r => toNumbers(r, ['amount'])))
  }, [])
  useEffect(() => { if (selected) Promise.resolve().then(() => loadHistory(selected)) }, [selected, loadHistory])

  const refresh = useCallback(() => { load(); if (selected) loadHistory(selected) }, [load, loadHistory, selected])

  const rows: Row[] = useMemo(() => staff
    .map(st => {
      const mine = lines.filter(l => l.staff_id === st.id)
      return {
        staff: st,
        customers: custCounts[st.id] ?? 0,
        collected: round2(mine.reduce((s, l) => s + l.collected, 0)),
        commission: round2(mine.reduce((s, l) => s + l.commission, 0)),
        bills: new Set(mine.map(l => l.order_id)).size,
        paidMonth: round2(monthPayments.filter(p => p.staff_id === st.id).reduce((s, p) => s + p.amount, 0)),
        balance: balances.find(b => b.staff_id === st.id) ?? null,
      }
    })
    // Inactive staff only show while something is owed or happened this month.
    .filter(r => r.staff.is_active || r.commission > 0 || r.paidMonth > 0 || Math.abs(r.balance?.balance ?? 0) > 0.004)
    .sort((a, b) => (b.balance?.balance ?? 0) - (a.balance?.balance ?? 0) || b.commission - a.commission || a.staff.name.localeCompare(b.staff.name)), [staff, lines, monthPayments, balances, custCounts])

  const totals = useMemo(() => ({
    collected: round2(rows.reduce((s, r) => s + r.collected, 0)),
    earned: round2(rows.reduce((s, r) => s + r.commission, 0)),
    paidMonth: round2(rows.reduce((s, r) => s + r.paidMonth, 0)),
    owed: round2(balances.reduce((s, b) => s + Math.max(0, b.balance), 0)),
    owedTo: balances.filter(b => b.balance > 0.004).length,
  }), [rows, balances])

  const sel = rows.find(r => r.staff.id === selected) ?? null
  const selLines = sel ? lines.filter(l => l.staff_id === sel.staff.id) : []
  const isCurrentMonth = month === monthStart()

  async function removePayment() {
    if (!removing) return
    setBusy(true)
    const { error: err } = await createClient().from('staff_payments').delete().eq('id', removing.id)
    setBusy(false)
    if (err) { toast.error(staffError(err.message)); return }
    toast.success('Payment removed.')
    setRemoving(null)
    refresh()
  }

  function exportCsv() {
    const label = monthLabel(month)
    if (sel) {
      downloadCsv(`Commission ${sel.staff.name} ${label}.csv`, ['Date', 'Receipt', 'Bill', 'Bill amount', 'Customer', 'Collected', 'Commission basis', 'Rate %', 'Commission'],
        selLines.map(l => [l.payment_date, l.receipt_no, l.bill_number ?? '', l.bill_amount.toFixed(2), l.customer_name, l.collected.toFixed(2), BASIS_LABEL[l.basis], l.rate, l.commission.toFixed(2)]))
      return
    }
    downloadCsv(`Commission ${label}.csv`, ['Staff', 'Role', 'Mobile', 'Customers', 'Usual rate %', 'Bills collected', 'Collected', 'Commission this month', 'Paid this month', 'Earned to date', 'Paid to date', 'Balance'],
      rows.map(r => [r.staff.name, r.staff.role, r.staff.phone ?? '', r.customers, r.staff.commission_pct, r.bills, r.collected.toFixed(2), r.commission.toFixed(2), r.paidMonth.toFixed(2),
        (r.balance?.earned ?? 0).toFixed(2), (r.balance?.paid ?? 0).toFixed(2), (r.balance?.balance ?? 0).toFixed(2)]))
  }

  const muted = <span style={{ color: 'var(--text-muted)' }}>—</span>

  if (!isAdmin) {
    return (
      <div className="page-fade max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-6 pb-20">
        <PageHeader icon={BadgePercent} title="Staff & Commission" subtitle="MRs, their customers and the commission they earn" />
        <ListCard icon={Lock} title="Owners and admins only">
          <EmptyState icon={Lock} title="You don’t have access to commission" description="Ask the owner of your business to show you this page." />
        </ListCard>
      </div>
    )
  }

  return (
    <div className="page-fade max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-6 pb-20">
      <PageHeader icon={BadgePercent} title="Staff & Commission" subtitle="Commission earned on collections, what you’ve paid, and what’s still owed"
        actions={<>
          <button type="button" className="btn-outline" onClick={exportCsv} disabled={loading || !rows.length}><FileSpreadsheet size={16} aria-hidden="true" />Excel</button>
          <button type="button" className="btn-primary shadow-md" onClick={() => setEditing(null)}><Plus size={16} aria-hidden="true" />Add Staff</button>
        </>} />

      {/* Month */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Month">
        <button type="button" className="row-icon-btn" style={{ width: 40, height: 40 }} onClick={() => setMonth(m => shiftMonth(m, -1))} aria-label="Previous month" title="Previous month">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <label className="sr-only" htmlFor="commission-month">Month</label>
        <input id="commission-month" type="month" className="form-input" style={{ width: 'auto', height: 40 }} value={month.slice(0, 7)} max={todayIso().slice(0, 7)}
          onChange={e => { if (e.target.value) setMonth(`${e.target.value}-01`) }} />
        <button type="button" className="row-icon-btn" style={{ width: 40, height: 40 }} disabled={isCurrentMonth} onClick={() => setMonth(m => shiftMonth(m, 1))} aria-label="Next month" title="Next month">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <span className="ml-1 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{monthLabel(month)}</span>
        {isCurrentMonth && <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>(month so far)</span>}
      </div>

      <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Collected by staff" value={money(totals.collected)} subtitle={`In ${monthLabel(month)}`} icon={<IndianRupee size={18} />} loading={loading} />
        <KpiCard title="Commission earned" value={money(totals.earned)} subtitle={totals.collected ? `${round2((totals.earned / totals.collected) * 100)}% of collections` : 'No collections yet'} icon={<BadgePercent size={18} />} accent="var(--info)" accentBg="var(--info-bg)" loading={loading} />
        <KpiCard title="Paid this month" value={money(totals.paidMonth)} subtitle="Payments to staff" icon={<CheckCircle2 size={18} />} accent="var(--success)" accentBg="var(--success-bg)" loading={loading} />
        <KpiCard title="Balance to pay" value={money(totals.owed)} subtitle={totals.owedTo ? `Owed to ${totals.owedTo} ${totals.owedTo === 1 ? 'staff member' : 'staff members'}, all months` : 'Everyone is paid up'} icon={<HandCoins size={18} />} accent="var(--warning)" accentBg="var(--warning-bg)" loading={loading} />
      </div>

      {error && <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{error}</p>}

      <ListCard icon={Users} title="Staff" count={`${rows.length} ${rows.length === 1 ? 'staff member' : 'staff members'}`}>
        {loading ? <div className="grid gap-2 p-5">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 52 }} />)}</div>
          : rows.length === 0 ? (
            <EmptyState icon={UserRound} title="No staff yet" description="Add your MRs, then give each customer an MR from the customer’s Credit Terms & MR."
              action={<button type="button" className="btn-primary" onClick={() => setEditing(null)}><Plus size={16} aria-hidden="true" />Add Staff</button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" style={{ minWidth: 980 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                    <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Staff</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Customers</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Collected</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Commission</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Paid</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Balance to date</th>
                    <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => {
                    const bal = r.balance?.balance ?? 0
                    const on = selected === r.staff.id
                    return (
                      <tr key={r.staff.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)', background: on ? 'var(--teal-50)' : undefined }}>
                        <td className="pl-5 pr-3 py-2.5">
                          <button type="button" className="product-link font-semibold text-[14px] text-left" onClick={() => setSelected(on ? null : r.staff.id)} aria-expanded={on} aria-controls="staff-detail">
                            {r.staff.name}
                          </button>
                          <div className="text-[12px] flex flex-wrap gap-x-2" style={{ color: 'var(--text-muted)' }}>
                            <span>{r.staff.role}</span><span>· usual {r.staff.commission_pct}%</span>{r.staff.phone && <span>· {r.staff.phone}</span>}
                            {!r.staff.is_active && <span className="font-bold" style={{ color: 'var(--danger-text)' }}>· Inactive</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">
                          <button type="button" className="product-link tabular-nums" onClick={() => setAssigning(r.staff)} aria-label={`${r.customers} customers. Assign customers to ${r.staff.name}`}>
                            {r.customers || 'Assign'}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap">
                          {r.collected ? money(r.collected) : muted}
                          {r.bills > 0 && <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{r.bills} {r.bills === 1 ? 'bill' : 'bills'}</div>}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[14px] font-bold tabular-nums whitespace-nowrap">{r.commission ? money(r.commission) : muted}</td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap">{r.paidMonth ? money(r.paidMonth) : muted}</td>
                        <td className="px-3 py-2.5 text-right text-[14px] tabular-nums whitespace-nowrap">
                          {bal > 0.004 ? <span className="font-bold" style={{ color: 'var(--warning-text)' }}>{money(bal)}</span>
                            : bal < -0.004 ? <span className="font-semibold" style={{ color: 'var(--info-text)' }}>{money(-bal)} advance</span>
                            : <span className="inline-flex items-center gap-1 text-[12px] font-bold uppercase" style={{ color: 'var(--success-text)' }}><CheckCircle2 size={12} aria-hidden="true" />Paid up</span>}
                          {r.balance?.last_paid_on && <div className="text-[12px] font-normal" style={{ color: 'var(--text-muted)' }}>Last paid {fmtDate(r.balance.last_paid_on)}</div>}
                        </td>
                        <td className="pl-3 pr-5 py-2.5">
                          <div className="flex justify-end gap-1">
                            <button type="button" className="btn-outline" style={{ height: 32, padding: '0 10px', fontSize: 13 }} onClick={() => setPaying(r)} aria-label={`Pay ${r.staff.name}`}>
                              <HandCoins size={14} aria-hidden="true" />Pay
                            </button>
                            <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setSelected(on ? null : r.staff.id)}
                              aria-label={`Show collections and payments for ${r.staff.name}`} title="Collections and payments" aria-pressed={on}>
                              <ListChecks size={15} aria-hidden="true" />
                            </button>
                            <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setAssigning(r.staff)} aria-label={`Assign customers to ${r.staff.name}`} title="Assign customers">
                              <UserPlus size={15} aria-hidden="true" />
                            </button>
                            <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setEditing(r.staff)} aria-label={`Edit ${r.staff.name}`} title="Edit">
                              <Pencil size={15} aria-hidden="true" />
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

      {sel && (
        <div id="staff-detail" className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
          <ListCard icon={ListChecks} title={`Collections by ${sel.staff.name}`} count={monthLabel(month)}
            actions={<button type="button" className="product-link text-[13px] font-medium" onClick={() => setSelected(null)}>Close</button>}>
            {selLines.length === 0 ? <EmptyState icon={ListChecks} title="No collections this month" description="Receipts against this MR’s bills will show here." /> : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse" style={{ minWidth: 700 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                      <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Date</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-left">Bill</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-left">Customer</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-right">Collected</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-left">Based on</th>
                      <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right">Commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selLines.map(l => (
                      <tr key={l.payment_id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td className="pl-5 pr-3 py-2.5 text-[13px] whitespace-nowrap">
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
                        <td className="pl-3 pr-5 py-2.5 text-right text-[13.5px] font-bold tabular-nums">{money(l.commission)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: 'var(--bg-subtle)' }}>
                      <th scope="row" colSpan={3} className="pl-5 pr-3 py-2.5 text-left text-[13px] font-bold">Total</th>
                      <td className="px-3 py-2.5 text-right text-[13.5px] font-bold tabular-nums">{money(sel.collected)}</td>
                      <td />
                      <td className="pl-3 pr-5 py-2.5 text-right text-[14px] font-extrabold tabular-nums">{money(sel.commission)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </ListCard>

          <ListCard icon={Scale} title="Payments" count={sel.balance ? `Earned ${money(sel.balance.earned)}, paid ${money(sel.balance.paid)}` : undefined}
            actions={<button type="button" className="btn-primary" style={{ height: 32, padding: '0 12px', fontSize: 13 }} onClick={() => setPaying(sel)}><HandCoins size={14} aria-hidden="true" />Pay</button>}>
            {history.length === 0 ? <EmptyState icon={HandCoins} title="No payments yet" description={`Payments you make to ${sel.staff.name} will show here.`} /> : (
              <ul>
                {history.map(p => (
                  <li key={p.id} className="flex items-start gap-3 px-5 py-2.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <div className="flex-1 min-w-0">
                      <div className="text-[14px] font-bold tabular-nums">{money(p.amount)}</div>
                      <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {fmtDate(p.paid_on)}{p.mode ? `, ${p.mode}` : ''}{p.reference ? `, ref ${p.reference}` : ''}
                      </div>
                      {p.notes && <div className="text-[12.5px] truncate" style={{ color: 'var(--text-secondary)' }}>{p.notes}</div>}
                    </div>
                    <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setRemoving(p)} aria-label={`Remove payment of ${money(p.amount)} on ${fmtDate(p.paid_on)}`} title="Remove payment">
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </ListCard>
        </div>
      )}

      <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
        Commission is earned as money is collected. Each bill uses its own commission if you set one (a % or a fixed amount), otherwise the customer’s rate, otherwise the MR’s usual rate. A fixed amount is earned in step with collection: half the bill collected earns half the commission. Credit notes and advance adjustments don’t earn commission.
      </p>

      <StaffModal open={editing !== undefined} onClose={() => setEditing(undefined)} staff={editing ?? null} onSaved={load} />
      <AssignCustomersModal open={!!assigning} onClose={() => setAssigning(null)} staff={assigning} staffNames={Object.fromEntries(staff.map(s => [s.id, s.name]))} onSaved={load} />
      <StaffPaymentModal open={!!paying} onClose={() => setPaying(null)} staff={paying?.staff ?? null} balance={round2(paying?.balance?.balance ?? 0)} onSaved={refresh} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={removePayment} loading={busy} icon={<Trash2 size={20} />}
        title="Remove this payment?"
        description={removing ? <>The payment of {money(removing.amount)} on {fmtDate(removing.paid_on)} will be removed and the balance goes back up. This can’t be undone.</> : ''}
        confirmLabel="Remove Payment" busyLabel="Removing…" />
    </div>
  )
}

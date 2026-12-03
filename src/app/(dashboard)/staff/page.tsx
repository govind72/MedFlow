'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { BadgePercent, ChevronLeft, ChevronRight, FileSpreadsheet, HandCoins, IndianRupee, Pencil, Plus, UserRound, Users, Wallet, CheckCircle2, Undo2, ListChecks, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { ListCard } from '@/components/shared/ListCard'
import { EmptyState } from '@/components/shared/EmptyState'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { StaffModal } from '@/components/staff/StaffModal'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { fmtDate, money, toNumbers, todayIso, round2 } from '@/lib/accounts'
import { type CommissionLine, type CommissionPayout, type Staff, fetchStaff, monthLabel, monthStart, shiftMonth, staffError } from '@/lib/staff'
import { downloadCsv } from '@/lib/export/csv'

interface Row { staff: Staff; customers: number; collected: number; commission: number; bills: number; payout: CommissionPayout | null }

/** MRs, the customers they look after, and the commission they earned on collections each month. */
export default function StaffCommissionPage() {
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const [month, setMonth] = useState(monthStart())
  const [staff, setStaff] = useState<Staff[]>([])
  const [lines, setLines] = useState<CommissionLine[]>([])
  const [payouts, setPayouts] = useState<CommissionPayout[]>([])
  const [custCounts, setCustCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Staff | null | undefined>(undefined)
  const [paying, setPaying] = useState<Row | null>(null)
  const [undoing, setUndoing] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!isAdmin) { setLoading(false); return }
    setLoading(true)
    const sb = createClient()
    const [s, l, p, c] = await Promise.all([
      fetchStaff(businessId),
      sb.from('v_commission_lines').select('*').eq('business_id', businessId).eq('month', month).order('payment_date'),
      sb.from('commission_payouts').select('*').eq('business_id', businessId).eq('month', month),
      sb.from('customers').select('assigned_staff_id').eq('business_id', businessId).not('assigned_staff_id', 'is', null),
    ])
    const err = s.error ?? (l.error ? staffError(l.error.message) : null) ?? (p.error ? staffError(p.error.message) : null)
    setError(err)
    setStaff(s.data)
    setLines(((l.data ?? []) as CommissionLine[]).map(r => toNumbers(r, ['collected', 'rate', 'commission'])))
    setPayouts(((p.data ?? []) as CommissionPayout[]).map(r => toNumbers(r, ['amount'])))
    const counts: Record<string, number> = {}
    for (const r of (c.data ?? []) as { assigned_staff_id: string }[]) counts[r.assigned_staff_id] = (counts[r.assigned_staff_id] ?? 0) + 1
    setCustCounts(counts)
    setLoading(false)
  }, [businessId, month, isAdmin])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  const rows: Row[] = useMemo(() => staff
    .map(st => {
      const mine = lines.filter(l => l.staff_id === st.id)
      return {
        staff: st,
        customers: custCounts[st.id] ?? 0,
        collected: round2(mine.reduce((s, l) => s + l.collected, 0)),
        commission: round2(mine.reduce((s, l) => s + l.commission, 0)),
        bills: new Set(mine.map(l => l.order_id)).size,
        payout: payouts.find(p => p.staff_id === st.id) ?? null,
      }
    })
    // Inactive staff only show in a month where they earned something.
    .filter(r => r.staff.is_active || r.commission > 0 || r.payout)
    .sort((a, b) => b.commission - a.commission || a.staff.name.localeCompare(b.staff.name)), [staff, lines, payouts, custCounts])

  const totals = useMemo(() => {
    const collected = round2(rows.reduce((s, r) => s + r.collected, 0))
    const earned = round2(rows.reduce((s, r) => s + r.commission, 0))
    const paid = round2(payouts.reduce((s, p) => s + p.amount, 0))
    const toPay = round2(rows.reduce((s, r) => s + Math.max(0, r.commission - (r.payout?.amount ?? 0)), 0))
    return { collected, earned, paid, toPay, active: staff.filter(s => s.is_active).length }
  }, [rows, payouts, staff])

  const sel = rows.find(r => r.staff.id === selected) ?? null
  const selLines = sel ? lines.filter(l => l.staff_id === sel.staff.id) : []
  const isCurrentMonth = month === monthStart()

  async function markPaid() {
    if (!paying) return
    setBusy(true)
    const sb = createClient()
    const row = { business_id: businessId, staff_id: paying.staff.id, month, amount: paying.commission, paid_on: todayIso() }
    const { error: err } = paying.payout
      ? await sb.from('commission_payouts').update({ amount: paying.commission, paid_on: todayIso() }).eq('id', paying.payout.id)
      : await sb.from('commission_payouts').insert(row)
    setBusy(false)
    if (err) { toast.error(staffError(err.message)); return }
    toast.success(`${money(paying.commission)} marked paid to ${paying.staff.name}.`)
    setPaying(null)
    load()
  }

  async function undoPaid() {
    if (!undoing?.payout) return
    setBusy(true)
    const { error: err } = await createClient().from('commission_payouts').delete().eq('id', undoing.payout.id)
    setBusy(false)
    if (err) { toast.error(staffError(err.message)); return }
    toast.success(`Payment to ${undoing.staff.name} undone.`)
    setUndoing(null)
    load()
  }

  function exportCsv() {
    const label = monthLabel(month)
    if (sel) {
      downloadCsv(`Commission ${sel.staff.name} ${label}.csv`, ['Date', 'Receipt', 'Bill', 'Customer', 'Collected', 'Rate %', 'Commission'],
        selLines.map(l => [l.payment_date, l.receipt_no, l.bill_number ?? '', l.customer_name, l.collected.toFixed(2), l.rate, l.commission.toFixed(2)]))
      return
    }
    downloadCsv(`Commission ${label}.csv`, ['Staff', 'Role', 'Mobile', 'Customers', 'Default rate %', 'Bills collected', 'Collected', 'Commission', 'Paid', 'Paid on'],
      rows.map(r => [r.staff.name, r.staff.role, r.staff.phone ?? '', r.customers, r.staff.commission_pct, r.bills, r.collected.toFixed(2), r.commission.toFixed(2), (r.payout?.amount ?? 0).toFixed(2), r.payout?.paid_on ?? '']))
  }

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
      <PageHeader icon={BadgePercent} title="Staff & Commission" subtitle="MRs, their customers and the commission they earn on collections"
        actions={<>
          <button type="button" className="btn-outline" onClick={exportCsv} disabled={loading || !rows.length}><FileSpreadsheet size={16} aria-hidden="true" />Excel</button>
          <button type="button" className="btn-primary shadow-md" onClick={() => setEditing(null)}><Plus size={16} aria-hidden="true" />Add Staff</button>
        </>} />

      {/* Month */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Month">
        <button type="button" className="row-icon-btn" style={{ width: 40, height: 40 }} onClick={() => { setMonth(m => shiftMonth(m, -1)); setSelected(null) }} aria-label="Previous month" title="Previous month">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <label className="sr-only" htmlFor="commission-month">Month</label>
        <input id="commission-month" type="month" className="form-input" style={{ width: 'auto', height: 40 }} value={month.slice(0, 7)} max={todayIso().slice(0, 7)}
          onChange={e => { if (e.target.value) { setMonth(`${e.target.value}-01`); setSelected(null) } }} />
        <button type="button" className="row-icon-btn" style={{ width: 40, height: 40 }} disabled={isCurrentMonth} onClick={() => { setMonth(m => shiftMonth(m, 1)); setSelected(null) }} aria-label="Next month" title="Next month">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <span className="ml-1 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{monthLabel(month)}</span>
        {isCurrentMonth && <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>(month so far)</span>}
      </div>

      <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Collected by staff" value={money(totals.collected)} subtitle="Receipts cleared against their bills" icon={<IndianRupee size={18} />} loading={loading} />
        <KpiCard title="Commission earned" value={money(totals.earned)} subtitle={totals.collected ? `${round2((totals.earned / totals.collected) * 100)}% of collections` : 'No collections yet'} icon={<BadgePercent size={18} />} accent="var(--info)" accentBg="var(--info-bg)" loading={loading} />
        <KpiCard title="Paid out" value={money(totals.paid)} subtitle="Marked paid for this month" icon={<CheckCircle2 size={18} />} accent="var(--success)" accentBg="var(--success-bg)" loading={loading} />
        <KpiCard title="Still to pay" value={money(totals.toPay)} subtitle={`${totals.active} active ${totals.active === 1 ? 'staff member' : 'staff members'}`} icon={<HandCoins size={18} />} accent="var(--warning)" accentBg="var(--warning-bg)" loading={loading} />
      </div>

      {error && <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{error}</p>}

      <ListCard icon={Users} title={`Commission for ${monthLabel(month)}`} count={`${rows.length} ${rows.length === 1 ? 'staff member' : 'staff members'}`}>
        {loading ? <div className="grid gap-2 p-5">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 52 }} />)}</div>
          : rows.length === 0 ? (
            <EmptyState icon={UserRound} title="No staff yet" description="Add your MRs, then give each customer an MR from the customer’s Credit Terms."
              action={<button type="button" className="btn-primary" onClick={() => setEditing(null)}><Plus size={16} aria-hidden="true" />Add Staff</button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" style={{ minWidth: 900 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                    <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Staff</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Customers</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Rate</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Collected</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Commission</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-left">Status</th>
                    <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => {
                    const due = round2(r.commission - (r.payout?.amount ?? 0))
                    const on = selected === r.staff.id
                    return (
                      <tr key={r.staff.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)', background: on ? 'var(--teal-50)' : undefined }}>
                        <td className="pl-5 pr-3 py-2.5">
                          <button type="button" className="product-link font-semibold text-[14px] text-left" onClick={() => setSelected(on ? null : r.staff.id)} aria-expanded={on} aria-controls="commission-lines">
                            {r.staff.name}
                          </button>
                          <div className="text-[12px] flex flex-wrap gap-x-2" style={{ color: 'var(--text-muted)' }}>
                            <span>{r.staff.role}</span>{r.staff.phone && <span>· {r.staff.phone}</span>}
                            {!r.staff.is_active && <span className="font-bold" style={{ color: 'var(--danger-text)' }}>· Inactive</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">{r.customers || <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">{r.staff.commission_pct}%</td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap">
                          {r.collected ? money(r.collected) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                          {r.bills > 0 && <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{r.bills} {r.bills === 1 ? 'bill' : 'bills'}</div>}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[14px] font-bold tabular-nums whitespace-nowrap">{r.commission ? money(r.commission) : <span className="font-normal" style={{ color: 'var(--text-muted)' }}>—</span>}</td>
                        <td className="px-3 py-2.5 text-[12.5px] whitespace-nowrap">
                          {r.payout ? (
                            <>
                              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>
                                <CheckCircle2 size={12} aria-hidden="true" />Paid
                              </span>
                              <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>{money(r.payout.amount)} on {fmtDate(r.payout.paid_on)}</div>
                              {due > 0.004 && <div className="font-semibold" style={{ color: 'var(--warning-text)' }}>{money(due)} more since</div>}
                            </>
                          ) : r.commission > 0 ? (
                            <span className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>To pay</span>
                          ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                        </td>
                        <td className="pl-3 pr-5 py-2.5">
                          <div className="flex justify-end gap-1">
                            <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setSelected(on ? null : r.staff.id)} disabled={!r.bills}
                              aria-label={`Show collections by ${r.staff.name}`} title="Show collections" aria-pressed={on}>
                              <ListChecks size={15} aria-hidden="true" />
                            </button>
                            {(due > 0.004 || (!r.payout && r.commission > 0)) && (
                              <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setPaying(r)} aria-label={`Mark commission paid to ${r.staff.name}`} title="Mark paid">
                                <Wallet size={15} aria-hidden="true" />
                              </button>
                            )}
                            {r.payout && (
                              <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setUndoing(r)} aria-label={`Undo payment to ${r.staff.name}`} title="Undo paid">
                                <Undo2 size={15} aria-hidden="true" />
                              </button>
                            )}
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
        <div id="commission-lines">
          <ListCard icon={ListChecks} title={`Collections by ${sel.staff.name}`} count={`${selLines.length} ${selLines.length === 1 ? 'receipt line' : 'receipt lines'}`}
            actions={<button type="button" className="product-link text-[13px] font-medium" onClick={() => setSelected(null)}>Close</button>}>
            {selLines.length === 0 ? <EmptyState icon={ListChecks} title="No collections this month" description="Receipts against this MR’s bills will show here." /> : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse" style={{ minWidth: 760 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                      <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Date</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-left">Receipt</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-left">Bill</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-left">Customer</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-right">Collected</th>
                      <th scope="col" className="micro-label px-3 py-2.5 text-right">Rate</th>
                      <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right">Commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selLines.map(l => (
                      <tr key={l.payment_id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td className="pl-5 pr-3 py-2.5 text-[13px] whitespace-nowrap">{fmtDate(l.payment_date)}</td>
                        <td className="px-3 py-2.5 text-[13px]"><Link href={`/print/receipt/${l.receipt_id}`} target="_blank" className="product-link font-mono">{l.receipt_no}</Link></td>
                        <td className="px-3 py-2.5 text-[13px] font-mono">{l.bill_number ?? '—'}</td>
                        <td className="px-3 py-2.5 text-[13px]"><Link href={`/customers/${l.customer_id}`} className="product-link">{l.customer_name}</Link></td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">{money(l.collected)}</td>
                        <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums">{l.rate}%</td>
                        <td className="pl-3 pr-5 py-2.5 text-right text-[13.5px] font-bold tabular-nums">{money(l.commission)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: 'var(--bg-subtle)' }}>
                      <th scope="row" colSpan={4} className="pl-5 pr-3 py-2.5 text-left text-[13px] font-bold">Total</th>
                      <td className="px-3 py-2.5 text-right text-[13.5px] font-bold tabular-nums">{money(sel.collected)}</td>
                      <td />
                      <td className="pl-3 pr-5 py-2.5 text-right text-[14px] font-extrabold tabular-nums">{money(sel.commission)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </ListCard>
        </div>
      )}

      <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
        Commission is earned when money is collected, not when a bill is made. Credit notes and advance adjustments don’t earn commission. The rate is the customer’s own rate if set, otherwise the staff member’s rate.
      </p>

      <StaffModal open={editing !== undefined} onClose={() => setEditing(undefined)} staff={editing ?? null} onSaved={load} />
      <ConfirmDialog open={!!paying} onClose={() => setPaying(null)} onConfirm={markPaid} loading={busy} tone="primary" icon={<Wallet size={20} />}
        title={`Mark ${paying ? money(paying.commission) : ''} paid?`}
        description={paying ? <>This records that you paid {paying.staff.name} their commission for {monthLabel(month)} today. It doesn’t move any money.</> : ''}
        confirmLabel="Mark Paid" busyLabel="Saving…" />
      <ConfirmDialog open={!!undoing} onClose={() => setUndoing(null)} onConfirm={undoPaid} loading={busy} icon={<Undo2 size={20} />}
        title="Undo this payment?"
        description={undoing ? <>{undoing.staff.name}’s commission for {monthLabel(month)} will show as to pay again.</> : ''}
        confirmLabel="Undo Payment" busyLabel="Undoing…" />
    </div>
  )
}

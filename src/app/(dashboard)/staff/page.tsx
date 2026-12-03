'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { BadgePercent, FileSpreadsheet, HandCoins, Pencil, Plus, UserRound, Users, CheckCircle2, Lock, UserPlus, History } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { ListCard } from '@/components/shared/ListCard'
import { EmptyState } from '@/components/shared/EmptyState'
import { StaffModal } from '@/components/staff/StaffModal'
import { StaffPaymentModal } from '@/components/staff/StaffPaymentModal'
import { AssignCustomersModal } from '@/components/staff/AssignCustomersModal'
import { BalanceText, StaffAvatar } from '@/components/staff/StaffBits'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { fmtDate, money, toNumbers, round2 } from '@/lib/accounts'
import { type Staff, type StaffBalance, fetchStaff, staffError } from '@/lib/staff'
import { downloadCsv } from '@/lib/export/csv'

interface Row { staff: Staff; customers: number; bills: number; collected: number; earned: number; paid: number; balance: number; lastPaid: string | null }
type Collected = Record<string, { collected: number; bills: Set<string> }>

/** Every MR with their all-time commission, payments and balance. Month detail lives in each profile. */
export default function StaffCommissionPage() {
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const [staff, setStaff] = useState<Staff[]>([])
  const [balances, setBalances] = useState<StaffBalance[]>([])
  const [collections, setCollections] = useState<Collected>({})
  const [custCounts, setCustCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Staff | null | undefined>(undefined)
  const [paying, setPaying] = useState<Row | null>(null)
  const [assigning, setAssigning] = useState<Staff | null>(null)

  const load = useCallback(async () => {
    if (!isAdmin) { setLoading(false); return }
    setLoading(true)
    const sb = createClient()
    const [s, l, b, c] = await Promise.all([
      fetchStaff(businessId),
      sb.from('v_commission_lines').select('staff_id, order_id, collected').eq('business_id', businessId),
      sb.from('v_staff_balances').select('*').eq('business_id', businessId),
      sb.from('customers').select('assigned_staff_id').eq('business_id', businessId).not('assigned_staff_id', 'is', null),
    ])
    const firstErr = [l.error, b.error].find(Boolean)
    setError(s.error ?? (firstErr ? staffError(firstErr.message) : null))
    setStaff(s.data)
    setBalances(((b.data ?? []) as StaffBalance[]).map(r => toNumbers(r, ['earned', 'paid', 'balance'])))
    const col: Collected = {}
    for (const r of (l.data ?? []) as { staff_id: string; order_id: string; collected: number | string }[]) {
      const e = col[r.staff_id] ?? (col[r.staff_id] = { collected: 0, bills: new Set() })
      e.collected += Number(r.collected)
      e.bills.add(r.order_id)
    }
    setCollections(col)
    const counts: Record<string, number> = {}
    for (const r of (c.data ?? []) as { assigned_staff_id: string }[]) counts[r.assigned_staff_id] = (counts[r.assigned_staff_id] ?? 0) + 1
    setCustCounts(counts)
    setLoading(false)
  }, [businessId, isAdmin])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  const rows: Row[] = useMemo(() => staff
    .map(st => {
      const bal = balances.find(b => b.staff_id === st.id)
      const col = collections[st.id]
      return {
        staff: st,
        customers: custCounts[st.id] ?? 0,
        bills: col?.bills.size ?? 0,
        collected: round2(col?.collected ?? 0),
        earned: bal?.earned ?? 0,
        paid: bal?.paid ?? 0,
        balance: round2(bal?.balance ?? 0),
        lastPaid: bal?.last_paid_on ?? null,
      }
    })
    // Inactive staff stay listed only while money is still owed either way.
    .filter(r => r.staff.is_active || Math.abs(r.balance) > 0.004)
    .sort((a, b) => Number(b.staff.is_active) - Number(a.staff.is_active) || b.balance - a.balance || a.staff.name.localeCompare(b.staff.name)), [staff, balances, collections, custCounts])

  const totals = useMemo(() => ({
    earned: round2(rows.reduce((s, r) => s + r.earned, 0)),
    paid: round2(rows.reduce((s, r) => s + r.paid, 0)),
    owed: round2(rows.reduce((s, r) => s + Math.max(0, r.balance), 0)),
    owedTo: rows.filter(r => r.balance > 0.004).length,
    collected: round2(rows.reduce((s, r) => s + r.collected, 0)),
    customers: rows.reduce((s, r) => s + r.customers, 0),
    active: rows.filter(r => r.staff.is_active).length,
  }), [rows])

  function exportCsv() {
    downloadCsv('Staff commission.csv', ['Staff', 'Role', 'Mobile', 'Active', 'Usual rate %', 'Customers', 'Bills collected', 'Collected', 'Commission earned', 'Paid', 'Balance', 'Last paid'],
      rows.map(r => [r.staff.name, r.staff.role, r.staff.phone ?? '', r.staff.is_active ? 'Yes' : 'No', r.staff.commission_pct, r.customers, r.bills,
        r.collected.toFixed(2), r.earned.toFixed(2), r.paid.toFixed(2), r.balance.toFixed(2), r.lastPaid ?? '']))
  }

  const muted = <span style={{ color: 'var(--text-muted)' }}>—</span>

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader icon={BadgePercent} title="Staff & Commission" subtitle="MRs, their customers and the commission they earn" />
        <ListCard icon={Lock} title="Owners and admins only">
          <EmptyState icon={Lock} title="You don’t have access to commission" description="Ask the owner of your business to show you this page." />
        </ListCard>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader icon={BadgePercent} title="Staff & Commission" subtitle="What each MR has earned, been paid and is still owed. Open a name for their full history."
        actions={<>
          <button type="button" className="btn-outline" onClick={exportCsv} disabled={loading || !rows.length}><FileSpreadsheet size={16} aria-hidden="true" />Excel</button>
          <button type="button" className="btn-primary shadow-md" onClick={() => setEditing(null)}><Plus size={16} aria-hidden="true" />Add Staff</button>
        </>} />

      <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Balance to pay" value={money(totals.owed)} subtitle={totals.owedTo ? `Owed to ${totals.owedTo} ${totals.owedTo === 1 ? 'staff member' : 'staff members'}` : 'Everyone is paid up'} icon={<HandCoins size={18} />} accent="var(--warning)" accentBg="var(--warning-bg)" loading={loading} />
        <KpiCard title="Commission earned" value={money(totals.earned)} subtitle={totals.collected ? `On ${money(totals.collected)} collected` : 'No collections yet'} icon={<BadgePercent size={18} />} accent="var(--info)" accentBg="var(--info-bg)" loading={loading} />
        <KpiCard title="Paid to staff" value={money(totals.paid)} subtitle="All payments so far" icon={<CheckCircle2 size={18} />} accent="var(--success)" accentBg="var(--success-bg)" loading={loading} />
        <KpiCard title="Customers with an MR" value={totals.customers} subtitle={`${totals.active} active ${totals.active === 1 ? 'staff member' : 'staff members'}`} icon={<Users size={18} />} loading={loading} />
      </div>

      {error && <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{error}</p>}

      <ListCard icon={Users} title="Staff" count={`${rows.length} ${rows.length === 1 ? 'staff member' : 'staff members'}, totals to date`}>
        {loading ? <div className="grid gap-2 p-5">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 56 }} />)}</div>
          : rows.length === 0 ? (
            <EmptyState icon={UserRound} title="No staff yet" description="Add your MRs, then give each customer an MR from the customer’s profile."
              action={<button type="button" className="btn-primary" onClick={() => setEditing(null)}><Plus size={16} aria-hidden="true" />Add Staff</button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" style={{ minWidth: 920 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                    <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Staff</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Customers</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Collected</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Earned</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Paid</th>
                    <th scope="col" className="micro-label px-3 py-2.5 text-right">Balance</th>
                    <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.staff.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td className="pl-5 pr-3 py-2.5">
                        <div className="flex items-center gap-3">
                          <StaffAvatar name={r.staff.name} size={36} inactive={!r.staff.is_active} />
                          <div className="min-w-0">
                            <Link href={`/staff/${r.staff.id}`} className="product-link font-semibold text-[14px]">{r.staff.name}</Link>
                            <div className="text-[12px] flex flex-wrap gap-x-2" style={{ color: 'var(--text-muted)' }}>
                              <span>{r.staff.role}</span><span>usual {r.staff.commission_pct}%</span>{r.staff.phone && <span>{r.staff.phone}</span>}
                              {!r.staff.is_active && <span className="font-bold" style={{ color: 'var(--danger-text)' }}>Inactive</span>}
                            </div>
                          </div>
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
                      <td className="px-3 py-2.5 text-right text-[14px] font-bold tabular-nums whitespace-nowrap">{r.earned ? money(r.earned) : muted}</td>
                      <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap">
                        {r.paid ? money(r.paid) : muted}
                        {r.lastPaid && <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Last {fmtDate(r.lastPaid)}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap"><BalanceText balance={r.balance} /></td>
                      <td className="pl-3 pr-5 py-2.5">
                        <div className="flex justify-end gap-1">
                          <button type="button" className="btn-outline" style={{ height: 32, padding: '0 10px', fontSize: 13 }} onClick={() => setPaying(r)} aria-label={`Pay ${r.staff.name}`}>
                            <HandCoins size={14} aria-hidden="true" />Pay
                          </button>
                          <Link href={`/staff/${r.staff.id}`} className="row-icon-btn" style={{ width: 32, height: 32 }} aria-label={`Open ${r.staff.name}’s profile and history`} title="Profile and history">
                            <History size={15} aria-hidden="true" />
                          </Link>
                          <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setAssigning(r.staff)} aria-label={`Assign customers to ${r.staff.name}`} title="Assign customers">
                            <UserPlus size={15} aria-hidden="true" />
                          </button>
                          <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => setEditing(r.staff)} aria-label={`Edit ${r.staff.name}`} title="Edit">
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </ListCard>

      <p className="text-[13px] max-w-3xl" style={{ color: 'var(--text-muted)' }}>
        Commission is earned as money is collected. Each bill uses its own commission if you set one (a % or a fixed amount), otherwise the customer’s rate, otherwise the MR’s usual rate. A fixed amount is earned in step with collection: half the bill collected earns half the commission. Credit notes and advance adjustments don’t earn commission.
      </p>

      <StaffModal open={editing !== undefined} onClose={() => setEditing(undefined)} staff={editing ?? null} onSaved={load} />
      <AssignCustomersModal open={!!assigning} onClose={() => setAssigning(null)} staff={assigning} staffNames={Object.fromEntries(staff.map(s => [s.id, s.name]))} onSaved={load} />
      <StaffPaymentModal open={!!paying} onClose={() => setPaying(null)} staff={paying?.staff ?? null} balance={paying?.balance ?? 0} onSaved={load} />
    </div>
  )
}

import { IndianRupee, AlarmClock, PiggyBank, Gauge } from 'lucide-react'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { type CustomerBalance, drCr, fmtDate, money } from '@/lib/accounts'

/** A customer's account at a glance: balance, overdue, advance, credit limit. */
export function AccountsMoneyRow({ b, loading }: { b: CustomerBalance | null; loading: boolean }) {
  const bal = b?.balance ?? 0
  const limit = b?.credit_limit ?? null
  const used = limit && limit > 0 ? Math.round((Math.max(bal, 0) / limit) * 100) : null
  return (
    <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
      <KpiCard title="Balance" value={drCr(bal)}
        subtitle={bal > 0 ? 'Customer owes you' : bal < 0 ? 'You hold their advance' : 'Account is settled'}
        icon={<IndianRupee size={18} />} accent={bal > 0 ? 'var(--danger)' : 'var(--success)'} accentBg={bal > 0 ? 'var(--danger-bg)' : 'var(--success-bg)'} loading={loading} />
      <KpiCard title="Overdue" value={money(b?.overdue ?? 0)}
        subtitle={b?.overdue ? `Past ${b.credit_days} credit days` : `Credit days: ${b?.credit_days ?? 30}`}
        icon={<AlarmClock size={18} />} accent={b?.overdue ? 'var(--warning)' : 'var(--success)'} accentBg={b?.overdue ? 'var(--warning-bg)' : 'var(--success-bg)'} loading={loading} />
      <KpiCard title="Advance & credit" value={money(b?.unused_credit ?? 0)}
        subtitle={b?.unused_credit ? 'Not yet adjusted against bills' : 'Nothing unadjusted'}
        icon={<PiggyBank size={18} />} accent="var(--info)" accentBg="var(--info-bg)" loading={loading} />
      <KpiCard title="Credit limit" value={limit ? money(limit) : 'No limit'}
        subtitle={used != null ? `${used}% used${used > 100 ? ' (over limit)' : ''}` : b?.last_receipt_date ? `Last paid ${fmtDate(b.last_receipt_date)}` : 'No receipts yet'}
        icon={<Gauge size={18} />} accent={used != null && used > 100 ? 'var(--danger)' : 'var(--teal-500)'} accentBg={used != null && used > 100 ? 'var(--danger-bg)' : 'var(--teal-50)'} loading={loading} />
    </div>
  )
}

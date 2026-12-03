import { IndianRupee, Receipt, Wallet, ShoppingBag } from 'lucide-react'
import type { CustomerFinancialSummary } from '@/lib/types/database'
import { formatCurrency } from '@/lib/utils/format'
import { KpiCard } from '@/components/dashboard/KpiCard'

/** The customer's money at a glance: what they owe, what they were billed and paid, and their orders. */
export function CustomerMoneyRow({ summary, loading }: { summary: CustomerFinancialSummary | null; loading: boolean }) {
  const pending = Number(summary?.pending_amount ?? 0)
  const billed = Number(summary?.total_ordered ?? 0)
  const received = Number(summary?.total_received ?? 0)
  const open = summary?.pending_orders ?? 0
  const done = summary?.completed_orders ?? 0
  const paidPct = billed > 0 ? Math.round((received / billed) * 100) : null
  return (
    <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
      <KpiCard
        title="Outstanding"
        value={formatCurrency(pending)}
        subtitle={pending > 0 ? 'Still to be collected' : 'Nothing due right now'}
        icon={<IndianRupee size={18} />}
        accent={pending > 0 ? 'var(--danger)' : 'var(--success)'}
        accentBg={pending > 0 ? 'var(--danger-bg)' : 'var(--success-bg)'}
        loading={loading}
      />
      <KpiCard title="Total billed" value={formatCurrency(billed)} subtitle="All orders so far" icon={<Receipt size={18} />} loading={loading} />
      <KpiCard
        title="Received"
        value={formatCurrency(received)}
        subtitle={paidPct != null ? `${paidPct}% of billed amount` : 'No bills yet'}
        icon={<Wallet size={18} />}
        accent="var(--success)"
        accentBg="var(--success-bg)"
        loading={loading}
      />
      <KpiCard
        title="Orders"
        value={(open + done).toLocaleString('en-IN')}
        subtitle={`${open} pending, ${done} completed`}
        icon={<ShoppingBag size={18} />}
        accent="var(--info)"
        accentBg="var(--info-bg)"
        loading={loading}
      />
    </div>
  )
}

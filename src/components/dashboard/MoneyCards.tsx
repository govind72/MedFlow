'use client'

import Link from 'next/link'
import type { OrderManagement } from '@/lib/types/database'
import { formatCurrency } from '@/lib/utils/format'
import { DashCard, SampleBadge, daysSince } from './DashCard'

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0
  return (
    <span className="block h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
      <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </span>
  )
}

// ── Outstanding by age ───────────────────────────────────────────────────────

const BUCKETS = [
  { label: '0–15 days', min: 0, max: 15, color: '#10B981' },
  { label: '16–30 days', min: 16, max: 30, color: '#F59E0B' },
  { label: '31–60 days', min: 31, max: 60, color: '#F97316' },
  { label: 'Over 60 days', min: 61, max: Infinity, color: '#EF4444' },
]

export function AgeingCard({ orders, loading }: { orders: OrderManagement[]; loading: boolean }) {
  const now = new Date()
  const withDue = orders.filter(o => (o.balance_due ?? 0) > 0)
  const rows = BUCKETS.map(b => {
    const inBucket = withDue.filter(o => { const d = daysSince(o.order_date, now); return d >= b.min && d <= b.max })
    return { ...b, count: inBucket.length, amount: inBucket.reduce((s, o) => s + o.balance_due, 0) }
  })
  const total = rows.reduce((s, r) => s + r.amount, 0)

  return (
    <DashCard title="Outstanding by age" description="Unpaid amounts on pending bills, by how long ago they were billed.">
      {loading ? (
        <span className="block h-24 rounded-lg" style={{ background: 'var(--bg-subtle)' }} />
      ) : total === 0 ? (
        <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>Nothing outstanding on pending bills.</p>
      ) : (
        <>
          <div className="flex h-3 rounded-full overflow-hidden" role="img" aria-label="Share of outstanding amount by age">
            {rows.filter(r => r.amount > 0).map(r => (
              <span key={r.label} style={{ width: `${(r.amount / total) * 100}%`, background: r.color }} title={`${r.label}: ${formatCurrency(r.amount)}`} />
            ))}
          </div>
          <ul className="mt-4 space-y-2.5">
            {rows.map(r => (
              <li key={r.label} className="flex items-center gap-3 text-sm">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: r.color }} />
                <span className="flex-1" style={{ color: 'var(--text-secondary)' }}>{r.label}</span>
                <span className="tabular text-[12px]" style={{ color: 'var(--text-muted)' }}>{r.count} {r.count === 1 ? 'bill' : 'bills'}</span>
                <span className="tabular w-24 text-right font-semibold" style={{ color: 'var(--text-primary)' }}>{formatCurrency(r.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </DashCard>
  )
}

// ── Top customers to collect from ────────────────────────────────────────────

export function TopDuesCard({ orders, loading }: { orders: OrderManagement[]; loading: boolean }) {
  const byCustomer = new Map<string, { id: string; name: string; city: string | null; amount: number; bills: number }>()
  for (const o of orders) {
    if ((o.balance_due ?? 0) <= 0) continue
    const row = byCustomer.get(o.customer_id) ?? { id: o.customer_id, name: o.customer_name, city: o.customer_city, amount: 0, bills: 0 }
    row.amount += o.balance_due
    row.bills += 1
    byCustomer.set(o.customer_id, row)
  }
  const top = [...byCustomer.values()].sort((a, b) => b.amount - a.amount).slice(0, 5)
  const max = top[0]?.amount ?? 0

  return (
    <DashCard
      title="Collect from"
      description="Customers with the most unpaid on pending bills."
      action={<Link href="/customers" className="shrink-0 text-[13px] font-medium" style={{ color: 'var(--teal-500)' }}>Customers</Link>}
    >
      {loading ? (
        <span className="block h-32 rounded-lg" style={{ background: 'var(--bg-subtle)' }} />
      ) : top.length === 0 ? (
        <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>No customer owes anything right now.</p>
      ) : (
        <ul className="-mx-2">
          {top.map(c => (
            <li key={c.id}>
              <Link href={`/customers/${c.id}`} className="waiting-row block rounded-lg px-2 py-2">
                <span className="flex items-baseline gap-2">
                  <span className="flex-1 min-w-0 truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{c.name}</span>
                  <span className="tabular text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{formatCurrency(c.amount)}</span>
                </span>
                <span className="flex items-center gap-2 mt-1">
                  <span className="flex-1"><Bar value={c.amount} max={max} color="var(--danger)" /></span>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{c.bills} {c.bills === 1 ? 'bill' : 'bills'}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  )
}

// ── Monthly collection target ────────────────────────────────────────────────

/** Example target until a real one can be set in Settings (needs a backend field). */
export const SAMPLE_MONTHLY_TARGET = 1_000_000

export function CollectionTargetCard({ collected, loading, target = SAMPLE_MONTHLY_TARGET }: { collected: number; loading: boolean; target?: number }) {
  const now = new Date()
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const daysLeft = daysInMonth - now.getDate() + 1
  const pct = target > 0 ? Math.min(100, Math.round((collected / target) * 100)) : 0
  const remaining = Math.max(0, target - collected)
  const r = 44
  const circ = 2 * Math.PI * r
  const month = new Intl.DateTimeFormat('en-IN', { month: 'long' }).format(now)

  return (
    <DashCard
      title={`${month} collections`}
      description="Money received this month against your target."
      action={<SampleBadge note="The target is an example. Collected amount is real. A target you set will come with the Settings backend." />}
    >
      <div className="flex items-center gap-5">
        <svg width="108" height="108" viewBox="0 0 108 108" role="img" aria-label={`${pct}% of target collected`} className="shrink-0">
          <circle cx="54" cy="54" r={r} fill="none" stroke="var(--bg-subtle)" strokeWidth="10" />
          <circle
            cx="54" cy="54" r={r} fill="none" stroke="var(--teal-500)" strokeWidth="10" strokeLinecap="round"
            strokeDasharray={circ} strokeDashoffset={loading ? circ : circ * (1 - pct / 100)}
            transform="rotate(-90 54 54)" style={{ transition: 'stroke-dashoffset 600ms ease-out' }}
          />
          <text x="54" y="59" textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--text-primary)">{loading ? '…' : `${pct}%`}</text>
        </svg>
        <dl className="flex-1 space-y-2 text-sm">
          <div className="flex justify-between gap-2"><dt style={{ color: 'var(--text-muted)' }}>Collected</dt><dd className="tabular font-semibold" style={{ color: 'var(--success)' }}>{loading ? '…' : formatCurrency(collected)}</dd></div>
          <div className="flex justify-between gap-2"><dt style={{ color: 'var(--text-muted)' }}>Target</dt><dd className="tabular font-medium" style={{ color: 'var(--text-primary)' }}>{formatCurrency(target)}</dd></div>
          <div className="flex justify-between gap-2"><dt style={{ color: 'var(--text-muted)' }}>Still to collect</dt><dd className="tabular font-medium" style={{ color: 'var(--text-primary)' }}>{loading ? '…' : formatCurrency(remaining)}</dd></div>
          <div className="flex justify-between gap-2"><dt style={{ color: 'var(--text-muted)' }}>Per day, {daysLeft} days left</dt><dd className="tabular font-medium" style={{ color: 'var(--text-primary)' }}>{loading ? '…' : formatCurrency(Math.ceil(remaining / daysLeft))}</dd></div>
        </dl>
      </div>
    </DashCard>
  )
}

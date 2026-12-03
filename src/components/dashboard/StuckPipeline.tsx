'use client'

import Link from 'next/link'
import { Check, FileText, Truck, FileCheck, CreditCard, ChevronRight, ListChecks } from 'lucide-react'
import type { OrderManagement } from '@/lib/types/database'
import { formatCurrency } from '@/lib/utils/format'
import type { BuiltinStep } from '@/lib/types/database'
import { useLookups } from '@/contexts/LookupsContext'
import { isStepDone, stepKey } from '@/lib/orderSteps'
import { DashCard, daysSince } from './DashCard'

const STEP_ICONS: Record<BuiltinStep, typeof FileText> = {
  order_form: FileText,
  delivery: Truck,
  signed_bill: FileCheck,
  payment: CreditCard,
}

function Skeleton({ h = 16, w = '100%' }: { h?: number; w?: number | string }) {
  return <span className="block rounded-md" style={{ height: h, width: w, background: 'var(--bg-subtle)', animation: 'ord-shimmer 1.5s ease-in-out infinite' }} />
}

export function StuckPipeline({ orders, loading }: { orders: OrderManagement[]; loading: boolean }) {
  const now = new Date()
  const { activeOrderSteps } = useLookups()
  const steps = activeOrderSteps.map(st => {
    const stuck = orders.filter(o => !isStepDone(o, st))
    return {
      step: st, key: stepKey(st), label: st.name, color: st.color,
      icon: st.builtin ? STEP_ICONS[st.builtin] : ListChecks,
      count: stuck.length, amount: stuck.reduce((sum, o) => sum + (o.balance_due ?? 0), 0),
    }
  })
  const n = Math.max(steps.length, 1)
  const waiting = [...orders]
    .sort((a, b) => a.order_date.localeCompare(b.order_date))
    .slice(0, 5)

  return (
    <DashCard
      title="Where pending orders are stuck"
      description={loading ? 'Loading…' : `${orders.length} pending ${orders.length === 1 ? 'order' : 'orders'}. Click a step to see them.`}
      action={<Link href="/orders" className="shrink-0 text-[13px] font-medium" style={{ color: 'var(--teal-500)' }}>All orders</Link>}
    >
      <style>{`@keyframes ord-shimmer { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.9; } }`}</style>

      {/* The steps every order goes through, in the business's order */}
      <ol className="pipeline-steps relative grid grid-cols-2 gap-2" style={{ ['--steps' as string]: n }}>
        <span aria-hidden="true" className="hidden md:block absolute top-[27px] h-[2px]" style={{ left: `${50 / n}%`, right: `${50 / n}%`, background: 'var(--border-color)' }} />
        {steps.map(s => {
          const clear = !loading && s.count === 0
          const Icon = clear ? Check : s.icon
          return (
            <li key={s.key} className="relative">
              <Link
                href={`/orders?pending=${s.key}`}
                className="pipeline-step flex flex-col items-center text-center rounded-xl px-2 py-1.5 h-full"
                aria-label={`${s.label}: ${s.count} orders waiting`}
              >
                <span
                  className="relative z-10 flex items-center justify-center rounded-full"
                  style={{
                    width: 40, height: 40, marginTop: 6,
                    background: clear ? 'var(--success-bg)' : `color-mix(in srgb, ${s.color} 14%, white)`,
                    color: clear ? 'var(--success)' : s.color,
                    boxShadow: '0 0 0 4px var(--bg-card)',
                  }}
                >
                  <Icon size={18} />
                </span>
                <span className="mt-2 text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>{s.label}</span>
                {loading ? (
                  <span className="mt-1 w-10"><Skeleton h={26} /></span>
                ) : (
                  <span className="tabular mt-0.5 text-[26px] font-bold leading-tight" style={{ color: clear ? 'var(--success)' : 'var(--text-primary)' }}>
                    {s.count}
                  </span>
                )}
                <span className="tabular text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  {loading ? ' ' : clear ? 'All clear' : `${formatCurrency(s.amount)} due`}
                </span>
              </Link>
            </li>
          )
        })}
      </ol>

      {/* Oldest pending orders */}
      <div className="mt-5 pt-4" style={{ borderTop: '1px solid var(--border-color)' }}>
        <h3 className="text-[13px] font-semibold mb-2" style={{ color: 'var(--text-secondary)' }}>Waiting longest</h3>
        {loading ? (
          <div className="space-y-3">{[0, 1, 2].map(i => <Skeleton key={i} h={36} />)}</div>
        ) : waiting.length === 0 ? (
          <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>No pending orders. Every order is complete.</p>
        ) : (
          <ul className="-mx-2">
            {waiting.map(o => {
              const days = daysSince(o.order_date, now)
              const missing = steps.filter(s => !isStepDone(o, s.step))
              return (
                <li key={o.order_id}>
                  <Link href={`/customers/${o.customer_id}`} className="waiting-row flex items-center gap-3 rounded-lg px-2 py-2.5">
                    <span
                      className="tabular shrink-0 w-12 text-center rounded-lg py-1 text-[12px] font-semibold"
                      style={{
                        background: days > 30 ? 'var(--danger-bg)' : days > 14 ? 'var(--warning-bg)' : 'var(--bg-subtle)',
                        color: days > 30 ? 'var(--danger-text)' : days > 14 ? 'var(--warning-text)' : 'var(--text-secondary)',
                      }}
                      title={`Ordered ${days} days ago`}
                    >
                      {days}d
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{o.customer_name}</span>
                      <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {o.bill_number || 'No bill no.'}{o.customer_city ? `, ${o.customer_city}` : ''}
                      </span>
                    </span>
                    <span className="hidden sm:flex flex-wrap justify-end gap-1 max-w-[220px]">
                      {missing.map(m => (
                        <span key={m.key} className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                          style={{ background: `color-mix(in srgb, ${m.color} 12%, white)`, color: `color-mix(in srgb, ${m.color} 70%, black)` }}>
                          {m.label}
                        </span>
                      ))}
                    </span>
                    <span className="tabular shrink-0 w-24 text-right text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {formatCurrency(o.balance_due ?? 0)}
                    </span>
                    <ChevronRight size={16} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </DashCard>
  )
}

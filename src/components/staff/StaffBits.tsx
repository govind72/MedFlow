import { CheckCircle2 } from 'lucide-react'
import { money } from '@/lib/accounts'

/** What is still owed to a staff member: amber when owed, blue when paid in advance, green when settled. */
export function BalanceText({ balance, size = 14 }: { balance: number; size?: number }) {
  if (balance > 0.004) return <span className="font-bold tabular-nums" style={{ color: 'var(--warning-text)', fontSize: size }}>{money(balance)}</span>
  if (balance < -0.004) return <span className="font-semibold tabular-nums" style={{ color: 'var(--info-text)', fontSize: size }}>{money(-balance)} advance</span>
  return (
    <span className="inline-flex items-center gap-1 text-[12px] font-bold uppercase" style={{ color: 'var(--success-text)' }}>
      <CheckCircle2 size={12} aria-hidden="true" />Paid up
    </span>
  )
}

/** Round badge with a staff member's initials. */
export function StaffAvatar({ name, size = 40, inactive = false }: { name: string; size?: number; inactive?: boolean }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('')
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-full font-bold"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: inactive ? 'var(--bg-subtle)' : 'var(--teal-50)', color: inactive ? 'var(--text-muted)' : 'var(--teal-500)', border: '1px solid var(--border-color)' }}>
      {initials || '?'}
    </span>
  )
}

/** How a bill's commission is set, in words. */
export function billCommissionLabel(type: 'percent' | 'amount' | null | undefined, value: number | null | undefined): string {
  if (type === 'percent' && value != null) return `${value}% on this bill`
  if (type === 'amount' && value != null) return `${money(value)} fixed`
  return 'Usual rate'
}

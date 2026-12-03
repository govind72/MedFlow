import { ShoppingCart, Truck, FileText, FileCheck, CreditCard, ListChecks } from 'lucide-react'
import type { BuiltinStep, OrderStep } from '@/lib/types/database'
import { stepKey } from '@/lib/orderSteps'
import type { PendingBreakdown, PendingFilter } from '@/hooks/useOrders'

interface OrderStatCardsProps {
  /** Switched-on order steps, in order. */
  steps: OrderStep[]
  breakdown: PendingBreakdown
  loading: boolean
  activeFilter: PendingFilter
  onSelect: (filter: PendingFilter) => void
}

interface FilterCardProps {
  id: string
  label: string
  hint: string
  value: number
  loading: boolean
  color: string
  icon: React.ReactNode
  active: boolean
  onClick: () => void
}

function FilterCard({ id, label, hint, value, loading, color, icon, active, onClick }: FilterCardProps) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={hint}
      style={{
        background: active ? `color-mix(in srgb, ${color} 10%, var(--bg-card))` : 'var(--bg-card)',
        borderRadius: '16px',
        border: `1px solid ${active ? color : 'var(--border-color)'}`,
        borderLeft: `3px solid ${color}`,
        boxShadow: active ? `0 0 0 3px color-mix(in srgb, ${color} 18%, transparent)` : 'none',
        padding: '16px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        minWidth: 0,
        position: 'relative',
        textAlign: 'left',
        cursor: 'pointer',
        transition: 'all 150ms',
      }}
    >
      <span
        style={{
          fontSize: '11px',
          fontWeight: 600,
          color: active ? color : 'var(--text-muted)',
          textTransform: 'uppercase',
          letterSpacing: '0.07em',
        }}
      >
        {label}
      </span>

      {loading ? (
        <span
          style={{
            display: 'block',
            width: '60px',
            height: '28px',
            borderRadius: '6px',
            background: 'var(--bg-subtle)',
            animation: 'stat-shimmer 1.5s ease-in-out infinite',
            margin: '4px 0',
          }}
        />
      ) : (
        <span style={{ fontSize: '26px', fontWeight: 700, color, margin: '4px 0 0', lineHeight: 1 }}>
          {value}
        </span>
      )}

      <span style={{ position: 'absolute', right: '18px', bottom: '16px', color, opacity: active ? 0.7 : 0.35 }}>
        {icon}
      </span>
    </button>
  )
}

const STEP_ICONS: Record<BuiltinStep, typeof FileText> = {
  order_form: FileText,
  delivery: Truck,
  signed_bill: FileCheck,
  payment: CreditCard,
}

export function OrderStatCards({ steps, breakdown, loading, activeFilter, onSelect }: OrderStatCardsProps) {
  const cards = [
    { filter: 'all', label: 'All Pending', hint: 'Show every pending order', color: 'var(--navy-700)', icon: <ShoppingCart size={22} /> },
    ...steps.map(st => {
      const Icon = st.builtin ? STEP_ICONS[st.builtin] : ListChecks
      return { filter: stepKey(st), label: st.name, hint: `Pending orders still waiting on: ${st.name}`, color: st.color, icon: <Icon size={22} /> }
    }),
  ]
  return (
    <div>
      <style>{`
        @keyframes stat-shimmer {
          0%, 100% { opacity: 0.45; }
          50%       { opacity: 0.9;  }
        }
      `}</style>
      <p style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 10px' }}>
        Pending on
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
        {cards.map(c => (
          <FilterCard
            key={c.filter}
            id={`pending-filter-${c.filter}`}
            label={c.label}
            hint={c.hint}
            value={breakdown[c.filter] ?? 0}
            loading={loading}
            color={c.color}
            icon={c.icon}
            active={activeFilter === c.filter}
            onClick={() => onSelect(c.filter)}
          />
        ))}
      </div>
    </div>
  )
}

import { ShoppingCart, Truck, FileText, FileCheck, CreditCard } from 'lucide-react'
import type { PendingBreakdown, PendingFilter } from '@/hooks/useOrders'

interface OrderStatCardsProps {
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

const CARDS: { filter: PendingFilter; label: string; hint: string; color: string; icon: React.ReactNode }[] = [
  { filter: 'all', label: 'All Pending', hint: 'Show every pending order', color: 'var(--navy-700)', icon: <ShoppingCart size={22} /> },
  { filter: 'order_form', label: 'Order Form', hint: 'Pending orders still waiting for the order form', color: '#3B82F6', icon: <FileText size={22} /> },
  { filter: 'delivery', label: 'Delivery', hint: 'Pending orders not delivered yet', color: 'var(--warning)', icon: <Truck size={22} /> },
  { filter: 'signed_bill', label: 'Signed Bill', hint: 'Pending orders still waiting for the signed bill', color: '#8B5CF6', icon: <FileCheck size={22} /> },
  { filter: 'payment', label: 'Payment', hint: 'Pending orders whose bill is not cleared yet', color: 'var(--danger)', icon: <CreditCard size={22} /> },
]

export function OrderStatCards({ breakdown, loading, activeFilter, onSelect }: OrderStatCardsProps) {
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
        {CARDS.map(c => (
          <FilterCard
            key={c.filter}
            id={`pending-filter-${c.filter}`}
            label={c.label}
            hint={c.hint}
            value={breakdown[c.filter]}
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

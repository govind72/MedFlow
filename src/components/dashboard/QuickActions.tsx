'use client'

import { Plus, IndianRupee, UserPlus, PackagePlus } from 'lucide-react'

export type QuickAction = 'order' | 'payment' | 'customer' | 'product'

const ACTIONS: { id: QuickAction; label: string; hint: string; icon: typeof Plus; primary?: boolean }[] = [
  { id: 'order', label: 'New order', hint: 'Bill a customer', icon: Plus, primary: true },
  { id: 'payment', label: 'Record payment', hint: 'Money received against a bill', icon: IndianRupee },
  { id: 'customer', label: 'Add customer', hint: 'Pharmacy, hospital, clinic…', icon: UserPlus },
  { id: 'product', label: 'Add product', hint: 'A new medicine in your catalogue', icon: PackagePlus },
]

export function QuickActions({ onAction }: { onAction: (a: QuickAction) => void }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
      {ACTIONS.map(({ id, label, hint, icon: Icon, primary }) => (
        <button
          key={id}
          type="button"
          onClick={() => onAction(id)}
          className="quick-action group flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left"
          data-primary={primary ? 'true' : undefined}
        >
          <span className="quick-action-icon flex items-center justify-center w-10 h-10 rounded-xl shrink-0">
            <Icon size={19} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{label}</span>
            <span className="quick-action-hint block text-xs truncate">{hint}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

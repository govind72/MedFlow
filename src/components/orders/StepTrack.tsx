import { Check } from 'lucide-react'
import type { OrderManagement, OrderStep } from '@/lib/types/database'
import { isStepDone } from '@/lib/orderSteps'

/**
 * An order's steps as a small labelled track: one mark per step with its name
 * under it (e.g. Order form, Delivery, Signed bill, Payment), joined by a line
 * that fills in as steps are done.
 */
export function StepTrack({ order, steps }: { order: OrderManagement; steps: OrderStep[] }) {
  const missing = steps.filter((s) => !isStepDone(order, s)).map((s) => s.name)
  const summary = missing.length === 0 ? 'All steps done' : `Waiting on ${missing.join(', ')}`
  return (
    <div>
      <ol className="flex items-start" aria-label={`Order steps. ${summary}`}>
        {steps.map((s, i) => {
          const ok = isStepDone(order, s)
          const nextOk = i < steps.length - 1 && isStepDone(order, steps[i + 1])
          return (
            <li key={s.id} className="relative flex min-w-[64px] flex-1 flex-col items-center text-center">
              {i < steps.length - 1 && (
                <span aria-hidden="true" className="absolute top-[9px] left-1/2 h-[2px] w-full"
                  style={{ background: ok && nextOk ? 'var(--success)' : 'var(--border-color)' }} />
              )}
              <span aria-hidden="true" className="relative z-[1] flex items-center justify-center rounded-full"
                style={{ width: 20, height: 20, background: ok ? 'var(--success)' : 'var(--bg-card)', border: `2px solid ${ok ? 'var(--success)' : 'var(--border-md)'}`, color: '#fff' }}>
                {ok && <Check size={12} strokeWidth={3} />}
              </span>
              <span className="mt-1 px-0.5 text-[11.5px] leading-tight font-medium"
                style={{ color: ok ? 'var(--success-text)' : 'var(--text-secondary)' }}>
                {s.name}
                <span className="sr-only">{ok ? ': done' : ': not done'}</span>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

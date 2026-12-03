import type { BuiltinStep, OrderManagement, OrderStep } from '@/lib/types/database'

/** Used until the order-steps migration has run, and as the fallback list. */
export const DEFAULT_ORDER_STEPS: OrderStep[] = [
  { id: 'builtin:order_form', business_id: '', code: 'order_form', name: 'Order form', description: 'Customer sent the purchase order', builtin: 'order_form', color: '#3B82F6', sort_order: 1, is_active: true },
  { id: 'builtin:delivery', business_id: '', code: 'delivery', name: 'Delivery', description: 'Goods delivered to the customer', builtin: 'delivery', color: '#F59E0B', sort_order: 2, is_active: true },
  { id: 'builtin:signed_bill', business_id: '', code: 'signed_bill', name: 'Signed bill', description: 'Signed copy of the bill is back', builtin: 'signed_bill', color: '#8B5CF6', sort_order: 3, is_active: true },
  { id: 'builtin:payment', business_id: '', code: 'payment', name: 'Payment', description: 'Bill fully paid', builtin: 'payment', color: '#EF4444', sort_order: 4, is_active: true },
]

/** Column on orders that stores each built-in step (payment is set by recording payments). */
export const BUILTIN_FLAG: Record<Exclude<BuiltinStep, 'payment'>, 'order_form_received' | 'delivered' | 'signed_bill_received'> = {
  order_form: 'order_form_received',
  delivery: 'delivered',
  signed_bill: 'signed_bill_received',
}

/** The value used in filters and links: the built-in key, or the step id. */
export const stepKey = (s: OrderStep) => s.builtin ?? s.id

export function isStepDone(order: OrderManagement, step: OrderStep): boolean {
  switch (step.builtin) {
    case 'order_form': return order.order_form_received
    case 'delivery': return order.delivered
    case 'signed_bill': return order.signed_bill_received
    case 'payment': return order.bill_cleared
    default: return !!order.step_progress?.[step.id]
  }
}

/** True when every switched-on step is done. */
export function allStepsDone(order: OrderManagement, steps: OrderStep[]): boolean {
  return steps.every(s => !s.is_active || isStepDone(order, s))
}

export function sortSteps(steps: OrderStep[]) {
  return [...steps].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
}

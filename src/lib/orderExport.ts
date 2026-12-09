import type { OrderManagement, OrderStep } from '@/lib/types/database'
import { isStepDone } from '@/lib/orderSteps'
import { createClient } from '@/lib/supabase/client'

/** Columns of an order download: bill, money, delivery, then one Done/Not done column per order step. */
export function orderExportHeader(steps: OrderStep[]): string[] {
  return ['Bill no.', 'Bill date', 'Status', 'Completed on', 'Amount', 'Received', 'Balance', 'Payment', 'Delivery partner', 'Courier details', ...steps.map(s => s.name)]
}

export function orderExportRow(o: OrderManagement, steps: OrderStep[]): (string | number)[] {
  const received = Math.max(0, Number(o.total_amount) - Number(o.balance_due))
  return [
    o.bill_number || '',
    o.order_date,
    o.order_status,
    o.completed_at ? o.completed_at.slice(0, 10) : '',
    Number(o.total_amount).toFixed(2),
    received.toFixed(2),
    Number(o.balance_due).toFixed(2),
    o.payment_status,
    o.logistics_company_name ?? '',
    o.courier_details ?? '',
    ...steps.map(s => (isStepDone(o, s) ? 'Done' : 'Not done')),
  ]
}

/** Load the step ticks for custom steps onto each order (ignored quietly before that migration). */
export async function attachStepProgress(rows: OrderManagement[]) {
  if (rows.length === 0) return
  const { data } = await createClient().from('order_step_progress').select('order_id, step_id, done').in('order_id', rows.map(o => o.order_id))
  const map = new Map<string, Record<string, boolean>>()
  for (const p of (data ?? []) as { order_id: string; step_id: string; done: boolean }[]) {
    map.set(p.order_id, { ...(map.get(p.order_id) ?? {}), [p.step_id]: p.done })
  }
  for (const o of rows) o.step_progress = map.get(o.order_id) ?? {}
}

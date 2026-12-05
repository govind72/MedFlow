/** A bill's own MR commission: the usual rate, a different % or a fixed ₹ amount. Used by the order form. */

export type CommissionMode = 'default' | 'percent' | 'amount'
export interface BillCommissionValue { mode: CommissionMode; value: string }
export const DEFAULT_COMMISSION: BillCommissionValue = { mode: 'default', value: '' }

/** What goes into orders.commission_type / commission_value. */
export function commissionColumns(v: BillCommissionValue): { commission_type: 'percent' | 'amount' | null; commission_value: number | null } {
  if (v.mode === 'default' || v.value.trim() === '') return { commission_type: null, commission_value: null }
  return { commission_type: v.mode, commission_value: Number(v.value) }
}

/** An error message, or null when the commission is fine. */
export function commissionError(v: BillCommissionValue, total: number): string | null {
  if (v.mode === 'default') return null
  const n = Number(v.value)
  if (v.value.trim() === '' || Number.isNaN(n) || n < 0) return v.mode === 'percent' ? 'Enter a commission from 0 to 100%.' : 'Enter a commission of ₹0 or more.'
  if (v.mode === 'percent' && n > 100) return 'Enter a commission from 0 to 100%.'
  if (v.mode === 'amount' && Number.isFinite(total) && total > 0 && n > total) return 'Commission can’t be more than the bill amount.'
  return null
}

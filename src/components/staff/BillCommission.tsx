'use client'

import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { BadgePercent } from 'lucide-react'
import { Field, TextInput, FormSection } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { money, round2 } from '@/lib/accounts'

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

type MrInfo = { name: string; rate: number; rateFrom: 'customer' | 'staff' } | null

/**
 * The MR's commission on one bill: their usual rate, a different % or a
 * fixed ₹ amount. Earned as the bill is collected. Owners and admins only.
 */
export function BillCommission({ customerId, orderId, total, value, onChange, error, Section }: {
  customerId: string | null
  /** When editing: load the bill's own MR and commission. */
  orderId?: string | null
  total: number
  value: BillCommissionValue
  onChange: (v: BillCommissionValue) => void
  error?: string | null
  /** Wraps the block; given a section, the block also shows while no customer is picked or the MR is loading. */
  Section?: ComponentType<{ title: string; children: ReactNode }>
}) {
  const { userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const [mr, setMr] = useState<MrInfo | undefined>(undefined)

  useEffect(() => {
    if (!isAdmin || !customerId) { Promise.resolve().then(() => setMr(undefined)); return }
    let cancelled = false
    const sb = createClient()
    async function load() {
      const cust = await sb.from('customers').select('assigned_staff_id, commission_pct').eq('id', customerId!).single()
      let staffId = (cust.data as { assigned_staff_id: string | null } | null)?.assigned_staff_id ?? null
      if (orderId) {
        const o = await sb.from('orders').select('staff_id, commission_type, commission_value').eq('id', orderId).single()
        const row = o.data as { staff_id: string | null; commission_type: 'percent' | 'amount' | null; commission_value: number | null } | null
        if (cancelled) return
        if (row) {
          staffId = row.staff_id
          onChange(row.commission_type ? { mode: row.commission_type, value: String(Number(row.commission_value)) } : DEFAULT_COMMISSION)
        }
      }
      if (!staffId || cust.error) { if (!cancelled) setMr(null); return }
      const st = await sb.from('staff').select('name, commission_pct').eq('id', staffId).single()
      if (cancelled) return
      const s = st.data as { name: string; commission_pct: number } | null
      const custPct = (cust.data as { commission_pct: number | null } | null)?.commission_pct
      setMr(s ? { name: s.name, rate: Number(custPct ?? s.commission_pct), rateFrom: custPct != null ? 'customer' : 'staff' } : null)
    }
    load()
    return () => { cancelled = true }
    // onChange is a state setter from the parent; reloading only when the bill or customer changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, customerId, orderId])

  if (!isAdmin) return null
  const Wrap = Section ?? FormSection
  const note = (text: string) => <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{text}</p>
  if (!customerId || mr === undefined) {
    if (!Section) return null
    return <Wrap title="MR commission">{note(customerId ? 'Checking this customer’s MR…' : 'Pick a customer to see their MR and commission.')}</Wrap>
  }
  if (mr === null) {
    const text = 'This customer has no MR, so this bill earns no commission. You can assign one from the customer’s profile.'
    return Section ? <Wrap title="MR commission">{note(text)}</Wrap> : note(text)
  }

  const t = Number.isFinite(total) ? total : 0
  const n = Number(value.value)
  const full = value.mode === 'amount' ? (Number.isFinite(n) ? n : 0)
    : value.mode === 'percent' ? round2((t * (Number.isFinite(n) ? n : 0)) / 100)
    : round2((t * mr.rate) / 100)
  const modes: { id: CommissionMode; label: string }[] = [
    { id: 'default', label: `Usual (${mr.rate}%)` },
    { id: 'percent', label: 'Percentage' },
    { id: 'amount', label: 'Fixed amount' },
  ]

  return (
    <Wrap title="MR commission">
      <div className="grid gap-3">
        <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          <BadgePercent size={14} aria-hidden="true" className="inline -mt-0.5 mr-1" style={{ color: 'var(--teal-500)' }} />
          <strong>{mr.name}</strong> earns {mr.rate}% {mr.rateFrom === 'customer' ? 'on this customer' : 'usually'}. Change it for this bill if needed.
        </p>
        <div role="radiogroup" aria-label="Commission on this bill" className="flex rounded-xl overflow-hidden w-fit" style={{ border: '1px solid var(--border-color)', height: 40 }}>
          {modes.map(m => (
            <button key={m.id} type="button" role="radio" aria-checked={value.mode === m.id}
              onClick={() => onChange({ mode: m.id, value: m.id === value.mode ? value.value : m.id === 'percent' ? String(mr.rate) : '' })}
              className="px-3 text-[13px] font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              style={{ background: value.mode === m.id ? 'var(--teal-500)' : 'var(--bg-card)', color: value.mode === m.id ? '#fff' : 'var(--text-secondary)' }}>
              {m.label}
            </button>
          ))}
        </div>
        {value.mode !== 'default' && (
          <Field label={value.mode === 'percent' ? 'Commission %' : 'Commission amount'} error={error ?? undefined}>
            <div className="relative max-w-[220px]">
              {value.mode === 'amount' && <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>₹</span>}
              <TextInput type="number" inputMode="decimal" min="0" step="0.01" max={value.mode === 'percent' ? '100' : undefined}
                value={value.value} onChange={e => onChange({ ...value, value: e.target.value })} hasError={!!error}
                placeholder={value.mode === 'percent' ? 'e.g. 3' : 'e.g. 500'}
                style={value.mode === 'amount' ? { paddingLeft: 28 } : { paddingRight: 32 }} />
              {value.mode === 'percent' && <span aria-hidden="true" className="absolute right-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }}>%</span>}
            </div>
          </Field>
        )}
        {t > 0 && (
          <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
            {money(full)} once the full bill is collected{value.mode === 'amount' && t > 0 && Number.isFinite(n) ? ` (${round2((n / t) * 100)}% of the bill)` : ''}. It is earned as payments come in.
          </p>
        )}
      </div>
    </Wrap>
  )
}

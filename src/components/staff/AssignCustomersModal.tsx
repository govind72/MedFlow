'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Users, Search } from 'lucide-react'
import { FormPopup } from '@/components/ui/form-popup'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useModalA11y } from '@/hooks/useModalA11y'
import { type Staff, staffError } from '@/lib/staff'

type Row = { id: string; business_name: string; city: string | null; assigned_staff_id: string | null }

/** Give one MR many customers at once: tick the customers, save. */
export function AssignCustomersModal({ open, onClose, staff, staffNames, onSaved }: {
  open: boolean; onClose: () => void; staff: Staff | null
  /** Names of all staff, to show who looks after a customer now. */
  staffNames: Record<string, string>
  onSaved: () => void
}) {
  const { businessId } = useBusinessContext()
  const [rows, setRows] = useState<Row[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [initial, setInitial] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [show, setShow] = useState<'all' | 'none' | 'mine'>('all')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useModalA11y(open, close)

  useEffect(() => {
    if (!open || !staff) return
    let cancelled = false
    Promise.resolve().then(() => { setLoading(true); setQ(''); setShow('all') })
    createClient().from('customers').select('id, business_name, city, assigned_staff_id').eq('business_id', businessId).eq('status', 'Active').order('business_name')
      .then(({ data }) => {
        if (cancelled) return
        const list = (data ?? []) as Row[]
        const mine = new Set(list.filter(r => r.assigned_staff_id === staff.id).map(r => r.id))
        setRows(list); setPicked(new Set(mine)); setInitial(mine); setLoading(false)
      })
    return () => { cancelled = true }
  }, [open, staff, businessId])

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return rows.filter(r => {
      if (term && !r.business_name.toLowerCase().includes(term) && !(r.city ?? '').toLowerCase().includes(term)) return false
      if (show === 'none') return !r.assigned_staff_id
      if (show === 'mine') return picked.has(r.id)
      return true
    })
  }, [rows, q, show, picked])

  const added = [...picked].filter(id => !initial.has(id))
  const removed = [...initial].filter(id => !picked.has(id))
  const movedFromOthers = added.filter(id => rows.find(r => r.id === id)?.assigned_staff_id).length

  function toggle(id: string) {
    setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }
  function selectShown(on: boolean) {
    setPicked(p => { const n = new Set(p); for (const r of shown) { if (on) n.add(r.id); else n.delete(r.id) } return n })
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (!staff) return
    if (!added.length && !removed.length) { onClose(); return }
    setSaving(true)
    const sb = createClient()
    // Customers moving to this MR drop any customer-specific rate set for their old MR.
    const a = added.length ? await sb.from('customers').update({ assigned_staff_id: staff.id, commission_pct: null }).in('id', added) : { error: null }
    const r = !a.error && removed.length ? await sb.from('customers').update({ assigned_staff_id: null, commission_pct: null }).in('id', removed) : { error: null }
    setSaving(false)
    const err = a.error ?? r.error
    if (err) { toast.error(staffError(err.message)); return }
    toast.success(`${staff.name}: ${added.length} added, ${removed.length} removed.`)
    onSaved()
    onClose()
  }

  return (
    <FormPopup open={open} onClose={close} title="Assign customers" subtitle={staff ? `Customers looked after by ${staff.name}` : undefined} icon={<Users size={20} />} width={640}
      formId="assign-customers-form" submitLabel="Save" submittingLabel="Saving…" loading={saving}
      footerNote={<>{picked.size} {picked.size === 1 ? 'customer' : 'customers'} ticked{added.length || removed.length ? `: ${added.length} to add, ${removed.length} to remove` : ''}{movedFromOthers ? `. ${movedFromOthers} will move from another MR.` : ''}</>}>
      <form id="assign-customers-form" noValidate onSubmit={submit} className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <label htmlFor="assign-search" className="sr-only">Search customers</label>
            <input id="assign-search" className="form-input" style={{ paddingLeft: 32, height: 40 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Search customer or city" autoFocus />
          </div>
          <label htmlFor="assign-show" className="sr-only">Show</label>
          <select id="assign-show" className="form-input" style={{ width: 'auto', height: 40 }} value={show} onChange={e => setShow(e.target.value as typeof show)}>
            <option value="all">All customers</option>
            <option value="none">Without an MR</option>
            <option value="mine">Ticked only</option>
          </select>
        </div>
        <div className="flex gap-3 text-[13px]">
          <button type="button" className="product-link font-medium" onClick={() => selectShown(true)} disabled={!shown.length}>Tick all shown</button>
          <button type="button" className="product-link font-medium" onClick={() => selectShown(false)} disabled={!shown.length}>Untick all shown</button>
        </div>
        <ul className="rounded-xl overflow-y-auto" style={{ border: '1px solid var(--border-color)', maxHeight: 360 }} aria-label="Customers">
          {loading ? <li className="p-4 text-[13px]" style={{ color: 'var(--text-muted)' }}>Loading customers…</li>
            : shown.length === 0 ? <li className="p-4 text-[13px]" style={{ color: 'var(--text-muted)' }}>No customers match.</li>
            : shown.map(r => {
              const other = r.assigned_staff_id && r.assigned_staff_id !== staff?.id ? staffNames[r.assigned_staff_id] : null
              return (
                <li key={r.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <label className="flex items-center gap-3 px-3.5 py-2.5 cursor-pointer product-row" style={{ minHeight: 44 }}>
                    <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} className="h-4 w-4 shrink-0" style={{ accentColor: 'var(--teal-500)' }} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-medium truncate" style={{ color: 'var(--text-primary)' }}>{r.business_name}</span>
                      <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {r.city ?? '—'}{other ? ` · now with ${other}` : ''}
                      </span>
                    </span>
                  </label>
                </li>
              )
            })}
        </ul>
        <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Unpaid older bills without an MR move to the new MR. Bills already credited to someone else stay with them.</p>
      </form>
    </FormPopup>
  )
}

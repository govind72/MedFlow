'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ListChecks, Loader2, Lock, Pencil, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useLookups } from '@/contexts/LookupsContext'
import type { OrderStep } from '@/lib/types/database'
import { makeCode } from '@/lib/utils/lookups'
import { Button, Card, ColorPicker, EmptyRow, Field, Toggle, inputStyle } from './ui'

interface Draft { name: string; description: string; color: string }
const EMPTY: Draft = { name: '', description: '', color: '#14B8A6' }

const BUILTIN_NOTE: Record<string, string> = {
  order_form: 'Ticked on the order, or when creating it',
  delivery: 'Ticked on the order',
  signed_bill: 'Ticked on the order, or when creating it',
  payment: 'Done when the bill is fully paid. Always on.',
}

function DraftForm({ draft, setDraft }: { draft: Draft; setDraft: (d: Draft) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', alignItems: 'start' }}>
      <Field label="Step name"><input style={inputStyle} autoFocus maxLength={40} placeholder="e.g. Quality check" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></Field>
      <Field label="What it means" hint="Shown as a hint on the Orders page.">
        <input style={inputStyle} maxLength={120} placeholder="e.g. Batch and expiry checked before dispatch" value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} />
      </Field>
      <Field label="Colour"><ColorPicker value={draft.color} onChange={color => setDraft({ ...draft, color })} /></Field>
    </div>
  )
}

/** Settings list of the steps every order goes through. */
export function OrderStepsEditor() {
  const { businessId } = useBusinessContext()
  const { orderSteps, stepsReady, refresh } = useLookups()
  const [usage, setUsage] = useState<Record<string, number>>({})
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const loadUsage = useCallback(async () => {
    const { data } = await createClient().from('order_step_progress').select('step_id').eq('business_id', businessId).eq('done', true)
    const counts: Record<string, number> = {}
    for (const r of (data ?? []) as { step_id: string }[]) counts[r.step_id] = (counts[r.step_id] ?? 0) + 1
    setUsage(counts)
  }, [businessId])

  useEffect(() => { if (stepsReady) Promise.resolve().then(loadUsage) }, [stepsReady, loadUsage])

  async function run(id: string, fn: () => PromiseLike<{ error: { message: string } | null }>, success?: string) {
    setBusyId(id)
    const { error } = await fn()
    if (error) toast.error(error.message)
    else { if (success) toast.success(success); await refresh() }
    setBusyId(null)
    return !error
  }

  async function handleAdd() {
    const name = draft.name.trim()
    if (!name) return toast.error('Give the step a name')
    if (orderSteps.some(st => st.name.toLowerCase() === name.toLowerCase())) return toast.error('A step with this name already exists')
    let code = makeCode(name) || 'STEP'
    if (orderSteps.some(st => st.code === code)) code = `${code}_${Date.now().toString(36).slice(-4).toUpperCase()}`
    const ok = await run('new', () => createClient().from('order_steps').insert({
      business_id: businessId, code, name, description: draft.description.trim() || null, color: draft.color,
      sort_order: (orderSteps.at(-1)?.sort_order ?? 0) + 1,
    }), `${name} added. It now shows on every pending order.`)
    if (ok) { setAdding(false); setDraft(EMPTY) }
  }

  async function handleSave(st: OrderStep) {
    const name = draft.name.trim()
    if (!name) return toast.error('Give the step a name')
    const ok = await run(st.id, () => createClient().from('order_steps')
      .update({ name, description: draft.description.trim() || null, color: draft.color }).eq('id', st.id), 'Saved')
    if (ok) setEditingId(null)
  }

  async function handleToggle(st: OrderStep, value: boolean) {
    await run(st.id, () => createClient().from('order_steps').update({ is_active: value }).eq('id', st.id),
      value ? `${st.name} switched on` : `${st.name} switched off. Orders no longer wait on it.`)
  }

  async function handleDelete(st: OrderStep) {
    setConfirmId(null)
    await run(st.id, () => createClient().from('order_steps').delete().eq('id', st.id), `${st.name} removed`)
  }

  async function handleMove(index: number, dir: -1 | 1) {
    if (!orderSteps[index + dir]) return
    const supabase = createClient()
    const order = orderSteps.map((st, n) => ({ id: st.id, sort_order: n + 1 }))
    order[index].sort_order = index + dir + 1
    order[index + dir].sort_order = index + 1
    await run(orderSteps[index].id, async () => {
      const results = await Promise.all(order.map(r => supabase.from('order_steps').update({ sort_order: r.sort_order }).eq('id', r.id)))
      return { error: results.find(r => r.error)?.error ?? null }
    })
  }

  if (!stepsReady) {
    return (
      <Card title="Order steps" description="The steps every order goes through before it is complete.">
        <EmptyRow>
          One database step is needed first: run <code>20261203000003_services_and_order_steps.sql</code>. Until then orders use the
          standard four steps (order form, delivery, signed bill, payment).
        </EmptyRow>
      </Card>
    )
  }

  return (
    <Card
      title="Order steps"
      description="The steps every order goes through. An order can be completed once every switched-on step is done. Order here is the order of columns on the Orders page."
      action={!adding && <Button onClick={() => { setEditingId(null); setDraft(EMPTY); setAdding(true) }}><Plus size={16} /> Add step</Button>}
    >
      {adding && (
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
          <DraftForm draft={draft} setDraft={setDraft} />
          <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
            <Button onClick={handleAdd} disabled={busyId === 'new'}>{busyId === 'new' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Add step</Button>
            <Button variant="ghost" onClick={() => setAdding(false)}><X size={14} /> Cancel</Button>
          </div>
        </div>
      )}

      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {orderSteps.map((st, index) => {
          const busy = busyId === st.id
          if (editingId === st.id) {
            return (
              <li key={st.id} style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                <DraftForm draft={draft} setDraft={setDraft} />
                <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                  <Button onClick={() => handleSave(st)} disabled={busy}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</Button>
                  <Button variant="ghost" onClick={() => setEditingId(null)}><X size={14} /> Cancel</Button>
                </div>
              </li>
            )
          }
          const used = usage[st.id] ?? 0
          return (
            <li key={st.id} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 20px', borderBottom: index < orderSteps.length - 1 ? '1px solid var(--border-color)' : 'none', opacity: st.is_active ? 1 : 0.6 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <button type="button" aria-label={`Move ${st.name} up`} disabled={index === 0 || !!busyId} onClick={() => handleMove(index, -1)}
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)', opacity: index === 0 ? 0.3 : 1 }}><ArrowUp size={14} /></button>
                <button type="button" aria-label={`Move ${st.name} down`} disabled={index === orderSteps.length - 1 || !!busyId} onClick={() => handleMove(index, 1)}
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)', opacity: index === orderSteps.length - 1 ? 0.3 : 1 }}><ArrowDown size={14} /></button>
              </div>
              <span className="tabular-nums" style={{ width: 22, height: 22, borderRadius: '50%', background: st.color, color: '#fff', fontSize: '12px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{index + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {st.name}
                  {st.builtin
                    ? <span style={{ fontSize: '11px', fontWeight: 600, padding: '1px 8px', borderRadius: 9999, background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}>Built-in</span>
                    : <span style={{ fontSize: '11px', fontWeight: 600, padding: '1px 8px', borderRadius: 9999, background: 'var(--teal-50)', color: 'var(--teal-text)', display: 'inline-flex', alignItems: 'center', gap: 4 }}><ListChecks size={11} aria-hidden="true" /> Your step</span>}
                  {!st.is_active && <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--text-muted)' }}>Switched off</span>}
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {st.description || (st.builtin ? BUILTIN_NOTE[st.builtin] : 'Ticked on the order')}
                  {!st.builtin && used > 0 && ` · done on ${used} ${used === 1 ? 'order' : 'orders'}`}
                </p>
              </div>
              {busy && <Loader2 size={14} className="animate-spin" style={{ color: 'var(--teal-500)' }} />}
              {st.builtin === 'payment'
                ? <span title="Payment is always on" style={{ display: 'flex', width: 36, justifyContent: 'center', color: 'var(--text-muted)' }}><Lock size={15} aria-label="Always on" /></span>
                : <Toggle checked={st.is_active} disabled={busy} label={`${st.name} on`} onChange={v => handleToggle(st, v)} />}
              <button type="button" title="Rename or recolour" aria-label={`Edit ${st.name}`} onClick={() => { setAdding(false); setEditingId(st.id); setDraft({ name: st.name, description: st.description ?? '', color: st.color }) }}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}><Pencil size={15} /></button>
              {st.builtin ? (
                <span style={{ width: 32 }} />
              ) : confirmId === st.id ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: '12px', color: 'var(--danger-text)' }}>Remove{used > 0 ? ` and its ticks on ${used} ${used === 1 ? 'order' : 'orders'}` : ''}?</span>
                  <Button small variant="danger" onClick={() => handleDelete(st)}>Remove</Button>
                  <Button small variant="ghost" onClick={() => setConfirmId(null)}>Keep</Button>
                </span>
              ) : (
                <button type="button" title="Remove step" aria-label={`Remove ${st.name}`} onClick={() => setConfirmId(st.id)} disabled={busy}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}><Trash2 size={15} /></button>
              )}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

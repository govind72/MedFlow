'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ExternalLink, Loader2, Pencil, Plus, Trash2, Truck, X } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { LogisticsCompany } from '@/lib/types/database'
import { Button, Card, EmptyRow, Field, Toggle, inputStyle } from './ui'

interface Draft {
  name: string
  contact_name: string
  phone: string
  tracking_url: string
}

const EMPTY: Draft = { name: '', contact_name: '', phone: '', tracking_url: '' }

function toDraft(p: LogisticsCompany): Draft {
  return { name: p.name, contact_name: p.contact_name ?? '', phone: p.phone ?? '', tracking_url: p.tracking_url ?? '' }
}

function DraftForm({ draft, setDraft }: { draft: Draft; setDraft: (d: Draft) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
      <Field label="Name"><input style={inputStyle} autoFocus maxLength={60} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></Field>
      <Field label="Contact person"><input style={inputStyle} maxLength={60} value={draft.contact_name} onChange={e => setDraft({ ...draft, contact_name: e.target.value })} /></Field>
      <Field label="Phone"><input style={inputStyle} maxLength={20} inputMode="tel" value={draft.phone} onChange={e => setDraft({ ...draft, phone: e.target.value })} /></Field>
      <Field label="Tracking link" hint="Optional. Use {awb} where the tracking number goes.">
        <input style={inputStyle} maxLength={200} placeholder="https://…/track?awb={awb}" value={draft.tracking_url} onChange={e => setDraft({ ...draft, tracking_url: e.target.value })} />
      </Field>
    </div>
  )
}

export function DeliveryPartnersEditor() {
  const { businessId } = useBusinessContext()
  const [partners, setPartners] = useState<LogisticsCompany[]>([])
  const [usage, setUsage] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const supabase = createClient()
    const [pRes, oRes] = await Promise.all([
      supabase.from('logistics_companies').select('*').eq('business_id', businessId)
        .order('sort_order').order('name'),
      supabase.from('orders').select('logistics_company_id').eq('business_id', businessId).not('logistics_company_id', 'is', null),
    ])
    if (pRes.error) {
      toast.error(pRes.error.message)
    } else {
      setPartners(pRes.data as LogisticsCompany[])
    }
    const counts: Record<string, number> = {}
    for (const o of (oRes.data ?? []) as { logistics_company_id: string }[]) {
      counts[o.logistics_company_id] = (counts[o.logistics_company_id] ?? 0) + 1
    }
    setUsage(counts)
    setLoading(false)
  }, [businessId])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  function clean(d: Draft) {
    return {
      name: d.name.trim(),
      contact_name: d.contact_name.trim() || null,
      phone: d.phone.trim() || null,
      tracking_url: d.tracking_url.trim() || null,
    }
  }

  async function run(id: string, fn: () => Promise<{ error: { message: string } | null }>, success?: string) {
    setBusyId(id)
    const { error } = await fn()
    if (error) toast.error(error.message)
    else { if (success) toast.success(success); await load() }
    setBusyId(null)
    return !error
  }

  async function handleAdd() {
    const row = clean(draft)
    if (!row.name) return toast.error('Give the delivery partner a name')
    if (partners.some(p => p.name.toLowerCase() === row.name.toLowerCase())) return toast.error('This delivery partner already exists')
    const supabase = createClient()
    const ok = await run('new', async () => supabase.from('logistics_companies').insert({
      ...row, business_id: businessId, is_active: true, sort_order: (partners.at(-1)?.sort_order ?? 0) + 1,
    }), `${row.name} added`)
    if (ok) { setAdding(false); setDraft(EMPTY) }
  }

  async function handleSave(p: LogisticsCompany) {
    const row = clean(draft)
    if (!row.name) return toast.error('Give the delivery partner a name')
    const supabase = createClient()
    const ok = await run(p.id, async () => supabase.from('logistics_companies').update({ ...row, updated_at: new Date().toISOString() }).eq('id', p.id), 'Saved')
    if (ok) setEditingId(null)
  }

  async function handleToggle(p: LogisticsCompany, value: boolean) {
    const supabase = createClient()
    await run(p.id, async () => supabase.from('logistics_companies').update({ is_active: value }).eq('id', p.id))
  }

  async function handleDelete(p: LogisticsCompany) {
    if ((usage[p.id] ?? 0) > 0) {
      return toast.error(`${p.name} is used on ${usage[p.id]} order(s). Switch it off instead.`)
    }
    const supabase = createClient()
    await run(p.id, async () => supabase.from('logistics_companies').delete().eq('id', p.id), `${p.name} removed`)
  }

  async function handleMove(index: number, dir: -1 | 1) {
    if (!partners[index + dir]) return
    const supabase = createClient()
    const order = partners.map((p, n) => ({ id: p.id, sort_order: n + 1 }))
    order[index].sort_order = index + dir + 1
    order[index + dir].sort_order = index + 1
    await run(partners[index].id, async () => {
      for (const row of order) {
        const { error } = await supabase.from('logistics_companies').update({ sort_order: row.sort_order }).eq('id', row.id)
        if (error) return { error }
      }
      return { error: null }
    })
  }

  return (
    <Card
      title="Delivery partners"
      description="Couriers and transporters you can pick when creating an order."
      action={!adding && <Button onClick={() => { setEditingId(null); setDraft(EMPTY); setAdding(true) }}><Plus size={16} /> Add delivery partner</Button>}
    >
      {adding && (
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
          <DraftForm draft={draft} setDraft={setDraft} />
          <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
            <Button onClick={handleAdd} disabled={busyId === 'new'}>{busyId === 'new' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</Button>
            <Button variant="ghost" onClick={() => setAdding(false)}><X size={14} /> Cancel</Button>
          </div>
        </div>
      )}

      {loading ? (
        <EmptyRow><Loader2 size={18} className="animate-spin" /></EmptyRow>
      ) : partners.length === 0 ? (
        <EmptyRow>No delivery partners yet. Add the couriers you use.</EmptyRow>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {partners.map((p, index) => {
            const busy = busyId === p.id
            const used = usage[p.id] ?? 0
            if (editingId === p.id) {
              return (
                <li key={p.id} style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                  <DraftForm draft={draft} setDraft={setDraft} />
                  <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                    <Button onClick={() => handleSave(p)} disabled={busy}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</Button>
                    <Button variant="ghost" onClick={() => setEditingId(null)}><X size={14} /> Cancel</Button>
                  </div>
                </li>
              )
            }
            return (
              <li key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 20px', borderBottom: index < partners.length - 1 ? '1px solid var(--border-color)' : 'none', opacity: p.is_active ? 1 : 0.55 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <button type="button" aria-label="Move up" disabled={index === 0 || !!busyId} onClick={() => handleMove(index, -1)}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)', opacity: index === 0 ? 0.3 : 1 }}><ArrowUp size={14} /></button>
                  <button type="button" aria-label="Move down" disabled={index === partners.length - 1 || !!busyId} onClick={() => handleMove(index, 1)}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)', opacity: index === partners.length - 1 ? 0.3 : 1 }}><ArrowDown size={14} /></button>
                </div>
                <Truck size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)', margin: 0 }}>
                    {p.name}
                    {!p.is_active && <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)', marginLeft: '8px' }}>Switched off</span>}
                  </p>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    {p.contact_name && <span>{p.contact_name}</span>}
                    {p.phone && <span>{p.phone}</span>}
                    {p.tracking_url && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><ExternalLink size={11} /> Tracking link set</span>}
                  </p>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{used} orders</span>
                {busy && <Loader2 size={14} className="animate-spin" style={{ color: 'var(--teal-500)' }} />}
                <Toggle checked={p.is_active} disabled={busy} label={`${p.name} active`} onChange={v => handleToggle(p, v)} />
                <button type="button" title="Edit" onClick={() => { setAdding(false); setEditingId(p.id); setDraft(toDraft(p)) }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}><Pencil size={15} /></button>
                <button type="button" title={used > 0 ? 'Used on orders. Switch it off instead.' : 'Remove'} onClick={() => handleDelete(p)} disabled={busy}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)', opacity: used > 0 ? 0.35 : 1 }}><Trash2 size={15} /></button>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

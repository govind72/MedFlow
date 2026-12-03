'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, X, Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { LookupItem } from '@/lib/types/database'
import { lookupColors, makeCode } from '@/lib/utils/lookups'
import { Button, Card, ColorPicker, EmptyRow, Field, Toggle, inputStyle } from './ui'

interface Draft {
  name: string
  description: string
  color: string
}

const EMPTY_DRAFT: Draft = { name: '', description: '', color: '#3B82F6' }

interface LookupListEditorProps {
  table: 'product_categories' | 'customer_types'
  title: string
  description: string
  noun: string
  items: LookupItem[]
  /** How many products / customers use each code, to show next to each row. */
  usage?: Record<string, number>
  usageNoun?: string
  onChanged: () => Promise<void>
}

function Badge({ name, color }: { name: string; color: string }) {
  const c = lookupColors(color)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: c.bg, color: c.text, fontSize: '12px', fontWeight: 500, padding: '3px 10px', borderRadius: '9999px', whiteSpace: 'nowrap' }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: c.dot }} />
      {name || 'Preview'}
    </span>
  )
}

function DraftForm({ draft, setDraft, codePreview }: { draft: Draft; setDraft: (d: Draft) => void; codePreview?: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', alignItems: 'start' }}>
      <Field label="Name" hint={codePreview ? `Saved as code ${codePreview}` : undefined}>
        <input style={inputStyle} value={draft.name} autoFocus maxLength={40}
          onChange={e => setDraft({ ...draft, name: e.target.value })} />
      </Field>
      <Field label="Description">
        <input style={inputStyle} value={draft.description} maxLength={80}
          onChange={e => setDraft({ ...draft, description: e.target.value })} />
      </Field>
      <Field label="Colour">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <ColorPicker value={draft.color} onChange={color => setDraft({ ...draft, color })} />
          <Badge name={draft.name} color={draft.color} />
        </div>
      </Field>
    </div>
  )
}

export function LookupListEditor({ table, title, description, noun, items, usage, usageNoun, onChanged }: LookupListEditorProps) {
  const { businessId } = useBusinessContext()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const newCode = makeCode(draft.name)

  async function run(id: string, fn: () => Promise<{ error: { message: string } | null }>, success?: string) {
    setBusyId(id)
    const { error } = await fn()
    if (error) {
      toast.error(error.message)
    } else {
      if (success) toast.success(success)
      await onChanged()
    }
    setBusyId(null)
    return !error
  }

  async function handleAdd() {
    const name = draft.name.trim()
    if (!name) return toast.error(`Give the ${noun} a name`)
    if (!newCode) return toast.error('Use at least one letter or number in the name')
    if (items.some(i => i.code === newCode || i.name.toLowerCase() === name.toLowerCase())) {
      return toast.error(`A ${noun} with this name already exists`)
    }
    const supabase = createClient()
    const ok = await run('new', async () => supabase.from(table).insert({
      business_id: businessId,
      code: newCode,
      name,
      description: draft.description.trim() || null,
      color: draft.color,
      sort_order: (items.at(-1)?.sort_order ?? 0) + 1,
    }), `${name} added`)
    if (ok) { setAdding(false); setDraft(EMPTY_DRAFT) }
  }

  async function handleSave(item: LookupItem) {
    const name = draft.name.trim()
    if (!name) return toast.error(`Give the ${noun} a name`)
    const supabase = createClient()
    const ok = await run(item.id, async () => supabase.from(table).update({
      name,
      description: draft.description.trim() || null,
      color: draft.color,
    }).eq('id', item.id), 'Saved')
    if (ok) setEditingId(null)
  }

  async function handleToggle(item: LookupItem, value: boolean) {
    const supabase = createClient()
    await run(item.id, async () => supabase.from(table).update({ is_active: value }).eq('id', item.id))
  }

  async function handleMove(index: number, dir: -1 | 1) {
    const a = items[index]
    const b = items[index + dir]
    if (!a || !b) return
    const supabase = createClient()
    // Give every row a distinct position first, then swap the two.
    const order = items.map((i, n) => ({ id: i.id, sort_order: n + 1 }))
    order[index].sort_order = index + dir + 1
    order[index + dir].sort_order = index + 1
    await run(a.id, async () => {
      for (const row of order) {
        const { error } = await supabase.from(table).update({ sort_order: row.sort_order }).eq('id', row.id)
        if (error) return { error }
      }
      return { error: null }
    })
  }

  function startEdit(item: LookupItem) {
    setAdding(false)
    setEditingId(item.id)
    setDraft({ name: item.name, description: item.description ?? '', color: item.color })
  }

  return (
    <Card
      title={title}
      description={description}
      action={!adding && (
        <Button onClick={() => { setEditingId(null); setDraft(EMPTY_DRAFT); setAdding(true) }}>
          <Plus size={16} /> Add {noun}
        </Button>
      )}
    >
      {adding && (
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
          <DraftForm draft={draft} setDraft={setDraft} codePreview={newCode || undefined} />
          <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
            <Button onClick={handleAdd} disabled={busyId === 'new'}>
              {busyId === 'new' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save
            </Button>
            <Button variant="ghost" onClick={() => setAdding(false)}><X size={14} /> Cancel</Button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyRow>No {noun}s yet.</EmptyRow>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((item, index) => {
            const busy = busyId === item.id
            const used = usage?.[item.code] ?? 0
            if (editingId === item.id) {
              return (
                <li key={item.id} style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                  <DraftForm draft={draft} setDraft={setDraft} />
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '10px 0 0' }}>
                    Code <strong>{item.code}</strong> stays the same, so existing {usageNoun ?? 'records'} keep this {noun}.
                  </p>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                    <Button onClick={() => handleSave(item)} disabled={busy}>
                      {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save
                    </Button>
                    <Button variant="ghost" onClick={() => setEditingId(null)}><X size={14} /> Cancel</Button>
                  </div>
                </li>
              )
            }
            return (
              <li key={item.id} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 20px', borderBottom: index < items.length - 1 ? '1px solid var(--border-color)' : 'none', opacity: item.is_active ? 1 : 0.55 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <button type="button" aria-label="Move up" disabled={index === 0 || !!busyId} onClick={() => handleMove(index, -1)}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: index === 0 ? 'default' : 'pointer', color: 'var(--text-muted)', opacity: index === 0 ? 0.3 : 1 }}>
                    <ArrowUp size={14} />
                  </button>
                  <button type="button" aria-label="Move down" disabled={index === items.length - 1 || !!busyId} onClick={() => handleMove(index, 1)}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: index === items.length - 1 ? 'default' : 'pointer', color: 'var(--text-muted)', opacity: index === items.length - 1 ? 0.3 : 1 }}>
                    <ArrowDown size={14} />
                  </button>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <Badge name={item.name} color={item.color} />
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{item.code}</span>
                    {!item.is_active && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Switched off</span>}
                  </div>
                  {item.description && <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0' }}>{item.description}</p>}
                </div>
                {usage && (
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                    {used} {usageNoun}
                  </span>
                )}
                {busy && <Loader2 size={14} className="animate-spin" style={{ color: 'var(--teal-500)' }} />}
                <Toggle checked={item.is_active} disabled={busy} label={`${item.name} active`} onChange={v => handleToggle(item, v)} />
                <button type="button" title="Edit" onClick={() => startEdit(item)}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}>
                  <Pencil size={15} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0, padding: '12px 20px', borderTop: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
        Switching a {noun} off hides it when adding new {usageNoun ?? 'records'}. Existing {usageNoun ?? 'records'} keep it.
      </p>
    </Card>
  )
}

'use client'

import { useEffect, useMemo, useState } from 'react'
import { ListPlus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { FormPopup, Field, SelectInput, TextInput } from '@/components/ui/form-popup'
import { useModalA11y } from '@/hooks/useModalA11y'
import { type ListSection, addToList, createSection } from '@/lib/catalogue'

export interface PickableProduct { id: string; product_name: string; salt?: string | null; pack_size?: string | null }

const NEW = '__new__'

/**
 * Put products into the live product list under one of its categories.
 * With `preset` it adds those products; without, it shows a checklist of products not yet in the list.
 */
export function AddToListModal({ open, onClose, businessId, products, listedIds, sections, preset, onSaved }: {
  open: boolean
  onClose: () => void
  businessId: string
  products: PickableProduct[]
  listedIds: Set<string>
  sections: ListSection[]
  preset?: PickableProduct[]
  onSaved: () => void
}) {
  useModalA11y(open, onClose)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [section, setSection] = useState('')
  const [newName, setNewName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    Promise.resolve().then(() => { setQ(''); setPicked(new Set()); setSection(''); setNewName(''); setError(null) })
  }, [open])

  const choices = useMemo(() => {
    const s = q.trim().toLowerCase()
    return products
      .filter(p => !listedIds.has(p.id))
      .filter(p => !s || p.product_name.toLowerCase().includes(s) || (p.salt ?? '').toLowerCase().includes(s))
  }, [products, listedIds, q])

  function toggle(id: string) {
    setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
    setError(null)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const ids = preset ? preset.map(p => p.id) : [...picked]
    if (!ids.length) { setError('Tick at least one product.'); return }
    if (section === NEW && !newName.trim()) { setError('Type a name for the new category.'); return }
    setSaving(true)
    let sectionId: string | null = section && section !== NEW ? section : null
    if (section === NEW) {
      const made = await createSection(businessId, newName, sections.length ? Math.max(...sections.map(s => s.sort_order)) + 1 : 0)
      if (made.error || !made.data) { setSaving(false); setError(made.error ?? 'Couldn’t make the category.'); return }
      sectionId = made.data.id
    }
    const err = await addToList(businessId, ids, sectionId)
    setSaving(false)
    if (err) { setError(err); return }
    toast.success(ids.length === 1 ? `${preset?.[0]?.product_name ?? 'Product'} added to the product list.` : `${ids.length} products added to the product list.`)
    onSaved()
    onClose()
  }

  const single = preset?.length === 1 ? preset[0] : null

  return (
    <FormPopup open={open} onClose={onClose} formId="add-to-list-form" width={preset ? 480 : 620}
      title={single ? 'Add to product list' : 'Add products to the list'}
      subtitle={single ? single.product_name : 'Clients see these in your shared product list'}
      icon={<ListPlus size={20} />} submitLabel={picked.size > 1 ? `Add ${picked.size} products` : 'Add to list'} submittingLabel="Adding…" submitIcon={<ListPlus size={15} />} loading={saving}>
      <form id="add-to-list-form" noValidate onSubmit={submit} className="grid gap-4">
        {!preset && (
          <div className="grid gap-2">
            <div className="relative">
              <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <TextInput type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or salt" aria-label="Search products" style={{ paddingLeft: 32 }} />
            </div>
            <div className="flex items-center justify-between text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>{choices.length ? `${choices.length} not in the list yet` : 'Every product is already in the list'}</span>
              {choices.length > 0 && (
                <button type="button" className="product-link font-semibold" onClick={() => setPicked(prev => prev.size === choices.length ? new Set() : new Set(choices.map(c => c.id)))}>
                  {picked.size === choices.length ? 'Clear all' : 'Tick all shown'}
                </button>
              )}
            </div>
            <ul className="max-h-[300px] overflow-y-auto rounded-xl" style={{ border: '1px solid var(--border-color)' }} aria-label="Products">
              {choices.map(p => {
                const on = picked.has(p.id)
                return (
                  <li key={p.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <label className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5" style={{ background: on ? 'var(--teal-50)' : undefined }}>
                      <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="h-4 w-4 shrink-0 accent-[var(--teal-500)]" />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>{p.product_name}</span>
                        {(p.salt || p.pack_size) && <span className="block text-[12px] truncate" style={{ color: 'var(--text-muted)' }}>{[p.salt, p.pack_size].filter(Boolean).join(', ')}</span>}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category in the list" hint={sections.length ? undefined : 'Make your first category, or leave it under Other products'}>
            <SelectInput value={section} onChange={e => { setSection(e.target.value); setError(null) }}>
              <option value="">Other products</option>
              {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value={NEW}>+ New category…</option>
            </SelectInput>
          </Field>
          {section === NEW && (
            <Field label="New category name" required>
              <TextInput value={newName} onChange={e => { setNewName(e.target.value); setError(null) }} placeholder="e.g. Fever and pain" autoFocus maxLength={60} />
            </Field>
          )}
        </div>

        {error && <p role="alert" className="rounded-lg px-3 py-2 text-[13px]" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{error}</p>}
      </form>
    </FormPopup>
  )
}

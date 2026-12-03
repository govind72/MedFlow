'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, ExternalLink, ListPlus, Loader2, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Card, Toggle, EmptyRow } from '@/components/settings/ui'
import { TextInput, TextArea, SelectInput } from '@/components/ui/form-popup'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { AddToListModal, type PickableProduct } from '@/components/catalogue/AddToListModal'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import {
  type Catalogue, type ListField, type ListItem, type ListSection, LIST_FIELDS,
  addToList, createSection, fetchItems, fetchOrCreateCatalogue, fetchSections, listError, removeFromList, shareUrl,
} from '@/lib/catalogue'

type Look = Pick<Catalogue, 'title' | 'intro' | 'contact_phone' | 'show_whatsapp' | 'columns' | 'details'>
const lookOf = (c: Catalogue): Look => ({ title: c.title, intro: c.intro, contact_phone: c.contact_phone, show_whatsapp: c.show_whatsapp, columns: c.columns, details: c.details })

/** Customisation › Product list: the share link, how the table looks, its categories and which products are in it. */
export function CatalogueSettings() {
  const { businessId } = useBusinessContext()
  const [cat, setCat] = useState<Catalogue | null>(null)
  const [look, setLook] = useState<Look | null>(null)
  const [sections, setSections] = useState<ListSection[]>([])
  const [items, setItems] = useState<ListItem[]>([])
  const [products, setProducts] = useState<PickableProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingLook, setSavingLook] = useState(false)
  const [newSection, setNewSection] = useState('')
  const [adding, setAdding] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [deleting, setDeleting] = useState<ListSection | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [c, s, i, p] = await Promise.all([
      fetchOrCreateCatalogue(businessId, true),
      fetchSections(businessId),
      fetchItems(businessId),
      createClient().from('products').select('id, product_name, salt, pack_size').eq('business_id', businessId).eq('is_active', true).order('product_name'),
    ])
    setError(c.error ?? s.error ?? i.error)
    if (c.data) { setCat(c.data); setLook(prev => prev ?? lookOf(c.data!)) }
    setSections(s.data)
    setItems(i.data)
    setProducts((p.data ?? []) as PickableProduct[])
    setLoading(false)
  }, [businessId])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  const listedIds = useMemo(() => new Set(items.map(i => i.product_id)), [items])
  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products])
  const dirty = !!cat && !!look && JSON.stringify(lookOf(cat)) !== JSON.stringify(look)

  async function patchCatalogue(patch: Partial<Catalogue>): Promise<Catalogue | null> {
    const { data, error: err } = await createClient().from('catalogues').update({ ...patch, updated_at: new Date().toISOString() }).eq('business_id', businessId).select('*').single()
    if (err) { toast.error(listError(err.message)); return null }
    setCat(data as Catalogue)
    return data as Catalogue
  }

  async function setLive(v: boolean) {
    if (await patchCatalogue({ is_live: v })) toast.success(v ? 'Your product list is live. Share the link with clients.' : 'Product list switched off. The link shows nothing now.')
  }

  async function saveLook() {
    if (!look) return
    if (!look.title.trim()) { toast.error('Give the list a title.'); return }
    setSavingLook(true)
    const saved = await patchCatalogue({ ...look, title: look.title.trim(), intro: look.intro?.trim() || null, contact_phone: look.contact_phone?.trim() || null })
    setSavingLook(false)
    if (saved) { toast.success('Product list saved.'); setLook(lookOf(saved)) }
  }

  async function resetLink() {
    setBusy(true)
    const ok = await patchCatalogue({ share_token: crypto.randomUUID().replaceAll('-', '') })
    setBusy(false)
    if (ok) { toast.success('New link made. The old link no longer works.'); setResetOpen(false) }
  }

  function copyLink() {
    if (!cat) return
    navigator.clipboard.writeText(shareUrl(cat.share_token)).then(() => toast.success('Link copied.'), () => toast.error('Couldn’t copy. Select the link and copy it.'))
  }

  // Columns: the table shows them in this order.
  function toggleField(list: 'columns' | 'details', key: ListField) {
    setLook(l => l && ({ ...l, [list]: l[list].includes(key) ? l[list].filter(k => k !== key) : [...l[list], key] }))
  }
  function moveColumn(key: ListField, by: -1 | 1) {
    setLook(l => {
      if (!l) return l
      const cols = [...l.columns]
      const i = cols.indexOf(key)
      const j = i + by
      if (i < 0 || j < 0 || j >= cols.length) return l
      ;[cols[i], cols[j]] = [cols[j], cols[i]]
      return { ...l, columns: cols }
    })
  }

  async function addSection(e: React.FormEvent) {
    e.preventDefault()
    if (!newSection.trim()) return
    const { error: err } = await createSection(businessId, newSection, sections.length ? Math.max(...sections.map(s => s.sort_order)) + 1 : 0)
    if (err) { toast.error(err); return }
    setNewSection('')
    load()
  }

  async function renameSection(s: ListSection, name: string) {
    if (!name.trim() || name.trim() === s.name) return
    const { error: err } = await createClient().from('catalogue_sections').update({ name: name.trim() }).eq('id', s.id)
    if (err) { toast.error(listError(err.message)); load(); return }
    toast.success('Category renamed.')
    load()
  }

  async function moveSection(i: number, by: -1 | 1) {
    const j = i + by
    if (j < 0 || j >= sections.length) return
    const next = [...sections]
    ;[next[i], next[j]] = [next[j], next[i]]
    setSections(next)
    const sb = createClient()
    const results = await Promise.all(next.map((s, k) => sb.from('catalogue_sections').update({ sort_order: k }).eq('id', s.id)))
    const failed = results.find(r => r.error)
    if (failed?.error) toast.error(listError(failed.error.message))
    load()
  }

  async function deleteSection() {
    if (!deleting) return
    setBusy(true)
    const { error: err } = await createClient().from('catalogue_sections').delete().eq('id', deleting.id)
    setBusy(false)
    if (err) { toast.error(listError(err.message)); return }
    toast.success(`${deleting.name} removed. Its products are now under Other products.`)
    setDeleting(null)
    load()
  }

  async function moveItem(productId: string, sectionId: string) {
    const err = await addToList(businessId, [productId], sectionId || null)
    if (err) { toast.error(err); return }
    load()
  }

  async function removeItem(productId: string) {
    const err = await removeFromList([productId])
    if (err) { toast.error(err); return }
    toast.success(`${productById.get(productId)?.product_name ?? 'Product'} removed from the list.`)
    load()
  }

  if (loading) return <div className="grid gap-4">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-2xl" style={{ height: 160 }} />)}</div>
  if (!cat || !look) {
    return <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>{error ?? 'The product list couldn’t be loaded.'}</p>
  }

  const url = shareUrl(cat.share_token)
  const groups: { id: string; name: string; items: ListItem[] }[] = [
    ...sections.map(s => ({ id: s.id, name: s.name, items: items.filter(i => i.section_id === s.id) })),
    { id: '', name: 'Other products', items: items.filter(i => !i.section_id || !sections.some(s => s.id === i.section_id)) },
  ].filter(g => g.id || g.items.length)
  const ordered: ListField[] = [...look.columns, ...LIST_FIELDS.map(f => f.key).filter(k => !look.columns.includes(k))]
  const labelOf = (k: ListField) => LIST_FIELDS.find(f => f.key === k)?.label ?? k
  const miniBtn = { width: 30, height: 30 }

  return (
    <div className="grid gap-5">
      {/* 1. Link */}
      <Card title="Share with clients" description="Clients open this link on any phone or computer. They don’t need to log in, and they never see your cost price or margin.">
        <div className="grid gap-4 px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <Toggle checked={cat.is_live} onChange={setLive} label="Product list is live" />
            <span className="text-[14px] font-semibold" style={{ color: cat.is_live ? 'var(--success-text)' : 'var(--text-secondary)' }}>
              {cat.is_live ? 'Live: anyone with the link can see the list' : 'Off: the link shows nothing until you switch it on'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="list-link" className="sr-only">Share link</label>
            <input id="list-link" readOnly value={url} onFocus={e => e.currentTarget.select()} className="form-input font-mono text-[13px] flex-1 min-w-[240px]" style={{ height: 40 }} />
            <button type="button" className="btn-primary" onClick={copyLink}><Copy size={15} aria-hidden="true" />Copy link</button>
            <a href={url} target="_blank" rel="noopener noreferrer" className="btn-outline"><ExternalLink size={15} aria-hidden="true" />Open</a>
            <a href={`https://wa.me/?text=${encodeURIComponent(`${look.title}: ${url}`)}`} target="_blank" rel="noopener noreferrer" className="btn-outline">Send on WhatsApp</a>
            <button type="button" className="btn-outline" onClick={() => setResetOpen(true)}><RefreshCw size={15} aria-hidden="true" />New link</button>
          </div>
          <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{items.length} {items.length === 1 ? 'product' : 'products'} in the list. Inactive products are hidden from clients automatically.</p>
        </div>
      </Card>

      {/* 2. Look */}
      <Card title="How the list looks" description="Title, contact and which details clients see in the table and when they open a product."
        action={<button type="button" className="btn-primary" onClick={saveLook} disabled={!dirty || savingLook}>{savingLook ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}Save</button>}>
        <div className="grid gap-5 px-5 py-4">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="grid gap-1.5">
              <span className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>Title</span>
              <TextInput value={look.title} onChange={e => setLook({ ...look, title: e.target.value })} maxLength={80} placeholder="e.g. Product list, December 2026" />
            </label>
            <label className="grid gap-1.5">
              <span className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>Contact mobile for orders</span>
              <TextInput value={look.contact_phone ?? ''} onChange={e => setLook({ ...look, contact_phone: e.target.value })} inputMode="tel" placeholder="Leave empty to use your business mobile" />
            </label>
            <label className="grid gap-1.5 md:col-span-2">
              <span className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>Note for clients</span>
              <TextArea rows={2} value={look.intro ?? ''} onChange={e => setLook({ ...look, intro: e.target.value })} maxLength={400} placeholder="e.g. Rates are before GST. Call or WhatsApp to order." />
            </label>
            <div className="flex items-center gap-3 md:col-span-2">
              <Toggle checked={look.show_whatsapp} onChange={v => setLook({ ...look, show_whatsapp: v })} label="Show an Order on WhatsApp button" />
              <span className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>Show an “Order on WhatsApp” button on each product</span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border-color)' }}>
            <table className="w-full border-collapse" style={{ minWidth: 520 }}>
              <caption className="sr-only">Details clients can see</caption>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
                  <th scope="col" className="micro-label px-4 py-2.5 text-left">Detail</th>
                  <th scope="col" className="micro-label px-3 py-2.5 text-center">In table</th>
                  <th scope="col" className="micro-label px-3 py-2.5 text-center">When opened</th>
                  <th scope="col" className="micro-label px-4 py-2.5 text-right">Column order</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <th scope="row" className="px-4 py-2 text-left text-[13.5px] font-medium">Product name <span className="font-normal" style={{ color: 'var(--text-muted)' }}>(always shown, opens the details)</span></th>
                  <td /><td /><td />
                </tr>
                {ordered.map(k => {
                  const ci = look.columns.indexOf(k)
                  return (
                    <tr key={k} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <th scope="row" className="px-4 py-2 text-left text-[13.5px] font-medium">{labelOf(k)}</th>
                      <td className="px-3 py-2 text-center">
                        <input type="checkbox" className="h-4 w-4 accent-[var(--teal-500)]" checked={ci >= 0} onChange={() => toggleField('columns', k)} aria-label={`Show ${labelOf(k)} in the table`} />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <input type="checkbox" className="h-4 w-4 accent-[var(--teal-500)]" checked={look.details.includes(k)} onChange={() => toggleField('details', k)} aria-label={`Show ${labelOf(k)} when a product is opened`} />
                      </td>
                      <td className="px-4 py-2">
                        {ci >= 0 && (
                          <div className="flex justify-end gap-1">
                            <button type="button" className="row-icon-btn" style={miniBtn} disabled={ci === 0} onClick={() => moveColumn(k, -1)} aria-label={`Move ${labelOf(k)} left`}><ArrowUp size={14} aria-hidden="true" /></button>
                            <button type="button" className="row-icon-btn" style={miniBtn} disabled={ci === look.columns.length - 1} onClick={() => moveColumn(k, 1)} aria-label={`Move ${labelOf(k)} right`}><ArrowDown size={14} aria-hidden="true" /></button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {dirty && <p className="text-[12.5px] font-medium" style={{ color: 'var(--warning-text)' }}>You have unsaved changes. Press Save to update the list clients see.</p>}
        </div>
      </Card>

      {/* 3. Categories */}
      <Card title="Categories in the list" description="Your own groups for the client’s table, separate from medicine categories. Clients see them in this order.">
        <form onSubmit={addSection} className="flex flex-wrap gap-2 px-5 py-4" style={{ borderBottom: '1px solid var(--border-color)' }}>
          <label htmlFor="new-list-section" className="sr-only">New category name</label>
          <TextInput id="new-list-section" value={newSection} onChange={e => setNewSection(e.target.value)} placeholder="e.g. Antibiotics, Fever and pain, New arrivals" maxLength={60} className="flex-1 min-w-[220px]" />
          <button type="submit" className="btn-primary" disabled={!newSection.trim()}><Plus size={15} aria-hidden="true" />Add category</button>
        </form>
        {sections.length === 0 ? <EmptyRow>No categories yet. Products show under “Other products” until you add some.</EmptyRow> : (
          <ul>
            {sections.map((s, i) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <span className="w-6 text-right text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }} aria-hidden="true">{i + 1}</span>
                <label htmlFor={`sec-${s.id}`} className="sr-only">Category name</label>
                <TextInput id={`sec-${s.id}`} key={s.name} defaultValue={s.name} maxLength={60} className="flex-1 min-w-[180px]" style={{ height: 36 }}
                  onBlur={e => renameSection(s, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
                <span className="text-[12.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{items.filter(it => it.section_id === s.id).length} products</span>
                <button type="button" className="row-icon-btn" style={miniBtn} disabled={i === 0} onClick={() => moveSection(i, -1)} aria-label={`Move ${s.name} up`}><ArrowUp size={14} aria-hidden="true" /></button>
                <button type="button" className="row-icon-btn" style={miniBtn} disabled={i === sections.length - 1} onClick={() => moveSection(i, 1)} aria-label={`Move ${s.name} down`}><ArrowDown size={14} aria-hidden="true" /></button>
                <button type="button" className="row-icon-btn row-icon-btn--danger" style={miniBtn} onClick={() => setDeleting(s)} aria-label={`Remove category ${s.name}`}><Trash2 size={14} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* 4. Products */}
      <Card title={`Products in the list (${items.length})`} description="Add products here or with the list button on the Products page. Change a product’s category or take it out at any time."
        action={<button type="button" className="btn-primary" onClick={() => setAdding(true)}><ListPlus size={15} aria-hidden="true" />Add products</button>}>
        {items.length === 0 ? <EmptyRow>No products in the list yet. Press Add products to choose some.</EmptyRow> : groups.map(g => (
          <div key={g.id || 'other'}>
            <h3 className="px-5 py-2 text-[12.5px] font-bold" style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-color)' }}>
              {g.name} <span className="font-medium" style={{ color: 'var(--text-muted)' }}>{g.items.length}</span>
            </h3>
            {g.items.length === 0 ? <p className="px-5 py-2.5 text-[13px]" style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)' }}>Nothing here yet.</p> : (
              <ul>
                {g.items.map(it => {
                  const p = productById.get(it.product_id)
                  return (
                    <li key={it.id} className="flex flex-wrap items-center gap-3 px-5 py-2" style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <div className="flex-1 min-w-[200px]">
                        <div className="text-[14px] font-medium" style={{ color: p ? 'var(--text-primary)' : 'var(--text-muted)' }}>{p?.product_name ?? 'Inactive product (hidden from clients)'}</div>
                        {p && (p.salt || p.pack_size) && <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{[p.salt, p.pack_size].filter(Boolean).join(', ')}</div>}
                      </div>
                      <label htmlFor={`item-sec-${it.id}`} className="sr-only">Category for {p?.product_name ?? 'product'}</label>
                      <SelectInput id={`item-sec-${it.id}`} value={it.section_id && sections.some(s => s.id === it.section_id) ? it.section_id : ''} onChange={e => moveItem(it.product_id, e.target.value)} style={{ width: 'auto', minWidth: 170, height: 36 }}>
                        <option value="">Other products</option>
                        {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </SelectInput>
                      <button type="button" className="row-icon-btn row-icon-btn--danger" style={{ width: 34, height: 34 }} onClick={() => removeItem(it.product_id)} aria-label={`Take ${p?.product_name ?? 'product'} out of the list`} title="Take out of the list">
                        <X size={15} aria-hidden="true" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        ))}
      </Card>

      <AddToListModal open={adding} onClose={() => setAdding(false)} businessId={businessId} products={products} listedIds={listedIds} sections={sections} onSaved={load} />
      <ConfirmDialog open={resetOpen} onClose={() => setResetOpen(false)} onConfirm={resetLink} loading={busy} icon={<RefreshCw size={20} />}
        title="Make a new link?" description="The current link stops working straight away. Send the new link to clients who should still see the list."
        confirmLabel="Make New Link" busyLabel="Making…" />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={deleteSection} loading={busy} icon={<Trash2 size={20} />}
        title={`Remove ${deleting?.name ?? 'category'}?`} description="Its products stay in the list and move to Other products."
        confirmLabel="Remove Category" busyLabel="Removing…" />
    </div>
  )
}

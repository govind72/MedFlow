'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { Trash2, Tag, Pencil, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import type { CustomerSpecialPrice, Product } from '@/lib/types/database'
import { formatCurrency, formatNumber } from '@/lib/utils/format'
import { CategoryBadge } from '@/components/products/CategoryBadge'
import { EmptyState } from '@/components/shared/EmptyState'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { AssignSpecialPriceModal, type SpecialPriceFormData } from './AssignSpecialPriceModal'

type Row = CustomerSpecialPrice & { product: Pick<Product, 'id' | 'product_name' | 'salt' | 'mrp' | 'selling_price' | 'category' | 'moq'> | null }

interface MedicinePricesTabProps {
  customerId: string
  businessId: string
  customerName?: string
  onCount?: (n: number) => void
}

export function MedicinePricesTab({ customerId, businessId, customerName, onCount }: MedicinePricesTabProps) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Row | null>(null)
  const [removing, setRemoving] = useState<Row | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data } = await createClient()
      .from('customer_special_prices')
      .select('*, product:products(id, product_name, salt, mrp, selling_price, category, moq)')
      .eq('customer_id', customerId)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
    const list = (data ?? []) as Row[]
    setRows(list)
    setLoading(false)
    onCount?.(list.length)
  }, [customerId, businessId, onCount])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  async function handleSave(data: SpecialPriceFormData) {
    setSaving(true)
    const supabase = createClient()
    const { error } = editing
      ? await supabase.from('customer_special_prices').update({ special_price: data.special_price, moq: data.moq }).eq('id', editing.id)
      : await supabase.from('customer_special_prices').insert({ business_id: businessId, customer_id: customerId, ...data })
    setSaving(false)
    if (error) { toast.error(error.message || 'Failed to save special price'); return }
    toast.success(editing ? 'Special price updated.' : 'Special price set.')
    setModalOpen(false)
    setEditing(null)
    await load()
  }

  async function handleRemove() {
    if (!removing) return
    setSaving(true)
    const { error } = await createClient().from('customer_special_prices').delete().eq('id', removing.id)
    setSaving(false)
    if (error) { toast.error(error.message || 'Failed to remove special price'); return }
    toast.success('Special price removed.')
    setRemoving(null)
    const next = rows.filter((r) => r.id !== removing.id)
    setRows(next)
    onCount?.(next.length)
  }

  const existingProductIds = useMemo(() => rows.map((r) => r.product_id), [rows])
  const editingValue = useMemo(
    () => (editing?.product ? { product: editing.product, special_price: editing.special_price, moq: editing.moq } : null),
    [editing]
  )
  const addButton = (
    <button id="assign-special-price-btn" type="button" className="btn-primary" onClick={() => { setEditing(null); setModalOpen(true) }}>
      <Plus size={16} aria-hidden="true" />Set Special Price
    </button>
  )

  return (
    <div>
      {loading ? (
        <div className="grid gap-2 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState icon={Tag} title="No special prices" description="This customer pays your normal selling price for every medicine. Set a special rate for medicines they buy often." action={addButton} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
            <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>These rates replace the normal selling price when you bill this customer.</p>
            {addButton}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse" style={{ minWidth: 720 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', borderTop: '1px solid var(--border-color)' }}>
                  <th scope="col" className="micro-label pl-5 pr-4 py-2.5 text-left">Medicine</th>
                  <th scope="col" className="micro-label px-4 py-2.5 text-right">Normal price</th>
                  <th scope="col" className="micro-label px-4 py-2.5 text-right">Their price</th>
                  <th scope="col" className="micro-label px-4 py-2.5 text-right">Min. order</th>
                  <th scope="col" className="pl-4 pr-5 py-2.5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const p = r.product
                  const normal = p?.selling_price ?? 0
                  const diff = normal > 0 ? Math.round(((r.special_price - normal) / normal) * 1000) / 10 : 0
                  return (
                    <tr key={r.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td className="pl-5 pr-4 py-3" style={{ maxWidth: 340 }}>
                        <div className="flex items-center gap-2.5 min-w-0">
                          {p && <CategoryBadge category={p.category} />}
                          <div className="min-w-0">
                            {p ? (
                              <Link href={`/products/${p.id}`} className="product-link block truncate text-[14px] font-semibold">{p.product_name}</Link>
                            ) : (
                              <span className="text-[14px]" style={{ color: 'var(--text-muted)' }}>Medicine removed</span>
                            )}
                            {p?.salt && <p className="truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>{p.salt}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <p className="text-[13.5px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>{p ? formatCurrency(normal) : '—'}</p>
                        {p && <p className="text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>MRP {formatCurrency(p.mrp)}</p>}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <p className="text-[14px] font-semibold tabular-nums" style={{ color: 'var(--teal-500)' }}>{formatCurrency(r.special_price)}</p>
                        {diff !== 0 && (
                          <p className="text-[12px] font-medium tabular-nums" style={{ color: diff < 0 ? 'var(--success-text)' : 'var(--warning-text)' }}>
                            {diff < 0 ? `${Math.abs(diff)}% below normal` : `${diff}% above normal`}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-[13.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {formatNumber(r.moq)} {r.moq === 1 ? 'unit' : 'units'}
                      </td>
                      <td className="pl-4 pr-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {p && (
                            <button type="button" className="row-icon-btn" onClick={() => { setEditing(r); setModalOpen(true) }}
                              aria-label={`Change special price for ${p.product_name}`} title="Change price">
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                          )}
                          <button type="button" className="row-icon-btn row-icon-btn--danger" onClick={() => setRemoving(r)}
                            aria-label={`Remove special price for ${p?.product_name ?? 'this medicine'}`} title="Remove special price">
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <AssignSpecialPriceModal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditing(null) }}
        onSave={handleSave}
        existingProductIds={existingProductIds}
        loading={saving}
        customerName={customerName}
        editing={editingValue}
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={handleRemove}
        loading={saving}
        icon={<Trash2 size={20} />}
        title="Remove special price?"
        description={<>{customerName ?? 'This customer'} will pay the normal selling price for <strong style={{ color: 'var(--text-primary)' }}>{removing?.product?.product_name ?? 'this medicine'}</strong> on new orders. Past bills don&apos;t change.</>}
        confirmLabel="Remove Price"
        busyLabel="Removing…"
      />
    </div>
  )
}

'use client'

import { useState, useEffect, useMemo } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Tag, Search, Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { Product } from '@/lib/types/database'
import { formatCurrency } from '@/lib/utils/format'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { CategoryBadge } from '@/components/products/CategoryBadge'
import { useModalA11y } from '@/hooks/useModalA11y'
import { FormPopup, Field, TextInput } from '@/components/ui/form-popup'

const SpecialPriceSchema = z.object({
  product_id: z.string().uuid('Pick a medicine from the list.'),
  special_price: z.number({ error: 'Enter the price in ₹.' }).gt(0, 'Enter a price above ₹0.'),
  moq: z.number({ error: 'Enter a quantity.' }).int('Use a whole number.').min(1, 'Minimum order is at least 1.'),
})

export type SpecialPriceFormData = z.infer<typeof SpecialPriceSchema>

type PickProduct = Pick<Product, 'id' | 'product_name' | 'salt' | 'mrp' | 'selling_price' | 'category' | 'moq'>

/** A price being edited: its medicine is fixed. */
export interface EditingSpecialPrice {
  product: PickProduct
  special_price: number
  moq: number
}

interface AssignSpecialPriceModalProps {
  open: boolean
  onClose: () => void
  onSave: (data: SpecialPriceFormData) => Promise<void>
  /** Medicines that already have a special price (hidden from the picker). */
  existingProductIds: string[]
  loading: boolean
  editing?: EditingSpecialPrice | null
  customerName?: string
}

export function AssignSpecialPriceModal({ open, onClose, onSave, existingProductIds, loading, editing, customerName }: AssignSpecialPriceModalProps) {
  useModalA11y(open, onClose)
  const { businessId } = useBusinessContext()
  const [products, setProducts] = useState<PickProduct[]>([])
  const [loadingProducts, setLoadingProducts] = useState(false)
  const [query, setQuery] = useState('')

  const { register, handleSubmit, setValue, reset, control, formState: { errors } } = useForm<SpecialPriceFormData>({
    resolver: zodResolver(SpecialPriceSchema),
    defaultValues: { product_id: '', special_price: undefined as unknown as number, moq: 1 },
  })
  const [productId, price] = useWatch({ control, name: ['product_id', 'special_price'] })

  useEffect(() => {
    if (!open) return
    let cancelled = false
    async function prepare() {
      await Promise.resolve()
      if (cancelled) return
      setQuery('')
      if (editing) {
        reset({ product_id: editing.product.id, special_price: editing.special_price, moq: editing.moq })
        setProducts([editing.product])
        return
      }
      reset({ product_id: '', special_price: undefined as unknown as number, moq: 1 })
      setLoadingProducts(true)
      const { data } = await createClient()
        .from('products')
        .select('id, product_name, salt, mrp, selling_price, category, moq')
        .eq('business_id', businessId)
        .eq('is_active', true)
        .order('product_name')
      if (cancelled) return
      setProducts(((data ?? []) as PickProduct[]).filter((p) => !existingProductIds.includes(p.id)))
      setLoadingProducts(false)
    }
    prepare()
    return () => { cancelled = true }
  }, [open, editing, existingProductIds, reset, businessId])

  const selected = products.find((p) => p.id === productId) ?? null
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q ? products.filter((p) => p.product_name.toLowerCase().includes(q) || (p.salt ?? '').toLowerCase().includes(q)) : products
    return list.slice(0, 50)
  }, [products, query])

  function pick(p: PickProduct) {
    setValue('product_id', p.id, { shouldValidate: true })
    setValue('moq', p.moq || 1)
  }

  const diffPct = selected && price > 0 && selected.selling_price > 0
    ? Math.round(((price - selected.selling_price) / selected.selling_price) * 1000) / 10
    : null

  return (
    <FormPopup
      open={open}
      onClose={onClose}
      title={editing ? 'Change special price' : 'Set a special price'}
      subtitle={customerName ? `${customerName} will be billed this rate instead of the normal selling price` : undefined}
      icon={<Tag size={20} aria-hidden="true" />}
      width={620}
      formId="special-price-form"
      submitLabel={editing ? 'Save Price' : 'Set Price'}
      loading={loading}
    >
      <form id="special-price-form" noValidate onSubmit={handleSubmit(onSave)} className="grid gap-5">
        <input type="hidden" {...register('product_id')} />

        {!editing && (
          <div>
            <label htmlFor="sp-product-search" className="block mb-1 text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Medicine <span style={{ color: 'var(--danger)' }}>*</span>
            </label>
            <div className="relative">
              <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--teal-500)' }} />
              <input id="sp-product-search" type="search" className="form-input" style={{ paddingLeft: 34 }} placeholder="Search by name or salt, e.g. Paracetamol"
                value={query} onChange={(e) => setQuery(e.target.value)} aria-controls="sp-product-list" autoComplete="off" />
            </div>
            <div id="sp-product-list" role="listbox" aria-label="Medicines" className="mt-2 max-h-56 overflow-y-auto rounded-xl" style={{ border: `1px solid ${errors.product_id ? 'var(--danger)' : 'var(--border-color)'}` }}>
              {loadingProducts ? (
                <div className="grid gap-1.5 p-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton rounded-lg" style={{ height: 40 }} />)}</div>
              ) : matches.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  {products.length === 0 ? 'Every medicine already has a special price for this customer.' : 'No medicine matches that search.'}
                </p>
              ) : (
                matches.map((p) => {
                  const on = p.id === productId
                  return (
                    <button key={p.id} type="button" role="option" aria-selected={on} onClick={() => pick(p)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{ background: on ? 'var(--teal-50)' : undefined, borderBottom: '1px solid var(--border-color)' }}>
                      <CategoryBadge category={p.category} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>{p.product_name}</span>
                        {p.salt && <span className="block truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>{p.salt}</span>}
                      </span>
                      <span className="text-[13px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>{formatCurrency(p.selling_price)}</span>
                      <span className="w-4" aria-hidden="true">{on && <Check size={16} style={{ color: 'var(--teal-500)' }} />}</span>
                    </button>
                  )
                })
              )}
            </div>
            {errors.product_id && <span role="alert" className="block mt-1 text-[12px]" style={{ color: 'var(--danger)' }}>{errors.product_id.message}</span>}
          </div>
        )}

        {selected && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl px-4 py-3" style={{ background: 'var(--bg-subtle)' }}>
            <CategoryBadge category={selected.category} />
            <span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>{selected.product_name}</span>
            <span className="text-[13px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              Normal price {formatCurrency(selected.selling_price)} · MRP {formatCurrency(selected.mrp)}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field
            label="Special price per unit (₹)"
            required
            error={errors.special_price?.message}
            hint={diffPct != null && diffPct !== 0 ? (
              <span style={{ color: diffPct < 0 ? 'var(--success-text)' : 'var(--warning-text)' }}>
                {diffPct < 0 ? `${Math.abs(diffPct)}% below` : `${diffPct}% above`} the normal price
              </span>
            ) : undefined}
          >
            <TextInput type="number" inputMode="decimal" min={0} step={0.01} placeholder="e.g. 42.50" hasError={!!errors.special_price}
              {...register('special_price', { valueAsNumber: true })} />
          </Field>
          <Field label="Minimum order quantity" required error={errors.moq?.message} hint={selected ? `Normal minimum: ${selected.moq || 1}` : undefined}>
            <TextInput type="number" inputMode="numeric" min={1} step={1} placeholder="e.g. 10" hasError={!!errors.moq}
              {...register('moq', { valueAsNumber: true })} />
          </Field>
        </div>
      </form>
    </FormPopup>
  )
}

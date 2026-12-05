'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useListHref } from '@/hooks/useUrlState'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ClipboardList, Pencil, Trash2, ListPlus, ListChecks } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useLookups } from '@/contexts/LookupsContext'
import type { Product } from '@/lib/types/database'
import { formatCurrency, formatDateLong } from '@/lib/utils/format'
import { CategoryBadge } from '@/components/products/CategoryBadge'
import { marginOf, units } from '@/components/products/ProductTable'
import { AddEditProductModal, productPayload, type ProductFormData } from '@/components/products/AddEditProductModal'
import { DeleteProductDialog } from '@/components/products/DeleteProductDialog'
import { ProductGallery } from '@/components/products/detail/ProductGallery'
import { SpecialPricesCard, type SpecialPriceRow } from '@/components/products/detail/SpecialPricesCard'
import { AddToListModal } from '@/components/catalogue/AddToListModal'
import { useProductList } from '@/hooks/useProductList'

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'success' | 'warning' | 'danger' }) {
  return (
    <div className="rounded-xl px-4 py-3 min-w-0" style={{ background: 'var(--bg-subtle)' }}>
      <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{label}</p>
      <p className="mt-0.5 text-[18px] font-bold tabular-nums truncate" style={{ color: tone ? `var(--${tone}-text)` : 'var(--text-primary)' }}>{value}</p>
      {sub && <p className="text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>{sub}</p>}
    </div>
  )
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[150px_1fr] sm:gap-4" style={{ borderBottom: '1px solid var(--border-color)' }}>
      <dt className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{label}</dt>
      <dd className="text-[14px] min-w-0 break-words" style={{ color: 'var(--text-primary)' }}>{children ?? <span style={{ color: 'var(--text-muted)' }}>—</span>}</dd>
    </div>
  )
}

export default function ProductProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  // Back to the list with the filters it had when you left it.
  const listHref = useListHref('/products')
  const router = useRouter()
  const { businessId } = useBusinessContext()
  const { getCategory } = useLookups()
  const [product, setProduct] = useState<Product | null>(null)
  const [specials, setSpecials] = useState<SpecialPriceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const productList = useProductList()
  const [listing, setListing] = useState(false)

  const loadProduct = useCallback(async () => {
    const { data, error } = await createClient().from('products').select('*').eq('id', id).eq('business_id', businessId).maybeSingle()
    if (error || !data) return null
    return data as Product
  }, [id, businessId])

  useEffect(() => {
    let cancelled = false
    async function load() {
      const supabase = createClient()
      const [p, sp] = await Promise.all([
        loadProduct(),
        supabase.from('customer_special_prices')
          .select('id, special_price, moq, created_at, customer:customers(id, business_name, city, customer_type, status)')
          .eq('product_id', id).eq('business_id', businessId).order('created_at', { ascending: false }),
      ])
      if (cancelled) return
      if (!p) { toast.error('Product not found'); router.push('/products'); return }
      setProduct(p)
      setSpecials((sp.data ?? []) as unknown as SpecialPriceRow[])
      setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [id, businessId, loadProduct, router])

  async function handleSave(data: ProductFormData) {
    if (!product) return
    setSaving(true)
    const { error } = await createClient().from('products').update(productPayload(data, product)).eq('id', product.id)
    if (error) toast.error(error.message)
    else {
      toast.success('Product updated')
      setEditOpen(false)
      const fresh = await loadProduct()
      if (fresh) setProduct(fresh)
    }
    setSaving(false)
  }

  async function handleDelete() {
    if (!product) return
    setSaving(true)
    const { error } = await createClient().from('products').update({ is_active: false }).eq('id', product.id)
    if (error) { toast.error(error.message); setSaving(false); return }
    toast.success('Product removed from catalog')
    router.push('/products')
  }

  const back = (
    <Link href={listHref} className="inline-flex items-center gap-1.5 text-sm font-medium mb-4 product-back" style={{ color: 'var(--text-secondary)' }}>
      <ArrowLeft size={16} aria-hidden="true" /> Back to Products
    </Link>
  )

  if (loading || !product) {
    return (
      <div>
        {back}
        <div className="rounded-2xl p-6 grid gap-8 md:grid-cols-[minmax(260px,380px)_1fr]" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
          <div className="skeleton rounded-2xl" style={{ aspectRatio: '1 / 1' }} />
          <div className="grid gap-3 content-start">
            <div className="skeleton rounded" style={{ width: 80, height: 20 }} />
            <div className="skeleton rounded" style={{ width: '60%', height: 30 }} />
            <div className="skeleton rounded" style={{ width: '40%', height: 16 }} />
            <div className="skeleton rounded-xl mt-4" style={{ height: 90 }} />
          </div>
        </div>
      </div>
    )
  }

  const m = marginOf(product)
  const cat = getCategory(product.category)
  const gst = product.gst_pct != null ? Number(product.gst_pct) : null

  return (
    <div>
      {back}

      {/* Photos and the essentials */}
      <section className="rounded-2xl p-5 sm:p-6 grid gap-6 md:gap-8 md:grid-cols-[minmax(240px,380px)_1fr]" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
        <ProductGallery productId={product.id} productName={product.product_name} category={product.category} />

        <div className="min-w-0 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CategoryBadge category={product.category} />
                {cat.subtitle && <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{cat.subtitle}</span>}
              </div>
              <h1 className="mt-2 text-2xl font-bold tracking-tight break-words" style={{ color: 'var(--text-primary)' }}>{product.product_name}</h1>
              {product.salt && <p className="mt-1 text-[15px]" style={{ color: 'var(--text-secondary)' }}>{product.salt}</p>}
              <p className="mt-1 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                {[product.manufacturer, product.company && product.company !== product.manufacturer ? product.company : null, product.pack_size].filter(Boolean).join(' · ') || '—'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {productList.enabled && (productList.listedIds.has(product.id) ? (
                <button type="button" className="btn-outline" onClick={() => productList.remove(product)} aria-label={`In the product list under ${productList.sectionName(product.id)}. Take it out`}
                  title="Take out of the product list" style={{ color: 'var(--teal-500)', borderColor: 'var(--teal-500)' }}>
                  <ListChecks size={16} aria-hidden="true" />In product list
                </button>
              ) : (
                <button type="button" className="btn-outline" onClick={() => setListing(true)}><ListPlus size={16} aria-hidden="true" />Add to product list</button>
              ))}
              <button type="button" className="btn-outline" onClick={() => setEditOpen(true)}><Pencil size={16} aria-hidden="true" />Edit Product</button>
              <button type="button" className="row-icon-btn row-icon-btn--danger" style={{ width: 40, height: 40, border: '1px solid var(--border-color)' }}
                onClick={() => setDeleteOpen(true)} aria-label={`Delete ${product.product_name}`} title="Delete product">
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Price */}
          <div className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[34px] font-bold leading-none tabular-nums" style={{ color: 'var(--text-primary)' }}>{formatCurrency(product.selling_price)}</span>
            <span className="text-[15px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              MRP <span style={{ textDecoration: product.discount_pct > 0 ? 'line-through' : 'none' }}>{formatCurrency(product.mrp)}</span>
            </span>
            {product.discount_pct > 0 && (
              <span className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>{Math.round(product.discount_pct)}% off MRP</span>
            )}
          </div>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-muted)' }}>Selling price per unit{gst != null ? `, GST ${gst}% extra` : ''}</p>

          <div className="mt-5 grid gap-2.5 grid-cols-2 lg:grid-cols-4">
            <Stat label="Cost price" value={formatCurrency(product.cost_price)} />
            <Stat label="Margin per unit" value={formatCurrency(m.amount)} sub={`${m.pct}% of selling price`} tone={m.tone} />
            <Stat label="Min. order qty" value={units(product.moq)} />
            <Stat label="Low-stock alert at" value={units(product.min_stock)} />
          </div>

          {product.description && (
            <div className="mt-5 rounded-xl px-4 py-3 flex gap-2.5" style={{ background: 'var(--teal-50)' }}>
              <ClipboardList size={16} aria-hidden="true" className="shrink-0 mt-0.5" style={{ color: 'var(--teal-500)' }} />
              <p className="text-[14px] whitespace-pre-line" style={{ color: 'var(--text-primary)' }}>{product.description}</p>
            </div>
          )}
        </div>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] items-start">
        <section className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }} aria-labelledby="details-title">
          <header className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
            <ClipboardList size={14} aria-hidden="true" style={{ color: 'var(--teal-500)' }} />
            <h2 id="details-title" className="text-[13px] font-bold uppercase" style={{ letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>Product details</h2>
          </header>
          <dl className="px-5 pb-2 [&>div:last-child]:border-b-0">
            <DetailRow label="Salt / ingredient">{product.salt || null}</DetailRow>
            <DetailRow label="Category">{cat.label}{cat.subtitle ? ` (${cat.subtitle})` : ''}</DetailRow>
            <DetailRow label="Manufacturer">{product.manufacturer || null}</DetailRow>
            <DetailRow label="Company">{product.company || null}</DetailRow>
            <DetailRow label="Pack size">{product.pack_size || null}</DetailRow>
            <DetailRow label="HSN code">{product.hsn_code ? <span className="font-mono">{product.hsn_code}</span> : null}</DetailRow>
            <DetailRow label="GST">{gst != null ? `${gst}%` : null}</DetailRow>
            <DetailRow label="MRP">{formatCurrency(product.mrp)}</DetailRow>
            <DetailRow label="Added on">{formatDateLong(product.created_at)}</DetailRow>
            <DetailRow label="Last updated">{formatDateLong(product.updated_at)}</DetailRow>
          </dl>
        </section>

        <SpecialPricesCard rows={specials} sellingPrice={product.selling_price} loading={false} />
      </div>

      <AddEditProductModal open={editOpen} onClose={() => setEditOpen(false)} onSave={handleSave} product={product} loading={saving} />
      {productList.enabled && (
        <AddToListModal open={listing} onClose={() => setListing(false)} businessId={productList.businessId} products={[]} listedIds={productList.listedIds}
          sections={productList.sections} preset={[product]} onSaved={productList.refresh} />
      )}
      <DeleteProductDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={handleDelete} productName={product.product_name} loading={saving} />
    </div>
  )
}

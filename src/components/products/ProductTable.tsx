'use client'

import Link from 'next/link'
import { PackageSearch, Pencil, Trash2, ListPlus, ListChecks } from 'lucide-react'
import type { Product } from '@/lib/types/database'
import { formatCurrency, formatNumber } from '@/lib/utils/format'
import { CategoryBadge } from './CategoryBadge'
import { ProductThumb } from './ProductThumb'

interface ProductTableProps {
  products: Product[]
  loading: boolean
  /** product_id -> signed thumbnail link */
  thumbs?: Record<string, string>
  onEdit: (product: Product) => void
  onDelete: (product: Product) => void
  /** Products in the shared product list; with onToggleList, each row gets an add / remove button. */
  listedIds?: Set<string>
  onToggleList?: (product: Product) => void
  searchQuery?: string
}

const HEADERS: { label: string; align?: 'right' }[] = [
  { label: 'Product' },
  { label: 'Category' },
  { label: 'Manufacturer' },
  { label: 'Price', align: 'right' },
  { label: 'Margin', align: 'right' },
  { label: 'Min. order', align: 'right' },
  { label: 'Actions', align: 'right' },
]

export const units = (n: number) => `${formatNumber(n)} ${n === 1 ? 'unit' : 'units'}`

/** Margin per unit and its share of the selling price, with a colour for how healthy it is. */
export function marginOf(p: Pick<Product, 'cost_price' | 'selling_price'>) {
  const amount = p.selling_price - p.cost_price
  const pct = p.selling_price > 0 ? Math.round((amount / p.selling_price) * 1000) / 10 : 0
  const tone = amount < 0 ? 'danger' : pct < 10 ? 'warning' : 'success'
  return { amount, pct, tone } as const
}

function SkeletonRow() {
  return (
    <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl skeleton" style={{ width: 44, height: 44 }} />
          <div className="grid gap-1.5"><div className="skeleton rounded" style={{ width: 150, height: 13 }} /><div className="skeleton rounded" style={{ width: 100, height: 11 }} /></div>
        </div>
      </td>
      {[60, 110, 70, 60, 40, 60].map((w, i) => (
        <td key={i} className="px-4 py-3"><div className="skeleton rounded" style={{ width: w, height: 13, marginLeft: i >= 2 ? 'auto' : undefined }} /></td>
      ))}
    </tr>
  )
}

export function ProductTable({ products, loading, thumbs = {}, onEdit, onDelete, searchQuery = '', listedIds, onToggleList }: ProductTableProps) {
  const isEmpty = !loading && products.length === 0

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', boxShadow: '0 1px 2px rgba(15,28,46,0.04)' }}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse" style={{ minWidth: 920 }}>
          <thead>
            <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
              {HEADERS.map((h) => (
                <th key={h.label} scope="col" className="micro-label px-4 py-3 whitespace-nowrap" style={{ textAlign: h.align ?? 'left' }}>
                  {h.label === 'Actions' ? <span className="sr-only">Actions</span> : h.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
            ) : isEmpty ? (
              <tr>
                <td colSpan={HEADERS.length}>
                  <div className="flex flex-col items-center justify-center py-14 gap-2 text-center">
                    <span className="flex items-center justify-center rounded-full" style={{ width: 64, height: 64, background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
                      <PackageSearch size={28} aria-hidden="true" />
                    </span>
                    <p className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>No products found</p>
                    <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                      {searchQuery ? 'Try another name, salt or company, or clear the search.' : 'Add your first product with the Add Product button.'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              products.map((p) => {
                const m = marginOf(p)
                const href = `/products/${p.id}`
                return (
                  <tr key={p.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                    {/* Product: photo, name (opens the profile), salt */}
                    <td className="px-4 py-3" style={{ maxWidth: 340 }}>
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductThumb url={thumbs[p.id]} category={p.category} />
                        <div className="min-w-0">
                          <Link href={href} className="product-link block truncate text-[14px] font-semibold" title={`Open ${p.product_name}`}>
                            {p.product_name}
                          </Link>
                          <p className="truncate text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                            {p.salt || '—'}{p.pack_size ? ` · ${p.pack_size}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3"><CategoryBadge category={p.category} /></td>

                    <td className="px-4 py-3" style={{ maxWidth: 200 }}>
                      <p className="truncate text-[13.5px]" style={{ color: 'var(--text-primary)' }}>{p.manufacturer || '—'}</p>
                      {p.company && p.company !== p.manufacturer && (
                        <p className="truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>{p.company}</p>
                      )}
                    </td>

                    {/* Price: selling, then MRP and discount */}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <p className="text-[14px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>{formatCurrency(p.selling_price)}</p>
                      <p className="text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        MRP <span style={{ textDecoration: p.discount_pct > 0 ? 'line-through' : 'none' }}>{formatCurrency(p.mrp)}</span>
                        {p.discount_pct > 0 && <span className="ml-1.5 font-semibold" style={{ color: 'var(--success-text)' }}>{Math.round(p.discount_pct)}% off</span>}
                      </p>
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <p className="text-[14px] font-semibold tabular-nums" style={{ color: `var(--${m.tone}-text)` }}>{formatCurrency(m.amount)}</p>
                      <p className="text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>{m.pct}% · cost {formatCurrency(p.cost_price)}</p>
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
                      {formatNumber(p.moq)} <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{p.moq === 1 ? 'unit' : 'units'}</span>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {onToggleList && (() => {
                          const on = !!listedIds?.has(p.id)
                          return (
                            <button type="button" onClick={() => onToggleList(p)} className="row-icon-btn" aria-pressed={on}
                              aria-label={on ? `${p.product_name} is in the product list. Take it out` : `Add ${p.product_name} to the product list`}
                              title={on ? 'In the product list (click to take out)' : 'Add to product list'}
                              style={on ? { background: 'var(--teal-50)', color: 'var(--teal-500)' } : undefined}>
                              {on ? <ListChecks size={16} aria-hidden="true" /> : <ListPlus size={16} aria-hidden="true" />}
                            </button>
                          )
                        })()}
                        <button id={`edit-product-${p.id}`} type="button" onClick={() => onEdit(p)} className="row-icon-btn" aria-label={`Edit ${p.product_name}`} title="Edit product">
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button id={`delete-product-${p.id}`} type="button" onClick={() => onDelete(p)} className="row-icon-btn row-icon-btn--danger" aria-label={`Delete ${p.product_name}`} title="Delete product">
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

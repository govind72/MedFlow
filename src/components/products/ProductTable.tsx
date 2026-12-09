'use client'

import Link from 'next/link'
import { Fragment } from 'react'
import { PackageSearch, Pencil, Trash2, ListPlus, ListChecks, ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react'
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
  /** Column headings become sort buttons; with groupCounts, rows are grouped under a heading per category. */
  sort?: { key: SortKey; dir: SortDir; onSort: (key: SortKey) => void; groupCounts?: Record<string, number> }
}

export type SortKey = 'recent' | 'name' | 'category' | 'manufacturer' | 'price' | 'margin' | 'moq'
export type SortDir = 'asc' | 'desc'

const HEADERS: { label: string; align?: 'right'; sortKey?: SortKey }[] = [
  { label: 'Product', sortKey: 'name' },
  { label: 'Category', sortKey: 'category' },
  { label: 'Manufacturer', sortKey: 'manufacturer' },
  { label: 'Price', align: 'right', sortKey: 'price' },
  { label: 'Margin', align: 'right', sortKey: 'margin' },
  { label: 'Min. order', align: 'right', sortKey: 'moq' },
  { label: 'Actions', align: 'right' },
]

const byName = (a: Product, b: Product) => a.product_name.localeCompare(b.product_name, 'en', { sensitivity: 'base', numeric: true })
const text = (v: string | null | undefined) => (v ?? '').trim()

/**
 * Sort products by one column, ascending or descending. Ties (and the products
 * inside each category) stay in A to Z name order; empty text values go last.
 */
export function sortProducts(list: Product[], key: SortKey, dir: SortDir, categoryLabel: (code: string) => string): Product[] {
  const sign = dir === 'asc' ? 1 : -1
  const cmpText = (x: string, y: string) => {
    if (!x !== !y) return x ? -1 : 1
    return sign * x.localeCompare(y, 'en', { sensitivity: 'base', numeric: true })
  }
  const cmp = (a: Product, b: Product): number => {
    switch (key) {
      case 'name': return sign * byName(a, b)
      case 'category': return cmpText(categoryLabel(a.category), categoryLabel(b.category))
      case 'manufacturer': return cmpText(text(a.manufacturer || a.company), text(b.manufacturer || b.company))
      case 'price': return sign * (a.selling_price - b.selling_price)
      case 'margin': return sign * (marginOf(a).pct - marginOf(b).pct)
      case 'moq': return sign * (a.moq - b.moq)
      default: return sign * a.created_at.localeCompare(b.created_at)
    }
  }
  return [...list].sort((a, b) => cmp(a, b) || byName(a, b))
}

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

export function ProductTable({ products, loading, thumbs = {}, onEdit, onDelete, searchQuery = '', listedIds, onToggleList, sort }: ProductTableProps) {
  const isEmpty = !loading && products.length === 0
  const groups = sort?.groupCounts

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', boxShadow: '0 1px 2px rgba(15,28,46,0.04)' }}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse" style={{ minWidth: 920 }}>
          <thead>
            <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
              {HEADERS.map((h) => {
                const on = !!sort && !!h.sortKey && sort.key === h.sortKey
                const Icon = !on ? ArrowUpDown : sort!.dir === 'asc' ? ArrowUp : ArrowDown
                return (
                  <th key={h.label} scope="col" className="micro-label px-4 py-3 whitespace-nowrap" style={{ textAlign: h.align ?? 'left' }}
                    aria-sort={on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                    {h.label === 'Actions' ? <span className="sr-only">Actions</span> : sort && h.sortKey ? (
                      <button type="button" onClick={() => sort.onSort(h.sortKey!)} className="sort-head inline-flex items-center gap-1 rounded-md"
                        style={{ color: on ? 'var(--teal-500)' : 'inherit', font: 'inherit', letterSpacing: 'inherit', textTransform: 'inherit', flexDirection: h.align === 'right' ? 'row-reverse' : 'row' }}
                        title={`Sort by ${h.label.toLowerCase()}`}>
                        {h.label}
                        <Icon size={12} aria-hidden="true" style={{ opacity: on ? 1 : 0.45 }} />
                      </button>
                    ) : h.label}
                  </th>
                )
              })}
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
              products.map((p, i) => {
                const m = marginOf(p)
                const href = `/products/${p.id}`
                const newGroup = !!groups && (i === 0 || products[i - 1].category !== p.category)
                return (
                  <Fragment key={p.id}>
                  {newGroup && (
                    <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
                      <th scope="colgroup" colSpan={HEADERS.length} className="px-4 py-2 text-left font-normal">
                        <span className="inline-flex items-center gap-2">
                          <CategoryBadge category={p.category} />
                          <span className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {groups[p.category] ?? 0} {(groups[p.category] ?? 0) === 1 ? 'product' : 'products'}
                          </span>
                        </span>
                      </th>
                    </tr>
                  )}
                  <tr className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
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
                  </Fragment>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

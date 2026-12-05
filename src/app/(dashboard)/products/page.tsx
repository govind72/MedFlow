'use client'

import { PageHeader } from '@/components/layout/PageHeader'
import { useMemo, useState } from 'react'
import { Package, Plus, Search, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { useOpenFromQuery } from '@/hooks/useOpenFromQuery'
import { useProducts } from '@/hooks/useProducts'
import { useProductThumbs } from '@/hooks/useProductThumbs'
import { useLookups } from '@/contexts/LookupsContext'
import type { Product } from '@/lib/types/database'
import { productPayload, type ProductFormData } from '@/components/products/AddEditProductModal'
import { CategoryTabs } from '@/components/products/CategoryTabs'
import { ProductTable, marginOf } from '@/components/products/ProductTable'
import { AddEditProductModal } from '@/components/products/AddEditProductModal'
import { DeleteProductDialog } from '@/components/products/DeleteProductDialog'
import { ListPagination } from '@/components/ui/list-pagination'
import { useUrlNumber, useUrlState } from '@/hooks/useUrlState'
import { AddToListModal } from '@/components/catalogue/AddToListModal'
import { useProductList } from '@/hooks/useProductList'
import { ProductListActions } from '@/components/catalogue/ProductListActions'

type SortKey = 'recent' | 'name' | 'price_desc' | 'price_asc' | 'margin_asc'
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'recent', label: 'Recently added' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'price_desc', label: 'Price, high to low' },
  { value: 'price_asc', label: 'Price, low to high' },
  { value: 'margin_asc', label: 'Lowest margin first' },
]

export default function ProductsPage() {
  const { getCategory } = useLookups()
  // Kept in the address bar, so they are still set after opening a product and coming back.
  const [activeCategory, setActiveCategory] = useUrlState('cat', 'ALL')
  const [searchQuery, setSearchQuery] = useUrlState('q', '')
  const [sort, setSort] = useUrlState<SortKey>('sort', 'recent', ['recent', 'name', 'price_desc', 'price_asc', 'margin_asc'])
  const [page, setPage] = useUrlNumber('page', 1)
  const [pageSize, setPageSize] = useUrlNumber('size', 25, { allowed: [25, 50, 100] })
  const [addModalOpen, setAddModalOpen] = useState(false)
  useOpenFromQuery(() => setAddModalOpen(true))
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [saving, setSaving] = useState(false)
  const productList = useProductList()
  const [listing, setListing] = useState<Product | null>(null)

  const { filteredProducts, counts, loading, addProduct, updateProduct, deleteProduct } = useProducts(activeCategory, searchQuery)

  const sorted = useMemo(() => {
    const list = [...filteredProducts]
    switch (sort) {
      case 'name': return list.sort((a, b) => a.product_name.localeCompare(b.product_name))
      case 'price_desc': return list.sort((a, b) => b.selling_price - a.selling_price)
      case 'price_asc': return list.sort((a, b) => a.selling_price - b.selling_price)
      case 'margin_asc': return list.sort((a, b) => marginOf(a).pct - marginOf(b).pct)
      default: return list
    }
  }, [filteredProducts, sort])

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const current = Math.min(page, pages)
  const pageRows = sorted.slice((current - 1) * pageSize, current * pageSize)
  const thumbs = useProductThumbs(pageRows.map(p => p.id))

  // Any change to what is listed goes back to the first page.
  function resetPage<T>(fn: (v: T) => void) { return (v: T) => { fn(v); setPage(1) } }

  async function handleAddProduct(data: ProductFormData) {
    setSaving(true)
    const { success, error } = await addProduct(productPayload(data, null))
    if (success) {
      toast.success('Product added')
      setAddModalOpen(false)
    } else {
      toast.error(error ?? 'Failed to add product')
    }
    setSaving(false)
  }

  async function handleUpdateProduct(data: ProductFormData) {
    if (!selectedProduct) return
    setSaving(true)
    const { success, error } = await updateProduct(selectedProduct.id, productPayload(data, selectedProduct))
    if (success) {
      toast.success('Product updated')
      setEditModalOpen(false)
      setSelectedProduct(null)
    } else {
      toast.error(error ?? 'Failed to update product')
    }
    setSaving(false)
  }

  async function handleDeleteProduct() {
    if (!selectedProduct) return
    setSaving(true)
    const { success, error } = await deleteProduct(selectedProduct.id)
    if (success) {
      toast.success('Product removed from catalog')
      setDeleteDialogOpen(false)
      setSelectedProduct(null)
    } else {
      toast.error(error ?? 'Failed to delete product')
    }
    setSaving(false)
  }

  const n = filteredProducts.length
  const noun = n === 1 ? 'product' : 'products'
  const resultLabel = activeCategory !== 'ALL' ? `${n.toLocaleString('en-IN')} ${noun} in ${getCategory(activeCategory).label}` : `${n.toLocaleString('en-IN')} ${noun}`

  return (
    <div>
      <PageHeader
        icon={Package}
        title="Products"
        subtitle="Medicines you sell, with prices, margins and photos"
        actions={<>
          {productList.enabled && productList.businessId && <ProductListActions businessId={productList.businessId} />}
          <button id="add-product-btn" type="button" onClick={() => setAddModalOpen(true)} className="btn-primary">
            <Plus size={18} aria-hidden="true" />
            Add Product
          </button>
        </>}
      />

      <div className="mt-6">
        <CategoryTabs activeCategory={activeCategory} onCategoryChange={resetPage(setActiveCategory)} counts={counts} loading={loading} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="relative" style={{ flex: '1 1 260px', maxWidth: 420 }}>
          <Search size={16} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--teal-500)' }} />
          <input
            id="product-search"
            type="search"
            aria-label="Search products"
            placeholder="Search by name, salt or company"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setPage(1) }}
            className="search-pill w-full outline-none"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 16, padding: '10px 36px 10px 38px', fontSize: 14, color: 'var(--text-primary)' }}
          />
          {searchQuery && (
            <button type="button" onClick={() => { setSearchQuery(''); setPage(1) }} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1" style={{ color: 'var(--text-muted)' }} aria-label="Clear search">
              <XCircle size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        <label className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--text-muted)' }}>
          Sort
          <select value={sort} onChange={(e) => { setSort(e.target.value as SortKey); setPage(1) }} className="form-input" style={{ width: 'auto', height: 40, paddingRight: 30 }}>
            {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        {!loading && <p className="ml-auto text-sm tabular-nums" style={{ color: 'var(--text-secondary)' }} aria-live="polite">{resultLabel}</p>}
      </div>

      <div className="mt-4">
        <ProductTable
          products={pageRows}
          loading={loading}
          thumbs={thumbs}
          onEdit={(p) => { setSelectedProduct(p); setEditModalOpen(true) }}
          onDelete={(p) => { setSelectedProduct(p); setDeleteDialogOpen(true) }}
          searchQuery={searchQuery}
          listedIds={productList.listedIds}
          onToggleList={productList.enabled ? (p) => { if (productList.listedIds.has(p.id)) productList.remove(p); else setListing(p) } : undefined}
        />
        {!loading && (
          <ListPagination page={current} pageSize={pageSize} total={sorted.length} noun={sorted.length === 1 ? 'product' : 'products'}
            onPage={setPage} onPageSize={(s) => { setPageSize(s); setPage(1) }} />
        )}
      </div>

      {productList.enabled && (
        <AddToListModal open={!!listing} onClose={() => setListing(null)} businessId={productList.businessId} products={[]} listedIds={productList.listedIds}
          sections={productList.sections} preset={listing ? [listing] : undefined} onSaved={productList.refresh} />
      )}
      <AddEditProductModal open={addModalOpen} onClose={() => setAddModalOpen(false)} onSave={handleAddProduct} product={null} loading={saving} />
      <AddEditProductModal
        open={editModalOpen}
        onClose={() => { setEditModalOpen(false); setSelectedProduct(null) }}
        onSave={handleUpdateProduct}
        product={selectedProduct}
        loading={saving}
      />
      <DeleteProductDialog
        open={deleteDialogOpen}
        onClose={() => { setDeleteDialogOpen(false); setSelectedProduct(null) }}
        onConfirm={handleDeleteProduct}
        productName={selectedProduct?.product_name ?? ''}
        loading={saving}
      />
    </div>
  )
}

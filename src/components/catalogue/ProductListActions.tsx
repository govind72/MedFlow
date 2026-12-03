'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Download, ExternalLink, FileSpreadsheet, FileText, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { type Catalogue, FIELD_HEADING, exportValue, fetchListForExport, fetchOrCreateCatalogue } from '@/lib/catalogue'
import { downloadCsv } from '@/lib/export/csv'

/**
 * "Product list" buttons in the Products header: view the client page, download it
 * as PDF or Excel, or edit it in Settings. Owners and admins only (the caller checks).
 */
export function ProductListActions({ businessId }: { businessId: string }) {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    fetchOrCreateCatalogue(businessId, false).then(({ data }) => setCatalogue(data))
  }, [businessId])

  // Close the Download menu on Escape or a click outside it.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenuOpen(false); triggerRef.current?.focus() }
    }
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [menuOpen])

  function handleView(e: React.MouseEvent) {
    if (!catalogue) {
      e.preventDefault()
      toast.error('The product list isn’t set up yet. Open Edit to create it.')
      return
    }
    if (!catalogue.is_live) toast.warning('The list is switched off, so clients see nothing. Turn it on in Edit.')
  }

  function handlePdf() {
    setMenuOpen(false)
    window.open('/print/product-list', '_blank', 'noopener')
  }

  async function handleExcel() {
    setMenuOpen(false)
    setExporting(true)
    const { data, error } = await fetchListForExport(businessId)
    setExporting(false)
    if (error || !data) { toast.error(error ?? 'Couldn’t load the product list.'); return }
    const count = data.groups.reduce((s, g) => s + g.products.length, 0)
    if (!count) { toast.error('There are no products in the list yet.'); return }
    const header = ['Category in list', 'Product', ...data.columns.map(c => FIELD_HEADING[c])]
    const rows = data.groups.flatMap(g => g.products.map(p => [g.name, p.product_name, ...data.columns.map(c => exportValue(p, c))]))
    downloadCsv(`${data.catalogue.title || 'Product list'}.csv`, header, rows)
    toast.success(`Downloaded ${count} ${count === 1 ? 'product' : 'products'}.`)
  }

  return (
    <div role="group" aria-label="Product list for clients" className="flex flex-wrap items-center gap-2 md:pr-3 md:mr-1 md:border-r md:border-[var(--border-color)]">
      <span className="micro-label hidden md:inline">Product list</span>
      <a
        href={catalogue ? `/catalogue/${catalogue.share_token}` : '#'}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleView}
        className="btn-outline"
      >
        <ExternalLink size={16} aria-hidden="true" />View
        <span className="sr-only">(opens in a new tab)</span>
      </a>

      <div ref={wrapRef} className="relative">
        <button
          ref={triggerRef}
          type="button"
          className="btn-outline"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls="product-list-download-menu"
          onClick={() => setMenuOpen(v => !v)}
          disabled={exporting}
        >
          {exporting ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
          Download
          <ChevronDown size={14} aria-hidden="true" style={{ transform: menuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 200ms' }} />
        </button>
        {menuOpen && (
          <div
            id="product-list-download-menu"
            role="menu"
            aria-label="Download the product list"
            className="palette-enter absolute right-0 top-full z-30 mt-2 w-56 rounded-xl p-1.5 shadow-lg"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
          >
            <button type="button" role="menuitem" className="profile-menu-item" onClick={handlePdf} autoFocus>
              <FileText size={16} aria-hidden="true" style={{ color: 'var(--teal-500)' }} />
              <span className="flex flex-col">
                <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>PDF</span>
                <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Print or save as PDF</span>
              </span>
            </button>
            <button type="button" role="menuitem" className="profile-menu-item" onClick={handleExcel}>
              <FileSpreadsheet size={16} aria-hidden="true" style={{ color: 'var(--teal-500)' }} />
              <span className="flex flex-col">
                <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Excel</span>
                <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Spreadsheet file (.csv)</span>
              </span>
            </button>
          </div>
        )}
      </div>

      <Link href="/settings?tab=product-list" className="btn-outline">
        <Pencil size={16} aria-hidden="true" />Edit
      </Link>
    </div>
  )
}

'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'

/** "Showing 1–25 of 240 products", rows-per-page and Prev / Next, under a list card. */
export function ListPagination({ page, pageSize, total, noun, onPage, onPageSize, sizes = [25, 50, 100] }: {
  page: number
  pageSize: number
  total: number
  /** Plural noun, e.g. "products" */
  noun: string
  onPage: (page: number) => void
  onPageSize: (size: number) => void
  sizes?: number[]
}) {
  if (total === 0) return null
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  const btn = 'list-page-btn flex items-center justify-center gap-1 h-9 px-3 rounded-lg text-[13px] font-medium'
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-3 text-[13px]" style={{ color: 'var(--text-muted)' }}>
      <p className="tabular-nums">Showing {from.toLocaleString('en-IN')}–{to.toLocaleString('en-IN')} of {total.toLocaleString('en-IN')} {noun}</p>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2">
          <span>Rows</span>
          <select value={pageSize} onChange={e => onPageSize(Number(e.target.value))} className="form-input" style={{ height: 36, padding: '0 28px 0 10px', width: 'auto' }}>
            {sizes.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-1">
          <button type="button" className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={15} aria-hidden="true" />Prev</button>
          <span className="px-2 tabular-nums" aria-live="polite">Page {page} of {pages}</span>
          <button type="button" className={btn} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next<ChevronRight size={15} aria-hidden="true" /></button>
        </div>
      </div>
    </div>
  )
}

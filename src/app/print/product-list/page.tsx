'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { PrintDocument, printTh, printTd } from '@/components/accounts/PrintDocument'
import { FIELD_HEADING, NUMERIC_FIELDS, type ListExport, type ListField, exportValue, fetchListForExport } from '@/lib/catalogue'
import { fmtDate, money } from '@/lib/accounts'

/** Printable A4 copy of the client product list (owners and admins; "Save as PDF" from the print window). */
export default function ProductListPrintPage() {
  const { businessId, userRole } = useBusinessContext()
  const canView = userRole === 'owner' || userRole === 'admin'
  const [list, setList] = useState<ListExport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const printed = useRef(false)

  useEffect(() => {
    if (!canView) {
      Promise.resolve().then(() => { setError('Only owners and admins can download the product list.'); setLoading(false) })
      return
    }
    fetchListForExport(businessId).then(({ data, error: err }) => {
      if (err || !data) setError(err ?? 'Couldn’t load the product list.')
      else if (!data.groups.length) setError('There are no products in the list yet.')
      else setList(data)
      setLoading(false)
    })
  }, [businessId, canView])

  // Open the print window once, after the table is on the page.
  useEffect(() => {
    if (!list || printed.current) return
    printed.current = true
    document.title = list.catalogue.title || 'Product list'
    const t = setTimeout(() => window.print(), 300)
    return () => clearTimeout(t)
  }, [list])

  function cell(field: ListField, v: string | number | null) {
    if (v == null || v === '') return '—'
    if (typeof v === 'number') return field === 'mrp' || field === 'rate' ? money(v) : v.toLocaleString('en-IN')
    return v
  }

  const cols = list?.columns ?? []
  const count = list?.groups.reduce((s, g) => s + g.products.length, 0) ?? 0

  return (
    <PrintDocument
      title={list?.catalogue.title || 'Product list'}
      docDate={list ? `Updated ${fmtDate(list.catalogue.updated_at)}` : null}
      loading={loading}
      error={error}
      signature={false}
      footerNote={`${count} ${count === 1 ? 'product' : 'products'}. Prices in ₹ and subject to change.`}
    >
      {list && (
        <table className="w-full border-collapse tabular-nums">
          <thead>
            <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
              <th className={printTh}>Product</th>
              {cols.map(c => (
                <th key={c} className={`${printTh}${NUMERIC_FIELDS.has(c) ? ' text-right' : ''}`}>{FIELD_HEADING[c]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.groups.map(g => (
              <Fragment key={g.name}>
                <tr style={{ background: '#f0f9f9', borderBottom: '1px solid #b6dcdc' }}>
                  <th colSpan={cols.length + 1} scope="colgroup" className="text-left text-[11.5px] font-bold uppercase tracking-wider py-1.5 px-2" style={{ color: '#0a5c5f' }}>
                    {g.name} <span className="font-normal normal-case tracking-normal" style={{ color: '#475569' }}>({g.products.length})</span>
                  </th>
                </tr>
                {g.products.map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td className={`${printTd} font-semibold`}>{p.product_name}</td>
                    {cols.map(c => (
                      <td key={c} className={`${printTd}${NUMERIC_FIELDS.has(c) ? ' text-right whitespace-nowrap' : ''}`}>{cell(c, exportValue(p, c))}</td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </PrintDocument>
  )
}

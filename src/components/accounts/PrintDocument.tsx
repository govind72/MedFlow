'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Printer, ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { Business } from '@/lib/types/database'

/** The business letterhead details shown on every printed document. */
export function useBusinessProfile() {
  const { businessId } = useBusinessContext()
  const [biz, setBiz] = useState<Business | null>(null)
  useEffect(() => {
    createClient().from('businesses').select('*').eq('id', businessId).single().then(({ data }) => setBiz(data as Business | null))
  }, [businessId])
  return biz
}

/**
 * One shared A4 layout for statements, receipts and notes: letterhead, title,
 * body, signature. On screen it shows a toolbar; on paper only the page prints.
 * "Save as PDF" is the browser's print dialog with "Save as PDF" as printer.
 */
export function PrintDocument({ title, docNo, docDate, children, loading, error, footerNote, signature = true }: {
  title: string
  docNo?: string | null
  docDate?: string | null
  children: ReactNode
  loading?: boolean
  error?: string | null
  footerNote?: string
  /** Show the "Authorised signatory" box (off for price lists). */
  signature?: boolean
}) {
  const biz = useBusinessProfile()
  useEffect(() => {
    if (!loading && docNo) document.title = `${title} ${docNo}`
  }, [loading, title, docNo])

  return (
    <div className="print-root min-h-screen py-6 px-3" style={{ background: '#e9eef0' }}>
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          .print-root { background: #fff !important; padding: 0 !important; }
          .print-toolbar { display: none !important; }
          .print-paper { box-shadow: none !important; margin: 0 !important; padding: 0 !important; width: auto !important; min-height: 0 !important; }
          .print-paper tr { break-inside: avoid; }
        }
      `}</style>
      <div className="print-toolbar mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn-outline" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>
          <ArrowLeft size={16} aria-hidden="true" />Back
        </button>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-[13px]" style={{ color: 'var(--text-secondary)' }}>To save a PDF, choose “Save as PDF” in the print window.</span>
          <button type="button" className="btn-primary" onClick={() => window.print()} disabled={loading || !!error}>
            <Printer size={16} aria-hidden="true" />Print / Save PDF
          </button>
        </div>
      </div>

      <article className="print-paper mx-auto bg-white text-[12.5px] leading-snug" style={{ width: '210mm', maxWidth: '100%', minHeight: '297mm', padding: '14mm 14mm 16mm', boxShadow: '0 10px 30px -12px rgba(15,28,46,.35)', color: '#0f172a' }}>
        {/* Letterhead */}
        <header className="flex items-start justify-between gap-6 pb-4" style={{ borderBottom: '2px solid #0d7377' }}>
          <div className="flex items-start gap-3 min-w-0">
            {biz?.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={biz.logo_url} alt="" className="h-14 w-14 object-contain" />
            )}
            <div className="min-w-0">
              <div className="text-[20px] font-extrabold tracking-tight" style={{ color: '#0d7377' }}>{biz?.name ?? ' '}</div>
              <div className="text-[11.5px]" style={{ color: '#334155' }}>
                {[biz?.address, biz?.city, biz?.state, biz?.pincode].filter(Boolean).join(', ')}
              </div>
              <div className="text-[11.5px]" style={{ color: '#334155' }}>
                {[biz?.phone && `Ph: ${biz.phone}`, biz?.gst_number && `GSTIN: ${biz.gst_number}`, biz?.drug_license_no && `DL No: ${biz.drug_license_no}`].filter(Boolean).join('  ·  ')}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[15px] font-extrabold uppercase tracking-wider" style={{ color: '#0f172a' }}>{title}</div>
            {docNo && <div className="font-mono text-[12.5px] font-semibold mt-0.5">{docNo}</div>}
            {docDate && <div className="text-[11.5px]" style={{ color: '#475569' }}>{docDate}</div>}
          </div>
        </header>

        <div className="pt-5">
          {loading ? <p style={{ color: '#64748b' }}>Loading…</p> : error ? <p role="alert" style={{ color: '#be123c' }}>{error}</p> : children}
        </div>

        {!loading && !error && (
          <footer className="mt-12 flex items-end justify-between gap-6">
            <p className="text-[10.5px] max-w-[60%]" style={{ color: '#64748b' }}>{footerNote ?? 'This is a computer-generated document.'}</p>
            {signature && <div className="text-center">
              <div className="h-12" />
              <div className="pt-1 text-[11px] font-semibold" style={{ borderTop: '1px solid #94a3b8', minWidth: 180 }}>For {biz?.name ?? ''}<br /><span className="font-normal" style={{ color: '#475569' }}>Authorised signatory</span></div>
            </div>}
          </footer>
        )}
      </article>
    </div>
  )
}

/** "Bill to" block with the customer's name, address and registrations. */
export function PartyBlock({ label = 'Party', c }: { label?: string; c: { business_name: string; full_address?: string | null; city?: string | null; state?: string | null; pincode?: string | null; mobile?: string | null; gst_number?: string | null; drug_license_no?: string | null } }) {
  return (
    <div className="rounded-lg p-3" style={{ border: '1px solid #cbd5e1' }}>
      <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#64748b' }}>{label}</div>
      <div className="text-[14px] font-bold">{c.business_name}</div>
      <div className="text-[11.5px]" style={{ color: '#334155' }}>{[c.full_address, c.city, c.state, c.pincode].filter(Boolean).join(', ')}</div>
      <div className="text-[11.5px]" style={{ color: '#334155' }}>
        {[c.mobile && `Ph: ${c.mobile}`, c.gst_number && `GSTIN: ${c.gst_number}`, c.drug_license_no && `DL: ${c.drug_license_no}`].filter(Boolean).join('  ·  ')}
      </div>
    </div>
  )
}

export const printTh = 'text-left text-[10.5px] font-bold uppercase tracking-wider py-1.5 px-2'
export const printTd = 'py-1.5 px-2 align-top'

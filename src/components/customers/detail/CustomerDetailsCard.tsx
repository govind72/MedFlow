import type { ReactNode } from 'react'
import { ClipboardList, AlertTriangle } from 'lucide-react'
import type { Customer } from '@/lib/types/database'
import { formatMobile, formatDateShort } from '@/lib/utils/format'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(110px,40%)_1fr] gap-3 py-2.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
      <dt className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{label}</dt>
      <dd className="text-[14px] min-w-0 break-words" style={{ color: 'var(--text-primary)' }}>
        {children ?? <span style={{ color: 'var(--text-muted)' }}>—</span>}
      </dd>
    </div>
  )
}

/** Business, contact, address and licence details in one place. */
export function CustomerDetailsCard({ customer: c }: { customer: Customer }) {
  return (
    <section className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }} aria-labelledby="customer-details-title">
      <header className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
        <ClipboardList size={14} aria-hidden="true" style={{ color: 'var(--teal-500)' }} />
        <h2 id="customer-details-title" className="text-[13px] font-bold uppercase" style={{ letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>Customer details</h2>
      </header>
      {!c.drug_license_no && (
        <div role="note" className="mx-5 mt-4 flex gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px]" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
          <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-px" />
          <span>No drug licence on file. Add it before supplying Rx or Schedule H medicines.</span>
        </div>
      )}
      <dl className="px-5 pb-2 [&>div:last-child]:border-b-0">
        <Row label="Drug licence no.">{c.drug_license_no ? <span className="font-mono">{c.drug_license_no}</span> : null}</Row>
        <Row label="GSTIN">{c.gst_number ? <span className="font-mono">{c.gst_number}</span> : null}</Row>
        <Row label="Owner / incharge">{c.incharge || null}</Row>
        <Row label="Contact person">{c.contact_person || null}</Row>
        <Row label="Mobile">{[formatMobile(c.mobile), c.other_mobile ? formatMobile(c.other_mobile) : null].filter(Boolean).join(', ')}</Row>
        <Row label="Email">{c.email || null}</Row>
        <Row label="Address">
          {c.full_address || c.city ? (
            <>
              {c.full_address && <span className="block">{c.full_address}</span>}
              <span className="block">{[c.city, c.district && c.district !== c.city ? c.district : null].filter(Boolean).join(', ')}</span>
              <span className="block">{[c.state, c.pincode].filter(Boolean).join(' ')}</span>
            </>
          ) : null}
        </Row>
        <Row label="Added on">{formatDateShort(c.created_at)}</Row>
        <Row label="Last updated">{formatDateShort(c.updated_at)}</Row>
      </dl>
    </section>
  )
}

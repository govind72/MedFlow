import type { ReactNode } from 'react'
import Link from 'next/link'
import { Pencil, UserX, UserCheck, Phone, Mail, MessageCircle, MapPin, ShoppingCart, AlertTriangle, Scale, UserRoundCheck } from 'lucide-react'
import type { Customer } from '@/lib/types/database'
import { formatMobile, formatDateShort } from '@/lib/utils/format'
import { money, whatsappLink } from '@/lib/accounts'
import { formatWhatsApp } from '@/lib/whatsapp'
import { CustomerTypeBadge, CustomerStatusBadge, CustomerAvatar } from '@/components/customers/CustomerTypeBadge'

/** One labelled group of details in the profile card. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="micro-label mb-2">{title}</h3>
      <dl className="grid gap-1.5 text-[13.5px]">{children}</dl>
    </div>
  )
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_1fr] gap-2">
      <dt style={{ color: 'var(--text-muted)' }}>{label}</dt>
      <dd className="min-w-0 break-words" style={{ color: 'var(--text-primary)' }}>{children ?? <span style={{ color: 'var(--text-muted)' }}>—</span>}</dd>
    </div>
  )
}

/**
 * Everything about who the customer is, in one card at the top of the
 * profile: name, status, actions, contact, address, licences and terms.
 * Money and records live in their own sections below.
 */
export function CustomerProfileCard({ customer: c, mr, creditDays, creditLimit, isAdmin, onEdit, onToggleStatus, onTerms, onAssignMr }: {
  customer: Customer
  /** The customer's MR and the rate they earn here, when one is assigned. */
  mr: { id: string; name: string; rate: number } | null
  creditDays: number | null
  creditLimit: number | null
  isAdmin: boolean
  onEdit: () => void
  onToggleStatus: () => void
  onTerms: () => void
  onAssignMr: () => void
}) {
  const active = c.status === 'Active'
  const place = [c.city, c.district && c.district !== c.city ? c.district : null].filter(Boolean).join(', ')
  return (
    <section className="rounded-2xl shadow-sm overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }} aria-labelledby="customer-name">
      {/* Identity and actions */}
      <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
        <div className="flex items-start gap-4 min-w-0">
          <CustomerAvatar name={c.business_name} type={c.customer_type} size={56} />
          <div className="min-w-0">
            <h1 id="customer-name" className="text-2xl font-bold tracking-tight break-words" style={{ color: 'var(--text-primary)' }}>{c.business_name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <CustomerTypeBadge type={c.customer_type} />
              <CustomerStatusBadge status={c.status} />
              <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Customer since {formatDateShort(c.created_at)}</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-[14px]">
              <a href={`tel:+91${c.mobile}`} className="product-link inline-flex items-center gap-1.5 font-medium tabular-nums">
                <Phone size={14} aria-hidden="true" />{formatMobile(c.mobile)}
              </a>
              <a href={whatsappLink(c.whatsapp_number || c.mobile, '').replace(/\?text=$/, '')} target="_blank" rel="noreferrer"
                className="product-link inline-flex items-center gap-1.5 font-medium tabular-nums"
                title={c.whatsapp_number ? 'Open a WhatsApp chat' : 'Open a WhatsApp chat on the mobile number'}>
                <MessageCircle size={14} aria-hidden="true" />WhatsApp{c.whatsapp_number && c.whatsapp_number.replace(/\D/g, '').slice(-10) !== c.mobile ? ` ${formatWhatsApp(c.whatsapp_number)}` : ''}
              </a>
              {c.email && (
                <a href={`mailto:${c.email}`} className="product-link inline-flex items-center gap-1.5 break-all">
                  <Mail size={14} aria-hidden="true" />{c.email}
                </a>
              )}
              {(place || c.state) && (
                <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <MapPin size={14} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />{[place, c.state].filter(Boolean).join(', ')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {active && (
            <Link href={`/orders?new=1&customer=${c.id}`} className="btn-primary">
              <ShoppingCart size={16} aria-hidden="true" />New Order
            </Link>
          )}
          <button id="customer-detail-edit-btn" type="button" className="btn-outline" onClick={onEdit}>
            <Pencil size={16} aria-hidden="true" />Edit
          </button>
          <button
            id="customer-detail-status-btn"
            type="button"
            onClick={onToggleStatus}
            className={active ? 'row-icon-btn row-icon-btn--danger' : 'btn-outline'}
            style={active ? { width: 40, height: 40, border: '1px solid var(--border-color)' } : undefined}
            aria-label={active ? `Deactivate ${c.business_name}` : undefined}
            title={active ? 'Deactivate customer' : undefined}
          >
            {active ? <UserX size={16} aria-hidden="true" /> : <><UserCheck size={16} aria-hidden="true" />Reactivate</>}
          </button>
        </div>
      </div>

      {!c.drug_license_no && (
        <div role="note" className="mx-5 sm:mx-6 mb-4 flex gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px]" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
          <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-px" />
          <span>No drug licence on file. Add it before supplying Rx or Schedule H medicines.</span>
        </div>
      )}

      {/* Details */}
      <div className="grid gap-6 px-5 sm:px-6 py-5 sm:grid-cols-2 xl:grid-cols-4" style={{ borderTop: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
        <Group title="Contact">
          <Item label="Owner">{c.incharge || null}</Item>
          <Item label="Contact">{c.contact_person || null}</Item>
          <Item label="Mobile"><span className="tabular-nums">{[formatMobile(c.mobile), c.other_mobile ? formatMobile(c.other_mobile) : null].filter(Boolean).join(', ')}</span></Item>
          <Item label="WhatsApp"><span className="tabular-nums">{c.whatsapp_number ? formatWhatsApp(c.whatsapp_number) : <span style={{ color: 'var(--text-muted)' }}>Same as mobile</span>}</span></Item>
          <Item label="Email">{c.email || null}</Item>
        </Group>
        <Group title="Address">
          <Item label="Street">{c.full_address || null}</Item>
          <Item label="City">{place || null}</Item>
          <Item label="State">{[c.state, c.pincode].filter(Boolean).join(' ') || null}</Item>
        </Group>
        <Group title="Licences">
          <Item label="Drug licence">{c.drug_license_no ? <span className="font-mono">{c.drug_license_no}</span> : null}</Item>
          <Item label="GSTIN">{c.gst_number ? <span className="font-mono">{c.gst_number}</span> : null}</Item>
          <Item label="Updated">{formatDateShort(c.updated_at)}</Item>
        </Group>
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="micro-label">Terms</h3>
            {isAdmin && (
              <button type="button" className="product-link inline-flex items-center gap-1 text-[12.5px] font-semibold" onClick={onTerms}>
                <Scale size={13} aria-hidden="true" />Change
              </button>
            )}
          </div>
          <dl className="grid gap-1.5 text-[13.5px]">
            <Item label="MR">
              {mr ? <>{isAdmin ? <Link href={`/staff/${mr.id}`} className="product-link font-semibold" title={`Open ${mr.name}’s profile`}>{mr.name}</Link> : mr.name} <span style={{ color: 'var(--text-muted)' }}>({mr.rate}%)</span></> : <span style={{ color: 'var(--text-muted)' }}>None</span>}
              {isAdmin && (
                <button type="button" className="btn-outline mt-1.5" style={{ height: 32, padding: '0 10px', fontSize: 13 }} onClick={onAssignMr}>
                  <UserRoundCheck size={14} aria-hidden="true" />{mr ? 'Change MR' : 'Assign MR'}
                </button>
              )}
            </Item>
            <Item label="Credit days">{creditDays != null ? `${creditDays} days` : null}</Item>
            <Item label="Credit limit">{creditLimit ? money(creditLimit) : 'No limit'}</Item>
          </dl>
        </div>
      </div>
    </section>
  )
}

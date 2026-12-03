'use client'

import Link from 'next/link'
import { Pencil, UserX, UserCheck, Phone, Mail, MapPin, ShoppingCart } from 'lucide-react'
import type { Customer } from '@/lib/types/database'
import { formatMobile, formatDateShort } from '@/lib/utils/format'
import { CustomerTypeBadge, CustomerStatusBadge, CustomerAvatar } from '@/components/customers/CustomerTypeBadge'

interface CustomerHeaderProps {
  customer: Customer
  onEdit: () => void
  onToggleStatus: () => void
}

/** Profile header: who they are, how to reach them, and the main actions. */
export function CustomerHeader({ customer: c, onEdit, onToggleStatus }: CustomerHeaderProps) {
  const active = c.status === 'Active'
  const place = [c.city, c.district && c.district !== c.city ? c.district : null, c.state].filter(Boolean).join(', ')
  return (
    <section className="rounded-2xl p-5 sm:p-6 shadow-sm" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }} aria-labelledby="customer-name">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          <CustomerAvatar name={c.business_name} type={c.customer_type} size={56} />
          <div className="min-w-0">
            <h1 id="customer-name" className="text-2xl font-bold tracking-tight break-words" style={{ color: 'var(--text-primary)' }}>{c.business_name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <CustomerTypeBadge type={c.customer_type} />
              <CustomerStatusBadge status={c.status} />
              <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Customer since {formatDateShort(c.created_at)}</span>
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

      {/* Ways to reach them */}
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2.5 pt-4 text-[14px]" style={{ borderTop: '1px solid var(--border-color)' }}>
        <a href={`tel:+91${c.mobile}`} className="product-link inline-flex items-center gap-2 font-medium tabular-nums">
          <Phone size={15} aria-hidden="true" />{formatMobile(c.mobile)}
          {c.contact_person && <span className="font-normal" style={{ color: 'var(--text-muted)' }}>({c.contact_person})</span>}
        </a>
        {c.other_mobile && (
          <a href={`tel:+91${c.other_mobile}`} className="product-link inline-flex items-center gap-2 tabular-nums">
            <Phone size={15} aria-hidden="true" />{formatMobile(c.other_mobile)}
          </a>
        )}
        {c.email && (
          <a href={`mailto:${c.email}`} className="product-link inline-flex items-center gap-2 break-all">
            <Mail size={15} aria-hidden="true" />{c.email}
          </a>
        )}
        {place && (
          <span className="inline-flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <MapPin size={15} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />{place}{c.pincode ? ` ${c.pincode}` : ''}
          </span>
        )}
      </div>
    </section>
  )
}

'use client'

import Link from 'next/link'
import { Pencil, UserX, UserCheck, Users, Phone } from 'lucide-react'
import type { Customer } from '@/lib/types/database'
import { formatCurrency, formatMobile } from '@/lib/utils/format'
import { EmptyState } from '@/components/shared/EmptyState'
import { CustomerTypeBadge, CustomerStatusBadge, CustomerAvatar } from './CustomerTypeBadge'

/** Money owed by one customer, from v_customer_financial_summary. */
export interface CustomerDues {
  pending_amount: number
  pending_orders: number
  total_ordered: number
}

interface CustomerTableProps {
  customers: Customer[]
  loading: boolean
  /** Undefined while the summary is loading. */
  dues: Record<string, CustomerDues> | undefined
  onEdit: (customer: Customer) => void
  onToggleStatus: (customer: Customer) => void
  /** True when a search or filter is narrowing the list. */
  filtered?: boolean
  onClearFilters?: () => void
  emptyAction?: React.ReactNode
}

const HEADERS: { label: string; align?: 'right' }[] = [
  { label: 'Customer' },
  { label: 'Type' },
  { label: 'Contact' },
  { label: 'Location' },
  { label: 'Dues', align: 'right' },
  { label: 'Actions', align: 'right' },
]

function Dues({ d }: { d: CustomerDues | undefined | null }) {
  if (d === undefined) return <span className="skeleton inline-block rounded" style={{ width: 70, height: 14 }} />
  if (!d || d.pending_amount <= 0) {
    return <span className="text-[13px] font-medium" style={{ color: 'var(--success-text)' }}>No dues</span>
  }
  return (
    <span className="block">
      <span className="block text-[14px] font-semibold tabular-nums" style={{ color: 'var(--danger-text)' }}>{formatCurrency(d.pending_amount)}</span>
      {d.pending_orders > 0 && (
        <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {d.pending_orders === 1 ? '1 open order' : `${d.pending_orders} open orders`}
        </span>
      )}
    </span>
  )
}

function RowActions({ c, onEdit, onToggleStatus }: { c: Customer; onEdit: (c: Customer) => void; onToggleStatus: (c: Customer) => void }) {
  const active = c.status === 'Active'
  return (
    <div className="flex items-center justify-end gap-1">
      <button id={`edit-customer-${c.id}`} type="button" onClick={() => onEdit(c)} className="row-icon-btn" aria-label={`Edit ${c.business_name}`} title="Edit customer">
        <Pencil size={16} aria-hidden="true" />
      </button>
      <button
        id={`status-customer-${c.id}`}
        type="button"
        onClick={() => onToggleStatus(c)}
        className={`row-icon-btn${active ? ' row-icon-btn--danger' : ''}`}
        aria-label={`${active ? 'Deactivate' : 'Reactivate'} ${c.business_name}`}
        title={active ? 'Deactivate customer' : 'Reactivate customer'}
      >
        {active ? <UserX size={16} aria-hidden="true" /> : <UserCheck size={16} aria-hidden="true" />}
      </button>
    </div>
  )
}

function place(c: Customer) {
  return [c.city, c.district && c.district !== c.city ? c.district : null].filter(Boolean).join(', ')
}

export function CustomerTable({ customers, loading, dues, onEdit, onToggleStatus, filtered = false, onClearFilters, emptyAction }: CustomerTableProps) {
  if (!loading && customers.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={filtered ? 'No customers match' : 'No customers yet'}
        description={filtered ? 'Try another name, mobile number or city, or clear the filters.' : 'Add the pharmacies, hospitals and clinics you supply to, so you can raise orders and track their dues.'}
        action={filtered && onClearFilters ? <button type="button" className="btn-outline" onClick={onClearFilters}>Clear Filters</button> : emptyAction}
      />
    )
  }

  return (
    <>
      {/* Desktop and tablet: table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse" style={{ minWidth: 860 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
              {HEADERS.map((h) => (
                <th key={h.label} scope="col" className="micro-label px-4 py-3 whitespace-nowrap first:pl-5 last:pr-5" style={{ textAlign: h.align ?? 'left' }}>
                  {h.label === 'Actions' ? <span className="sr-only">Actions</span> : h.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td className="pl-5 pr-4 py-3"><div className="flex items-center gap-3"><span className="skeleton rounded-xl" style={{ width: 40, height: 40 }} /><span className="grid gap-1.5"><span className="skeleton rounded" style={{ width: 160, height: 14 }} /><span className="skeleton rounded" style={{ width: 100, height: 11 }} /></span></div></td>
                    {[70, 110, 100, 70, 60].map((w, j) => <td key={j} className="px-4 py-3"><span className="skeleton block rounded" style={{ width: w, height: 14, marginLeft: j >= 3 ? 'auto' : undefined }} /></td>)}
                  </tr>
                ))
              : customers.map((c) => {
                  const inactive = c.status === 'Inactive'
                  return (
                    <tr key={c.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)', opacity: inactive ? 0.75 : 1 }}>
                      <td className="pl-5 pr-4 py-3" style={{ maxWidth: 320 }}>
                        <div className="flex items-center gap-3 min-w-0">
                          <CustomerAvatar name={c.business_name} type={c.customer_type} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <Link href={`/customers/${c.id}`} className="product-link block truncate text-[14px] font-semibold" title={`Open ${c.business_name}`}>
                                {c.business_name}
                              </Link>
                              {inactive && <CustomerStatusBadge status="Inactive" />}
                            </div>
                            <p className="truncate text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{c.contact_person || c.incharge || '—'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3"><CustomerTypeBadge type={c.customer_type} size="sm" /></td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <a href={`tel:+91${c.mobile}`} className="product-link text-[13.5px] tabular-nums" aria-label={`Call ${c.business_name} on ${formatMobile(c.mobile)}`}>
                          {formatMobile(c.mobile)}
                        </a>
                        {c.other_mobile && <p className="text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>{formatMobile(c.other_mobile)}</p>}
                      </td>
                      <td className="px-4 py-3" style={{ maxWidth: 200 }}>
                        <p className="truncate text-[13.5px]" style={{ color: 'var(--text-primary)' }}>{place(c) || '—'}</p>
                        <p className="truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>{c.state || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap"><Dues d={dues ? dues[c.id] ?? null : undefined} /></td>
                      <td className="pl-4 pr-5 py-3"><RowActions c={c} onEdit={onEdit} onToggleStatus={onToggleStatus} /></td>
                    </tr>
                  )
                })}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per customer */}
      <ul className="md:hidden">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <li key={i} className="flex gap-3 px-4 py-3.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <span className="skeleton rounded-xl" style={{ width: 40, height: 40 }} />
                <span className="grid gap-1.5 flex-1"><span className="skeleton rounded" style={{ width: '70%', height: 14 }} /><span className="skeleton rounded" style={{ width: '45%', height: 11 }} /></span>
              </li>
            ))
          : customers.map((c) => (
              <li key={c.id} className="flex items-start gap-3 px-4 py-3.5" style={{ borderBottom: '1px solid var(--border-color)', opacity: c.status === 'Inactive' ? 0.75 : 1 }}>
                <CustomerAvatar name={c.business_name} type={c.customer_type} />
                <div className="min-w-0 flex-1">
                  <Link href={`/customers/${c.id}`} className="product-link block text-[14.5px] font-semibold leading-snug">{c.business_name}</Link>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <CustomerTypeBadge type={c.customer_type} size="sm" />
                    {c.status === 'Inactive' && <CustomerStatusBadge status="Inactive" />}
                    <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{place(c) || c.state || ''}</span>
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-3">
                    <a href={`tel:+91${c.mobile}`} className="inline-flex items-center gap-1.5 min-h-10 text-[13.5px] font-medium tabular-nums" style={{ color: 'var(--teal-500)' }}>
                      <Phone size={14} aria-hidden="true" />{formatMobile(c.mobile)}
                    </a>
                    <div className="text-right"><Dues d={dues ? dues[c.id] ?? null : undefined} /></div>
                  </div>
                </div>
                <div className="-mr-1 -mt-1"><RowActions c={c} onEdit={onEdit} onToggleStatus={onToggleStatus} /></div>
              </li>
            ))}
      </ul>
    </>
  )
}

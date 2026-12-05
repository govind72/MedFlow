'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { Pencil, Trash2, Truck, ShoppingCart, CheckCircle, CheckCircle2, Loader2, MessageCircle } from 'lucide-react'
import type { OrderManagement, OrderStep } from '@/lib/types/database'
import { BUILTIN_FLAG, isStepDone, stepKey } from '@/lib/orderSteps'
import type { OrdersTab, PendingFilter } from '@/hooks/useOrders'
import { formatCurrency, formatDate, formatDateLong } from '@/lib/utils/format'
import { StatusIcon } from '@/components/dashboard/StatusIcon'
import { PaymentBadge } from '@/components/dashboard/PaymentBadge'
import { CustomerTypeBadge } from '@/components/customers/CustomerTypeBadge'
import type { CustomerType } from '@/lib/utils/format'

interface OrdersTableProps {
  orders: OrderManagement[]
  loading: boolean
  activeTab: OrdersTab
  pendingFilter?: PendingFilter
  onEdit: (order: OrderManagement) => void
  onDelete: (order: OrderManagement) => void
  onSettlePayment: (order: OrderManagement) => void
  /** Send the order's details to the customer on WhatsApp. */
  onWhatsApp: (order: OrderManagement) => void
  onToggleFlag: (orderId: string, flag: string, value: boolean) => void
  /** Tick or untick a custom step. */
  onToggleStep: (orderId: string, stepId: string, value: boolean) => void
  /** Switched-on order steps, in order. */
  steps: OrderStep[]
  onCompleteOrder: (order: OrderManagement) => void
  updatingOrderId: string | null
}

const COMPLETED_HEADERS = ['Bill & Date', 'Customer', 'Logistics', 'Completed On', 'Amount', 'Payment', 'Actions']
const ALL_HEADERS = ['Bill & Date', 'Customer', 'Logistics', 'Status', 'Progress', 'Amount', 'Actions']

function ProgressChip({ label, done }: { label: string; done: boolean }) {
  return (
    <span
      title={`${label}: ${done ? 'done' : 'pending'}`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '9999px', whiteSpace: 'nowrap', background: done ? 'var(--success-bg, rgba(16,185,129,0.12))' : 'var(--bg-subtle)', color: done ? 'var(--success)' : 'var(--text-muted)', border: `1px solid ${done ? 'transparent' : 'var(--border-color)'}` }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: done ? 'var(--success)' : 'var(--text-muted)', opacity: done ? 1 : 0.5 }} />
      {label}
    </span>
  )
}

/** Row action: send the order on WhatsApp. A small dot shows it was sent before. */
function WhatsAppButton({ order, onClick }: { order: OrderManagement; onClick: () => void }) {
  const sent = !!order.whatsapp_sent_at
  const label = `Send order ${order.bill_number || ''} on WhatsApp${sent ? ' (sent before)' : ''}`.replace('  ', ' ')
  return (
    <button type="button" onClick={onClick} title={sent ? 'Sent on WhatsApp. Send again' : 'Send on WhatsApp'} aria-label={label}
      className="row-icon-btn relative" style={{ width: 32, height: 32 }}>
      <MessageCircle size={15} aria-hidden="true" />
      {sent && <span aria-hidden="true" className="absolute right-1 top-1 h-2 w-2 rounded-full" style={{ background: 'var(--success)', border: '1.5px solid var(--bg-card)' }} />}
    </button>
  )
}

function SkeletonRow({ cols }: { cols: number }) {
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} style={{ padding: '14px 16px' }}>
          <div style={{ width: i === 1 ? '120px' : '70px', height: 14, borderRadius: 4, background: 'var(--bg-subtle)', animation: 'ord-shimmer 1.5s ease-in-out infinite', animationDelay: `${i * 0.05}s` }} />
          {(i === 0 || i === 1) && <div style={{ width: '60px', height: 11, borderRadius: 4, background: 'var(--bg-subtle)', animation: 'ord-shimmer 1.5s ease-in-out infinite', marginTop: '6px' }} />}
        </td>
      ))}
    </tr>
  )
}

export function OrdersTable({ orders, loading, activeTab, pendingFilter = 'all', onEdit, onDelete, onSettlePayment, onWhatsApp, onToggleFlag, onToggleStep, steps, onCompleteOrder, updatingOrderId }: OrdersTableProps) {
  const router = useRouter()
  const { userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  const isEmpty = !loading && orders.length === 0
  const pendingHeaders = ['Bill & Date', 'Customer', 'Logistics', ...steps.map(st => st.name), 'Amount', 'Actions']
  const headers = activeTab === 'Pending' ? pendingHeaders : activeTab === 'All' ? ALL_HEADERS : COMPLETED_HEADERS
  const filterStep = pendingFilter === 'all' ? null : steps.find(st => stepKey(st) === pendingFilter) ?? null
  const highlightHeader = activeTab === 'Pending' ? filterStep?.name ?? null : null
  const pendingEmpty = filterStep ? `No orders waiting on ${filterStep.name.toLowerCase()}` : 'No pending orders'
  const cols = headers.length

  return (
    <div style={{ background: 'var(--bg-card)', borderRadius: '16px', border: '1px solid var(--border-color)', boxShadow: '0 1px 2px rgba(15,23,42,0.05)', overflow: 'hidden' }}>
      <style>{`
        @keyframes ord-shimmer { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.9; } }
        @keyframes pulse-complete {
          0% { box-shadow: 0 0 0 0 rgba(16,185,129,0.4); }
          70% { box-shadow: 0 0 0 8px rgba(16,185,129,0); }
          100% { box-shadow: 0 0 0 0 rgba(16,185,129,0); }
        }
      `}</style>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: activeTab === 'Pending' ? `${700 + steps.length * 110}px` : activeTab === 'All' ? '900px' : '750px', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
              {headers.map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, color: h === highlightHeader ? 'var(--teal-500)' : 'var(--text-secondary)', background: h === highlightHeader ? 'var(--teal-50)' : undefined, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} cols={cols} />)
            ) : isEmpty ? (
              <tr>
                <td colSpan={cols}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '56px 24px', gap: '12px' }}>
                    {activeTab !== 'Completed'
                      ? <ShoppingCart size={48} style={{ color: 'var(--text-muted)' }} />
                      : <CheckCircle2 size={48} style={{ color: 'var(--success)', opacity: 0.4 }} />}
                    <p style={{ fontSize: '16px', fontWeight: 500, color: 'var(--text-primary)', margin: 0 }}>
                      {activeTab === 'Pending' ? pendingEmpty : activeTab === 'All' ? 'No orders yet' : 'No completed orders yet'}
                    </p>
                    <p style={{ fontSize: '14px', color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>
                      {activeTab === 'Pending' && pendingFilter !== 'all'
                        ? 'Nothing is stuck at this step right now'
                        : activeTab !== 'Completed'
                        ? 'Create a new order using the button above'
                        : 'Orders will appear here once all steps are done and payment is received'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              orders.map((order, idx) => {
                const isUpdating = updatingOrderId === order.order_id
                const rowBg = isUpdating ? 'var(--teal-50)' : 'transparent'
                return (
                  <tr key={order.order_id}
                    style={{ borderBottom: idx < orders.length - 1 ? '1px solid var(--border-color)' : 'none', background: rowBg, opacity: isUpdating ? 0.8 : 1, transition: 'background 150ms', verticalAlign: 'middle' }}
                    onMouseEnter={e => { if (!isUpdating) e.currentTarget.style.background = 'var(--bg-subtle)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = rowBg }}>

                    {/* Col 1 — Bill & Date */}
                    <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {isUpdating && <Loader2 size={12} style={{ color: 'var(--teal-500)', animation: 'spin 1s linear infinite' }} />}
                        <p style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)', margin: 0 }}>{order.bill_number || 'N/A'}</p>
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{formatDate(order.order_date)}</p>
                    </td>

                    {/* Col 2 — Customer */}
                    <td style={{ padding: '14px 16px' }}>
                      <button type="button" onClick={() => router.push(`/customers/${order.customer_id}`)} className="product-link text-left"
                        style={{ fontSize: '14px', fontWeight: 600, background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                        {order.customer_name}
                      </button>
                      {(order.customer_city || order.customer_state) && (
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0' }}>
                          {order.customer_city}{order.customer_state ? `, ${order.customer_state}` : ''}
                        </p>
                      )}
                      {order.staff_name && (
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0' }}>
                          MR{' '}
                          {isAdmin && order.staff_id
                            ? <Link href={`/staff/${order.staff_id}`} className="product-link font-semibold" style={{ fontSize: '12px' }}>{order.staff_name}</Link>
                            : <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{order.staff_name}</span>}
                        </p>
                      )}
                      {activeTab !== 'Completed' && order.customer_type && (
                        <CustomerTypeBadge type={order.customer_type as CustomerType} size="sm" />
                      )}
                    </td>

                    {/* Col 3 — Logistics */}
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Truck size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                          {order.logistics_company_name || 'Not shipped'}
                          {order.logistics_service_name && <span style={{ color: 'var(--text-muted)' }}> · {order.logistics_service_name}</span>}
                        </span>
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0', fontStyle: 'italic' }}>
                        {order.courier_details || 'Self Pickup'}
                      </p>
                    </td>

                    {activeTab === 'Pending' ? (
                      <>
                        {/* One column per switched-on step, in the business's order */}
                        {steps.map(st => {
                          const done = isStepDone(order, st)
                          if (st.builtin === 'payment') {
                            return (
                              <td key={st.id} style={{ padding: '14px 16px', textAlign: 'center' }}>
                                <button type="button"
                                  onClick={() => onSettlePayment(order)}
                                  title={order.bill_cleared ? 'View payment details' : 'Click to record payment'}
                                  aria-label={`${st.name}: ${order.bill_cleared ? 'view payment details' : 'record payment'}`}
                                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', borderRadius: '6px', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '4px', transition: 'all 150ms' }}
                                  onMouseEnter={e => e.currentTarget.style.boxShadow = '0 0 0 3px rgba(13,115,119,0.2)'}
                                  onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>
                                  <StatusIcon value={order.bill_cleared} size="sm" />
                                  <PaymentBadge status={order.payment_status} />
                                </button>
                              </td>
                            )
                          }
                          const toggle = () => {
                            if (isUpdating) return
                            if (st.builtin && st.builtin !== 'payment') onToggleFlag(order.order_id, BUILTIN_FLAG[st.builtin], !done)
                            else onToggleStep(order.order_id, st.id, !done)
                          }
                          return (
                            <td key={st.id} style={{ padding: '14px 16px', textAlign: 'center' }}>
                              <button type="button"
                                onClick={toggle}
                                disabled={isUpdating}
                                title={done ? `Click to mark ${st.name} as not done` : `Click to mark ${st.name} as done`}
                                aria-label={`${st.name}: ${done ? 'done' : 'not done'}`}
                                aria-pressed={done}
                                style={{ background: 'none', border: 'none', cursor: isUpdating ? 'not-allowed' : 'pointer', padding: '4px', borderRadius: '6px', display: 'inline-flex', transition: 'all 150ms' }}
                                onMouseEnter={e => { if (!isUpdating) e.currentTarget.style.boxShadow = '0 0 0 3px rgba(13,115,119,0.15)' }}
                                onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>
                                <StatusIcon value={done} size="sm" />
                              </button>
                            </td>
                          )
                        })}

                        {/* Col 8 — Amount */}
                        <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                          <p style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>{formatCurrency(order.total_amount)}</p>
                          {order.amount_received > 0 && order.amount_received < order.total_amount ? (
                            <>
                              <p style={{ fontSize: '12px', color: 'var(--success)', margin: '2px 0 0' }}>Rcvd: {formatCurrency(order.amount_received)}</p>
                              <p style={{ fontSize: '12px', color: 'var(--danger)', margin: '2px 0 0' }}>Due: {formatCurrency(order.balance_due)}</p>
                            </>
                          ) : order.amount_received === 0 ? (
                            <span style={{ display: 'inline-block', marginTop: '4px', fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '9999px', background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>Unpaid</span>
                          ) : null}
                        </td>

                        {/* Col 9 — Actions */}
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-start' }}>
                            {order.is_completable && (
                              <button type="button" onClick={() => onCompleteOrder(order)}
                                style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '8px', border: 'none', background: 'var(--success)', color: '#ffffff', cursor: 'pointer', fontSize: '12px', fontWeight: 600, whiteSpace: 'nowrap', animation: 'pulse-complete 2s infinite' }}>
                                <CheckCircle size={14} />
                                Complete
                              </button>
                            )}
                            <div style={{ display: 'flex', gap: '4px' }}>
                              <WhatsAppButton order={order} onClick={() => onWhatsApp(order)} />
                              <button type="button" onClick={() => onEdit(order)} title="Edit order" aria-label={`Edit order ${order.bill_number || ''}`.trim()}
                                className="row-icon-btn" style={{ width: 32, height: 32 }}>
                                <Pencil size={15} aria-hidden="true" />
                              </button>
                              <button type="button" onClick={() => onDelete(order)} title="Delete order" aria-label={`Delete order ${order.bill_number || ''}`.trim()}
                                className="row-icon-btn row-icon-btn--danger" style={{ width: 32, height: 32 }}>
                                <Trash2 size={15} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </td>
                      </>
                    ) : activeTab === 'All' ? (
                      <>
                        {/* Col 4 — Status */}
                        <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                          {order.order_status === 'Completed' ? (
                            <>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: 600, padding: '3px 10px', borderRadius: '9999px', background: 'var(--success-bg, rgba(16,185,129,0.12))', color: 'var(--success)' }}>
                                <CheckCircle2 size={12} /> Completed
                              </span>
                              {order.completed_at && (
                                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>{formatDate(order.completed_at)}</p>
                              )}
                            </>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: 600, padding: '3px 10px', borderRadius: '9999px', background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>
                              <ShoppingCart size={12} /> Pending
                            </span>
                          )}
                        </td>

                        {/* Col 5 — Progress */}
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', maxWidth: '220px' }}>
                            {steps.map(st => <ProgressChip key={st.id} label={st.name} done={isStepDone(order, st)} />)}
                          </div>
                        </td>

                        {/* Col 6 — Amount */}
                        <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                          <p style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>{formatCurrency(order.total_amount)}</p>
                          <div style={{ marginTop: '4px' }}><PaymentBadge status={order.payment_status} /></div>
                        </td>

                        {/* Col 7 — Actions */}
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <WhatsAppButton order={order} onClick={() => onWhatsApp(order)} />
                            {(order.order_status === 'Pending' || isAdmin) && (
                              <button type="button" onClick={() => onEdit(order)} title="Edit order" aria-label={`Edit order ${order.bill_number || ''}`.trim()}
                                className="row-icon-btn" style={{ width: 32, height: 32 }}>
                                <Pencil size={15} aria-hidden="true" />
                              </button>
                            )}
                            <button type="button" onClick={() => onDelete(order)} title="Delete order" aria-label={`Delete order ${order.bill_number || ''}`.trim()}
                                className="row-icon-btn row-icon-btn--danger" style={{ width: 32, height: 32 }}>
                                <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        {/* Col 4 — Completed On */}
                        <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <CheckCircle2 size={14} style={{ color: 'var(--success)' }} />
                            <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--success)' }}>
                              {order.completed_at ? formatDateLong(order.completed_at) : '—'}
                            </span>
                          </div>
                        </td>

                        {/* Col 5 — Amount */}
                        <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                          <p style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>{formatCurrency(order.total_amount)}</p>
                        </td>

                        {/* Col 6 — Payment */}
                        <td style={{ padding: '14px 16px' }}>
                          <PaymentBadge status={order.payment_status} />
                        </td>

                        {/* Actions: WhatsApp, MR and commission (owners and admins), delete */}
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ display: 'flex', gap: '4px' }}>
                          <WhatsAppButton order={order} onClick={() => onWhatsApp(order)} />
                          {isAdmin && (
                            <button type="button" onClick={() => onEdit(order)} title="Change MR or commission" aria-label={`Change MR or commission on order ${order.bill_number || ''}`.trim()}
                              className="row-icon-btn" style={{ width: 32, height: 32 }}>
                              <Pencil size={15} aria-hidden="true" />
                            </button>
                          )}
                          <button type="button" onClick={() => onDelete(order)} title="Delete order" aria-label={`Delete order ${order.bill_number || ''}`.trim()}
                                className="row-icon-btn row-icon-btn--danger" style={{ width: 32, height: 32 }}>
                                <Trash2 size={15} aria-hidden="true" />
                          </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

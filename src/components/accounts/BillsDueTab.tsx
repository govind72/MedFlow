'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, MessageCircle, Wallet } from 'lucide-react'
import { EmptyState } from '@/components/shared/EmptyState'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { type OpenItem, fetchOpenItems, fmtDate, money, reminderText, whatsappLink } from '@/lib/accounts'

const TYPE = { bill: 'Bill', debit_note: 'Debit note', opening: 'Opening' } as const

export function ageTone(days: number, overdue: number) {
  if (overdue > 60 || days > 90) return { bg: 'var(--danger-bg)', fg: 'var(--danger-text)' }
  if (overdue > 0) return { bg: 'var(--warning-bg)', fg: 'var(--warning-text)' }
  return { bg: 'var(--success-bg)', fg: 'var(--success-text)' }
}

/** Every bill and debit note that still has money to collect, oldest first. */
export function BillsDueTab({ customerId, customerName, mobile, refreshKey, onCount, onReceive }: {
  customerId: string; customerName: string; mobile?: string | null; refreshKey?: number
  onCount?: (n: number) => void; onReceive: (orderId?: string) => void
}) {
  const { businessName } = useBusinessContext()
  const [items, setItems] = useState<OpenItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    fetchOpenItems(customerId).then(list => {
      if (cancelled) return
      setItems(list); setLoading(false); onCount?.(list.length)
    })
    return () => { cancelled = true }
  }, [customerId, refreshKey, onCount])

  if (loading) return <div className="grid gap-2 p-5">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
  if (items.length === 0) return <EmptyState icon={CheckCircle2} title="Nothing due" description="Every bill for this customer is fully paid." />

  const total = items.reduce((s, i) => s + i.due, 0)
  const overdue = items.filter(i => i.days_overdue > 0)
  const text = reminderText({ businessName, customerName, items: overdue.length ? overdue : items, total })

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
        <p className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
          <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{money(total)}</strong> due on {items.length} {items.length === 1 ? 'item' : 'items'}
          {overdue.length > 0 && <>, <strong className="tabular-nums" style={{ color: 'var(--danger-text)' }}>{money(overdue.reduce((s, i) => s + i.due, 0))}</strong> overdue</>}
        </p>
        <div className="flex gap-2">
          <a href={whatsappLink(mobile, text)} target="_blank" rel="noreferrer" className="btn-outline" style={{ height: 36 }}>
            <MessageCircle size={15} aria-hidden="true" />Send Reminder
          </a>
          <button type="button" className="btn-primary" style={{ height: 36 }} onClick={() => onReceive()}>
            <Wallet size={15} aria-hidden="true" />Record Receipt
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse" style={{ minWidth: 700 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
              <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Document</th>
              <th scope="col" className="micro-label px-3 py-2.5 text-left">Date</th>
              <th scope="col" className="micro-label px-3 py-2.5 text-left">Due by</th>
              <th scope="col" className="micro-label px-3 py-2.5 text-right">Amount</th>
              <th scope="col" className="micro-label px-3 py-2.5 text-right">Due</th>
              <th scope="col" className="micro-label px-3 py-2.5 text-left">Age</th>
              <th scope="col" className="micro-label pl-3 pr-5 py-2.5 text-right"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map(it => {
              const tone = ageTone(it.age_days, it.days_overdue)
              return (
                <tr key={it.item_id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td className="pl-5 pr-3 py-2.5 whitespace-nowrap">
                    {it.item_type === 'bill' && it.doc_no
                      ? <Link href={`/orders?q=${encodeURIComponent(it.doc_no)}`} className="product-link font-mono text-[13px] font-semibold">{it.doc_no}</Link>
                      : <span className="font-mono text-[13px] font-semibold">{it.doc_no ?? '—'}</span>}
                    {it.item_type !== 'bill' && <span className="ml-2 text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>{TYPE[it.item_type]}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-[13.5px] whitespace-nowrap tabular-nums">{fmtDate(it.doc_date)}</td>
                  <td className="px-3 py-2.5 text-[13.5px] whitespace-nowrap tabular-nums" style={{ color: it.days_overdue > 0 ? 'var(--danger-text)' : 'var(--text-secondary)' }}>{fmtDate(it.due_date)}</td>
                  <td className="px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>{money(it.amount)}</td>
                  <td className="px-3 py-2.5 text-right text-[13.5px] font-semibold tabular-nums whitespace-nowrap">{money(it.due)}</td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase whitespace-nowrap" style={{ background: tone.bg, color: tone.fg }}>
                      {it.days_overdue > 0 ? `${it.days_overdue} days overdue` : `${Math.max(0, it.age_days)} days`}
                    </span>
                  </td>
                  <td className="pl-3 pr-5 py-2.5 text-right">
                    {it.item_type === 'bill' && (
                      <button type="button" className="row-icon-btn" style={{ width: 32, height: 32 }} onClick={() => onReceive(it.item_id)}
                        aria-label={`Record receipt for ${it.doc_no ?? 'this bill'}`} title="Record receipt for this bill">
                        <Wallet size={15} aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

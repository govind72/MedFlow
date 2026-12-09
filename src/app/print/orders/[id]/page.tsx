'use client'

import React, { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { Customer, OrderManagement } from '@/lib/types/database'
import { useLookups } from '@/contexts/LookupsContext'
import { PrintDocument, PartyBlock, printTh, printTd } from '@/components/accounts/PrintDocument'
import { fmtDate, money, round2, todayIso } from '@/lib/accounts'
import { isStepDone } from '@/lib/orderSteps'
import { attachStepProgress } from '@/lib/orderExport'

type Status = 'All' | 'Pending' | 'Completed'

/** Every order of one customer on A4: bill, amount, what's been received and which steps are done. */
export default function CustomerOrdersPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  return <Suspense><Orders id={id} /></Suspense>
}

function Orders({ id }: { id: string }) {
  const sp = useSearchParams()
  const raw = sp.get('status')
  const status: Status = raw === 'Pending' || raw === 'Completed' ? raw : 'All'
  const { activeOrderSteps } = useLookups()
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [orders, setOrders] = useState<OrderManagement[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    let q = sb.from('v_order_management').select('*').eq('customer_id', id).order('order_date', { ascending: false })
    if (status !== 'All') q = q.eq('order_status', status)
    Promise.all([sb.from('customers').select('*').eq('id', id).single(), q]).then(async ([c, o]) => {
      if (c.error || !c.data) setError('Customer not found.')
      else if (o.error) setError(o.error.message)
      else {
        const rows = (o.data ?? []) as OrderManagement[]
        await attachStepProgress(rows)
        setCustomer(c.data as Customer)
        setOrders(rows)
      }
      setLoading(false)
    })
  }, [id, status])

  const totals = useMemo(() => {
    const amount = round2(orders.reduce((s, o) => s + Number(o.total_amount), 0))
    const balance = round2(orders.reduce((s, o) => s + Number(o.balance_due), 0))
    return { amount, balance, received: round2(amount - balance), pending: orders.filter(o => o.order_status === 'Pending').length }
  }, [orders])

  const title = status === 'All' ? 'Order Details' : `${status} Orders`

  return (
    <PrintDocument title={title} docNo={customer?.business_name ?? null} docDate={`As on ${fmtDate(todayIso())}`} loading={loading} error={error} signature={false}
      footerNote="Balance is the bill amount less receipts and credit notes set against it.">
      {customer && (
        <>
          <PartyBlock label="Customer" c={customer} />

          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            {([
              ['Orders', String(orders.length)],
              ['Billed', money(totals.amount)],
              ['Received', money(totals.received)],
              ['Balance', money(totals.balance)],
            ] as const).map(([l, v]) => (
              <div key={l} className="rounded-md py-2" style={{ border: '1px solid #cbd5e1' }}>
                <div className="text-[10px] font-bold uppercase" style={{ color: '#64748b' }}>{l}</div>
                <div className="text-[14px] font-bold tabular-nums" style={{ color: l === 'Balance' && totals.balance > 0 ? '#be123c' : undefined }}>{v}</div>
              </div>
            ))}
          </div>

          {orders.length === 0 ? (
            <p className="mt-6" style={{ color: '#64748b' }}>No {status === 'All' ? '' : `${status.toLowerCase()} `}orders for this customer.</p>
          ) : (
            <table className="mt-5 w-full border-collapse tabular-nums">
              <thead>
                <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                  <th className={printTh}>Bill</th><th className={printTh}>Date</th>
                  <th className={`${printTh} text-right`}>Amount</th><th className={`${printTh} text-right`}>Received</th><th className={`${printTh} text-right`}>Balance</th>
                  <th className={printTh}>Steps</th><th className={printTh}>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map(o => {
                  const done = activeOrderSteps.filter(s => isStepDone(o, s)).map(s => s.name)
                  const left = activeOrderSteps.filter(s => !isStepDone(o, s)).map(s => s.name)
                  return (
                    <tr key={o.order_id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td className={`${printTd} font-mono whitespace-nowrap`}>
                        {o.bill_number || '—'}
                        {o.logistics_company_name && <div className="font-sans text-[10.5px]" style={{ color: '#64748b' }}>via {o.logistics_company_name}{o.courier_details ? `, ${o.courier_details}` : ''}</div>}
                      </td>
                      <td className={`${printTd} whitespace-nowrap`}>{fmtDate(o.order_date)}</td>
                      <td className={`${printTd} text-right whitespace-nowrap`}>{money(Number(o.total_amount))}</td>
                      <td className={`${printTd} text-right whitespace-nowrap`}>{money(round2(Number(o.total_amount) - Number(o.balance_due)))}</td>
                      <td className={`${printTd} text-right whitespace-nowrap font-semibold`}>{Number(o.balance_due) > 0 ? money(Number(o.balance_due)) : '—'}</td>
                      <td className={`${printTd} text-[11px]`}>
                        {left.length === 0 ? 'All done' : <>Done: {done.join(', ') || 'none'}<br /><span style={{ color: '#be123c' }}>Left: {left.join(', ')}</span></>}
                      </td>
                      <td className={`${printTd} whitespace-nowrap`}>
                        {o.order_status}
                        {o.completed_at && <div className="text-[10.5px]" style={{ color: '#64748b' }}>{fmtDate(o.completed_at.slice(0, 10))}</div>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: '1.5px solid #0f172a', fontWeight: 700 }}>
                  <td className={printTd} colSpan={2}>Total, {orders.length} {orders.length === 1 ? 'order' : 'orders'}</td>
                  <td className={`${printTd} text-right`}>{money(totals.amount)}</td>
                  <td className={`${printTd} text-right`}>{money(totals.received)}</td>
                  <td className={`${printTd} text-right`}>{money(totals.balance)}</td>
                  <td className={printTd} colSpan={2}>{totals.pending ? `${totals.pending} pending` : ''}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </>
      )}
    </PrintDocument>
  )
}

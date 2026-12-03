'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ShoppingBag, Tag, BookOpen, ListChecks, ReceiptIndianRupee, Wallet, FileMinus2, FilePlus2, ArrowRightLeft, Scale, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { Customer } from '@/lib/types/database'
import { AddEditCustomerModal, customerPayload, type CustomerFormData } from '@/components/customers/AddEditCustomerModal'
import { DeleteCustomerDialog } from '@/components/customers/DeleteCustomerDialog'
import { CustomerHeader } from '@/components/customers/detail/CustomerHeader'
import { AccountsMoneyRow } from '@/components/accounts/AccountsMoneyRow'
import { CustomerDetailsCard } from '@/components/customers/detail/CustomerDetailsCard'
import { OrderHistoryTab } from '@/components/customers/detail/OrderHistoryTab'
import { LedgerTab } from '@/components/accounts/LedgerTab'
import { BillsDueTab } from '@/components/accounts/BillsDueTab'
import { ReceiptsNotesTab } from '@/components/accounts/ReceiptsNotesTab'
import { RecordReceiptModal } from '@/components/accounts/RecordReceiptModal'
import { NoteModal } from '@/components/accounts/NoteModal'
import { CreditTermsModal } from '@/components/accounts/CreditTermsModal'
import { type CustomerBalance, fetchCustomerBalance } from '@/lib/accounts'
import { InvoiceModal } from '@/components/invoices/InvoiceModal'
import { MedicinePricesTab } from '@/components/customers/detail/MedicinePricesTab'

type TabKey = 'ledger' | 'due' | 'orders' | 'vouchers' | 'prices'
const TABS: { key: TabKey; label: string; Icon: typeof ShoppingBag }[] = [
  { key: 'ledger', label: 'Ledger', Icon: BookOpen },
  { key: 'due', label: 'Bills Due', Icon: ListChecks },
  { key: 'orders', label: 'Orders', Icon: ShoppingBag },
  { key: 'vouchers', label: 'Receipts & Notes', Icon: ReceiptIndianRupee },
  { key: 'prices', label: 'Special Prices', Icon: Tag },
]

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  const router = useRouter()
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'

  const [customer, setCustomer] = useState<Customer | null>(null)
  const [balance, setBalance] = useState<CustomerBalance | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [receipt, setReceipt] = useState<{ mode: 'receipt' | 'adjust'; orderId?: string } | null>(null)
  const [note, setNote] = useState<'credit' | 'debit' | null>(null)
  const [termsOpen, setTermsOpen] = useState(false)
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabKey>('ledger')
  const [counts, setCounts] = useState<Partial<Record<TabKey, number>>>({})
  const [editOpen, setEditOpen] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const tabRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({ ledger: null, due: null, orders: null, vouchers: null, prices: null })

  const load = useCallback(async () => {
    const supabase = createClient()
    const [custRes, bal] = await Promise.all([
      supabase.from('customers').select('*').eq('id', id).single(),
      fetchCustomerBalance(id),
    ])
    if (custRes.error || !custRes.data) {
      toast.error('Customer not found.')
      router.push('/customers')
      return
    }
    setCustomer(custRes.data as Customer)
    setBalance(bal)
    setLoading(false)
  }, [id, router])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  // Tabs report their own counts once loaded.
  const setOrdersCount = useCallback((n: number) => setCounts((c) => ({ ...c, orders: n })), [])
  const setDueCount = useCallback((n: number) => setCounts((c) => ({ ...c, due: n })), [])
  const setVouchersCount = useCallback((n: number) => setCounts((c) => ({ ...c, vouchers: n })), [])
  const setLedgerCount = useCallback((n: number) => setCounts((c) => ({ ...c, ledger: n })), [])
  // After a receipt or note: reload the numbers and every money tab.
  const afterMoney = useCallback(() => { setRefreshKey(k => k + 1); load() }, [load])
  const setPricesCount = useCallback((n: number) => setCounts((c) => ({ ...c, prices: n })), [])

  async function handleUpdate(data: CustomerFormData) {
    if (!customer) return
    setSaving(true)
    const { error } = await createClient().from('customers').update(customerPayload(data)).eq('id', customer.id)
    setSaving(false)
    if (error) { toast.error(error.message || 'Failed to update customer'); return }
    toast.success('Customer updated.')
    setEditOpen(false)
    await load()
  }

  async function handleToggleStatus() {
    if (!customer) return
    const next = customer.status === 'Active' ? 'Inactive' : 'Active'
    setSaving(true)
    const { error } = await createClient().from('customers').update({ status: next }).eq('id', customer.id)
    setSaving(false)
    if (error) { toast.error(error.message || 'Failed to change customer status'); return }
    toast.success(next === 'Inactive' ? `${customer.business_name} deactivated.` : `${customer.business_name} reactivated.`)
    setStatusOpen(false)
    await load()
  }

  // Arrow keys move between tabs.
  function onTabKey(e: React.KeyboardEvent, i: number) {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = TABS[(i + d + TABS.length) % TABS.length].key
    setTab(next)
    tabRefs.current[next]?.focus()
  }

  const back = (
    <Link href="/customers" className="product-link inline-flex items-center gap-1.5 text-sm font-medium mb-4" style={{ color: 'var(--text-secondary)' }}>
      <ArrowLeft size={16} aria-hidden="true" /> Back to Customers
    </Link>
  )

  if (loading || !customer) {
    return (
      <div className="page-fade">
        {back}
        <div className="skeleton rounded-2xl" style={{ height: 170 }} />
        <div className="mt-4 grid gap-2.5 grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton rounded-2xl" style={{ height: 118 }} />)}</div>
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="skeleton rounded-2xl" style={{ height: 320 }} />
          <div className="skeleton rounded-2xl" style={{ height: 320 }} />
        </div>
      </div>
    )
  }

  return (
    <div className="page-fade">
      {back}

      <CustomerHeader customer={customer} onEdit={() => setEditOpen(true)} onToggleStatus={() => setStatusOpen(true)} />

      <div className="mt-4">
        <AccountsMoneyRow b={balance} loading={false} />
      </div>

      {/* Money actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2" role="toolbar" aria-label="Accounts">
        <button type="button" className="btn-primary" onClick={() => setReceipt({ mode: 'receipt' })}>
          <Wallet size={16} aria-hidden="true" />Record Receipt
        </button>
        <button type="button" className="btn-outline" onClick={() => setInvoiceOpen(true)}>
          <FileText size={16} aria-hidden="true" />New Invoice
        </button>
        <button type="button" className="btn-outline" onClick={() => setNote('credit')}>
          <FileMinus2 size={16} aria-hidden="true" />Credit Note
        </button>
        <button type="button" className="btn-outline" onClick={() => setNote('debit')}>
          <FilePlus2 size={16} aria-hidden="true" />Debit Note
        </button>
        {balance && balance.unused_credit > 0 && balance.outstanding > 0 && (
          <button type="button" className="btn-outline" onClick={() => setReceipt({ mode: 'adjust' })}>
            <ArrowRightLeft size={16} aria-hidden="true" />Adjust Advance
          </button>
        )}
        {isAdmin && (
          <button type="button" className="btn-outline sm:ml-auto" onClick={() => setTermsOpen(true)}>
            <Scale size={16} aria-hidden="true" />Credit Terms & MR
          </button>
        )}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        {/* History, payments and prices */}
        <section className="rounded-2xl overflow-hidden min-w-0" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
          <div role="tablist" aria-label="Customer records" className="flex gap-1 overflow-x-auto px-3 pt-2" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
            {TABS.map(({ key, label, Icon }, i) => {
              const on = tab === key
              return (
                <button
                  key={key}
                  ref={(el) => { tabRefs.current[key] = el }}
                  id={`tab-${key}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`panel-${key}`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setTab(key)}
                  onKeyDown={(e) => onTabKey(e, i)}
                  className="relative flex items-center gap-2 whitespace-nowrap px-3.5 py-3 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-t-lg"
                  style={{ fontWeight: on ? 700 : 500, color: on ? 'var(--teal-500)' : 'var(--text-secondary)' }}
                >
                  <Icon size={16} aria-hidden="true" />
                  {label}
                  {counts[key] != null && (
                    <span className="rounded-full px-1.5 py-px text-[11px] font-bold tabular-nums"
                      style={{ background: on ? 'var(--teal-50)' : 'var(--bg-card)', color: on ? 'var(--teal-500)' : 'var(--text-muted)', border: '1px solid var(--border-color)' }}>
                      {counts[key]}
                    </span>
                  )}
                  {on && <span aria-hidden="true" className="absolute inset-x-2 -bottom-px h-[3px] rounded-full" style={{ background: 'var(--teal-500)' }} />}
                </button>
              )
            })}
          </div>
          <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="pb-1">
            {tab === 'ledger' && <LedgerTab customerId={customer.id} customerName={customer.business_name} mobile={customer.mobile} refreshKey={refreshKey} onCount={setLedgerCount} />}
            {tab === 'due' && <BillsDueTab customerId={customer.id} customerName={customer.business_name} mobile={customer.mobile} refreshKey={refreshKey} onCount={setDueCount} onReceive={(orderId) => setReceipt({ mode: 'receipt', orderId })} />}
            {tab === 'orders' && <OrderHistoryTab customerId={customer.id} onCount={setOrdersCount} />}
            {tab === 'vouchers' && <ReceiptsNotesTab customerId={customer.id} refreshKey={refreshKey} onCount={setVouchersCount} onChanged={afterMoney} />}
            {tab === 'prices' && <MedicinePricesTab customerId={customer.id} businessId={businessId} customerName={customer.business_name} onCount={setPricesCount} />}
          </div>
        </section>

        <CustomerDetailsCard customer={customer} />
      </div>

      <RecordReceiptModal open={!!receipt} onClose={() => setReceipt(null)} customerId={customer.id} focusOrderId={receipt?.orderId} mode={receipt?.mode} onSaved={afterMoney} />
      <InvoiceModal open={invoiceOpen} onClose={() => setInvoiceOpen(false)} onSaved={afterMoney} initialCustomerId={customer.id} />
      <NoteModal open={!!note} onClose={() => setNote(null)} type={note ?? 'credit'} customerId={customer.id} onSaved={afterMoney} />
      {isAdmin && <CreditTermsModal open={termsOpen} onClose={() => setTermsOpen(false)} customerId={customer.id} customerName={customer.business_name} balance={balance} onSaved={afterMoney} />}
      <AddEditCustomerModal open={editOpen} onClose={() => setEditOpen(false)} onSave={handleUpdate} customer={customer} loading={saving} />
      <DeleteCustomerDialog
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        onConfirm={handleToggleStatus}
        customerName={customer.business_name}
        mode={customer.status === 'Inactive' ? 'reactivate' : 'deactivate'}
        loading={saving}
      />
    </div>
  )
}

'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ShoppingBag, Tag, BookOpen, ListChecks, ReceiptIndianRupee, Wallet, FileMinus2, FilePlus2, ArrowRightLeft, Landmark, FolderOpen, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { Customer } from '@/lib/types/database'
import { AddEditCustomerModal, customerPayload, type CustomerFormData } from '@/components/customers/AddEditCustomerModal'
import { DeleteCustomerDialog } from '@/components/customers/DeleteCustomerDialog'
import { CustomerProfileCard } from '@/components/customers/detail/CustomerProfileCard'
import { AccountsMoneyRow } from '@/components/accounts/AccountsMoneyRow'
import { OrderHistoryTab } from '@/components/customers/detail/OrderHistoryTab'
import { LedgerTab } from '@/components/accounts/LedgerTab'
import { BillsDueTab } from '@/components/accounts/BillsDueTab'
import { ReceiptsNotesTab } from '@/components/accounts/ReceiptsNotesTab'
import { RecordReceiptModal } from '@/components/accounts/RecordReceiptModal'
import { NoteModal } from '@/components/accounts/NoteModal'
import { CreditTermsModal } from '@/components/accounts/CreditTermsModal'
import { AssignMrModal } from '@/components/staff/AssignMrModal'
import { type CustomerBalance, fetchCustomerBalance } from '@/lib/accounts'
import { MedicinePricesTab } from '@/components/customers/detail/MedicinePricesTab'

type AccountTab = 'ledger' | 'due' | 'vouchers'
type RecordTab = 'orders' | 'prices'
type TabDef<K extends string> = { key: K; label: string; Icon: LucideIcon }

const ACCOUNT_TABS: TabDef<AccountTab>[] = [
  { key: 'ledger', label: 'Ledger', Icon: BookOpen },
  { key: 'due', label: 'Bills Due', Icon: ListChecks },
  { key: 'vouchers', label: 'Receipts & Notes', Icon: ReceiptIndianRupee },
]
const RECORD_TABS: TabDef<RecordTab>[] = [
  { key: 'orders', label: 'Orders', Icon: ShoppingBag },
  { key: 'prices', label: 'Special Prices', Icon: Tag },
]

/** Section title between the blocks of the page. */
function SectionTitle({ id, icon: Icon, title, sub, actions }: { id: string; icon: LucideIcon; title: string; sub: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-start gap-2.5">
        <Icon size={20} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: 'var(--teal-500)' }} />
        <div>
          <h2 id={id} className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
          <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{sub}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label={`${title} actions`}>{actions}</div>}
    </div>
  )
}

/** A tabbed card. Arrow keys move between tabs. */
function TabbedCard<K extends string>({ id, label, tabs, active, onChange, counts, children }: {
  id: string; label: string; tabs: TabDef<K>[]; active: K; onChange: (k: K) => void; counts: Partial<Record<K, number>>; children: React.ReactNode
}) {
  const refs = useRef<Partial<Record<K, HTMLButtonElement | null>>>({})
  function onKey(e: React.KeyboardEvent, i: number) {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = tabs[(i + d + tabs.length) % tabs.length].key
    onChange(next)
    refs.current[next]?.focus()
  }
  return (
    <section className="rounded-2xl overflow-hidden min-w-0 shadow-sm" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
      <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto px-3 pt-2" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
        {tabs.map(({ key, label: text, Icon }, i) => {
          const on = active === key
          return (
            <button
              key={key}
              ref={(el) => { refs.current[key] = el }}
              id={`${id}-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${id}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(key)}
              onKeyDown={(e) => onKey(e, i)}
              className="relative flex items-center gap-2 whitespace-nowrap px-3.5 py-3 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-t-lg"
              style={{ fontWeight: on ? 700 : 500, color: on ? 'var(--teal-500)' : 'var(--text-secondary)' }}
            >
              <Icon size={16} aria-hidden="true" />
              {text}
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
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`} className="pb-1">
        {children}
      </div>
    </section>
  )
}

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  const router = useRouter()
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'

  const [customer, setCustomer] = useState<Customer | null>(null)
  const [balance, setBalance] = useState<CustomerBalance | null>(null)
  const [mr, setMr] = useState<{ name: string; rate: number } | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [receipt, setReceipt] = useState<{ mode: 'receipt' | 'adjust'; orderId?: string } | null>(null)
  const [note, setNote] = useState<'credit' | 'debit' | null>(null)
  const [termsOpen, setTermsOpen] = useState(false)
  const [mrOpen, setMrOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [accountTab, setAccountTab] = useState<AccountTab>('ledger')
  const [recordTab, setRecordTab] = useState<RecordTab>('orders')
  const [counts, setCounts] = useState<Partial<Record<AccountTab | RecordTab, number>>>({})
  const [editOpen, setEditOpen] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [saving, setSaving] = useState(false)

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
    const cust = custRes.data as Customer
    setCustomer(cust)
    setBalance(bal)
    if (cust.assigned_staff_id) {
      const { data } = await supabase.from('staff').select('name, commission_pct').eq('id', cust.assigned_staff_id).single()
      const s = data as { name: string; commission_pct: number } | null
      setMr(s ? { name: s.name, rate: Number(cust.commission_pct ?? s.commission_pct) } : null)
    } else setMr(null)
    setLoading(false)
  }, [id, router])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  // Tabs report their own counts once loaded.
  const setCount = useCallback((k: AccountTab | RecordTab) => (n: number) => setCounts((c) => (c[k] === n ? c : { ...c, [k]: n })), [])
  const [onLedger, onDue, onVouchers, onOrders, onPrices] = React.useMemo(
    () => [setCount('ledger'), setCount('due'), setCount('vouchers'), setCount('orders'), setCount('prices')], [setCount])
  // After a receipt or note: reload the numbers and every money tab.
  const afterMoney = useCallback(() => { setRefreshKey(k => k + 1); load() }, [load])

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

  const back = (
    <Link href="/customers" className="product-link inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
      <ArrowLeft size={16} aria-hidden="true" /> Back to Customers
    </Link>
  )

  if (loading || !customer) {
    return (
      <div className="page-fade max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-6 pb-20">
        {back}
        <div className="skeleton rounded-2xl" style={{ height: 260 }} />
        <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton rounded-2xl" style={{ height: 118 }} />)}</div>
        <div className="skeleton rounded-2xl" style={{ height: 320 }} />
      </div>
    )
  }

  return (
    <div className="page-fade max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-8 pb-20">
      <div className="space-y-4">
        {back}
        {/* 1. Who they are */}
        <CustomerProfileCard customer={customer} mr={mr} creditDays={balance?.credit_days ?? null} creditLimit={balance?.credit_limit ?? null}
          isAdmin={isAdmin} onEdit={() => setEditOpen(true)} onToggleStatus={() => setStatusOpen(true)} onTerms={() => setTermsOpen(true)} onAssignMr={() => setMrOpen(true)} />
      </div>

      {/* 2. Accounts: balance, receipts, notes and the ledger */}
      <section aria-labelledby="accounts-title" className="space-y-4">
        <SectionTitle id="accounts-title" icon={Landmark} title="Accounts" sub="Balance, bills due, receipts and credit or debit notes"
          actions={<>
            <button type="button" className="btn-primary" onClick={() => setReceipt({ mode: 'receipt' })}>
              <Wallet size={16} aria-hidden="true" />Record Receipt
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
          </>} />
        <AccountsMoneyRow b={balance} loading={false} />
        <TabbedCard id="accounts" label="Account records" tabs={ACCOUNT_TABS} active={accountTab} onChange={setAccountTab} counts={counts}>
          {accountTab === 'ledger' && <LedgerTab customerId={customer.id} customerName={customer.business_name} mobile={customer.mobile} refreshKey={refreshKey} onCount={onLedger} />}
          {accountTab === 'due' && <BillsDueTab customerId={customer.id} customerName={customer.business_name} mobile={customer.mobile} refreshKey={refreshKey} onCount={onDue} onReceive={(orderId) => setReceipt({ mode: 'receipt', orderId })} />}
          {accountTab === 'vouchers' && <ReceiptsNotesTab customerId={customer.id} refreshKey={refreshKey} onCount={onVouchers} onChanged={afterMoney} />}
        </TabbedCard>
      </section>

      {/* 3. Orders and prices, kept apart from the money */}
      <section aria-labelledby="records-title" className="space-y-4">
        <SectionTitle id="records-title" icon={FolderOpen} title="Orders & Prices" sub="Order history and the special rates you give this customer" />
        <TabbedCard id="records" label="Orders and prices" tabs={RECORD_TABS} active={recordTab} onChange={setRecordTab} counts={counts}>
          {recordTab === 'orders' && <OrderHistoryTab customerId={customer.id} onCount={onOrders} />}
          {recordTab === 'prices' && <MedicinePricesTab customerId={customer.id} businessId={businessId} customerName={customer.business_name} onCount={onPrices} />}
        </TabbedCard>
      </section>

      <RecordReceiptModal open={!!receipt} onClose={() => setReceipt(null)} customerId={customer.id} focusOrderId={receipt?.orderId} mode={receipt?.mode} onSaved={afterMoney} />
      <NoteModal open={!!note} onClose={() => setNote(null)} type={note ?? 'credit'} customerId={customer.id} onSaved={afterMoney} />
      {isAdmin && <CreditTermsModal open={termsOpen} onClose={() => setTermsOpen(false)} customerId={customer.id} customerName={customer.business_name} balance={balance} onSaved={afterMoney} />}
      {isAdmin && <AssignMrModal open={mrOpen} onClose={() => setMrOpen(false)} customerId={customer.id} customerName={customer.business_name} onSaved={load} />}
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

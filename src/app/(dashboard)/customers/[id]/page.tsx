'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useListHref, useUrlState } from '@/hooks/useUrlState'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ShoppingBag, Tag, BookOpen, ListChecks, ReceiptIndianRupee, Wallet, FileMinus2, FilePlus2, ArrowRightLeft, Landmark } from 'lucide-react'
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
import { SectionTitle, TabbedCard, type TabDef } from '@/components/shared/TabbedCard'

type RecordTab = 'ledger' | 'due' | 'vouchers' | 'orders' | 'prices'
/** One row of tabs for everything about this customer's money, orders and rates. */
const RECORD_TABS: TabDef<RecordTab>[] = [
  { key: 'ledger', label: 'Ledger', Icon: BookOpen },
  { key: 'due', label: 'Bills Due', Icon: ListChecks },
  { key: 'vouchers', label: 'Receipts & Notes', Icon: ReceiptIndianRupee },
  { key: 'orders', label: 'Orders', Icon: ShoppingBag },
  { key: 'prices', label: 'Prices', Icon: Tag },
]

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  // Back to the list with the filters it had when you left it.
  const listHref = useListHref('/customers')
  const router = useRouter()
  const { businessId, userRole } = useBusinessContext()
  const isAdmin = userRole === 'owner' || userRole === 'admin'

  const [customer, setCustomer] = useState<Customer | null>(null)
  const [balance, setBalance] = useState<CustomerBalance | null>(null)
  const [mr, setMr] = useState<{ id: string; name: string; rate: number } | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [receipt, setReceipt] = useState<{ mode: 'receipt' | 'adjust'; orderId?: string } | null>(null)
  const [note, setNote] = useState<'credit' | 'debit' | null>(null)
  const [termsOpen, setTermsOpen] = useState(false)
  const [mrOpen, setMrOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  // The open tab stays in the address bar, so it is still open after opening a bill and coming back.
  const [recordTab, setRecordTab] = useUrlState<RecordTab>('tab', 'ledger', RECORD_TABS.map(t => t.key))
  const [counts, setCounts] = useState<Partial<Record<RecordTab, number>>>({})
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
      setMr(s ? { id: cust.assigned_staff_id, name: s.name, rate: Number(cust.commission_pct ?? s.commission_pct) } : null)
    } else setMr(null)
    setLoading(false)
  }, [id, router])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  // Tabs report their own counts once loaded.
  const setCount = useCallback((k: RecordTab) => (n: number) => setCounts((c) => (c[k] === n ? c : { ...c, [k]: n })), [])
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
    <Link href={listHref} className="product-link inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
      <ArrowLeft size={16} aria-hidden="true" /> Back to Customers
    </Link>
  )

  if (loading || !customer) {
    return (
      <div className="space-y-6">
        {back}
        <div className="skeleton rounded-2xl" style={{ height: 260 }} />
        <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton rounded-2xl" style={{ height: 118 }} />)}</div>
        <div className="skeleton rounded-2xl" style={{ height: 320 }} />
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        {back}
        {/* 1. Who they are */}
        <CustomerProfileCard customer={customer} mr={mr} creditDays={balance?.credit_days ?? null} creditLimit={balance?.credit_limit ?? null}
          isAdmin={isAdmin} onEdit={() => setEditOpen(true)} onToggleStatus={() => setStatusOpen(true)} onTerms={() => setTermsOpen(true)} onAssignMr={() => setMrOpen(true)} />
      </div>

      {/* 2. Accounts: balance, receipts, notes and the ledger */}
      <section aria-labelledby="accounts-title" className="space-y-4">
        <SectionTitle id="accounts-title" icon={Landmark} title="Accounts & Orders" sub="Ledger, bills due, receipts and notes, orders and the prices you give this customer"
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
        <TabbedCard id="records" label="Customer records" tabs={RECORD_TABS} active={recordTab} onChange={setRecordTab} counts={counts}>
          {recordTab === 'ledger' && <LedgerTab customerId={customer.id} customerName={customer.business_name} mobile={customer.whatsapp_number || customer.mobile} refreshKey={refreshKey} onCount={onLedger} onChanged={afterMoney} />}
          {recordTab === 'due' && <BillsDueTab customerId={customer.id} customerName={customer.business_name} mobile={customer.whatsapp_number || customer.mobile} refreshKey={refreshKey} onCount={onDue} onReceive={(orderId) => setReceipt({ mode: 'receipt', orderId })} />}
          {recordTab === 'vouchers' && <ReceiptsNotesTab customerId={customer.id} refreshKey={refreshKey} onCount={onVouchers} onChanged={afterMoney} />}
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

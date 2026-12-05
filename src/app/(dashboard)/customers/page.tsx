'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { UserPlus, Users, IndianRupee, AlertCircle, CalendarPlus } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { useOpenFromQuery } from '@/hooks/useOpenFromQuery'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useCustomers, type CustomerStatusFilter } from '@/hooks/useCustomers'
import { useLookups } from '@/contexts/LookupsContext'
import type { Customer, CustomerFinancialSummary } from '@/lib/types/database'
import { formatCurrency, plural } from '@/lib/utils/format'
import { customerPayload, type CustomerFormData } from '@/components/customers/AddEditCustomerModal'
import { CustomerTypeTabs } from '@/components/customers/CustomerTypeTabs'
import { CustomerTable, type CustomerDues } from '@/components/customers/CustomerTable'
import { AddEditCustomerModal } from '@/components/customers/AddEditCustomerModal'
import { DeleteCustomerDialog } from '@/components/customers/DeleteCustomerDialog'
import { SearchBar, FilterGroup, FilterChip } from '@/components/shared/SearchBar'
import { ListCard } from '@/components/shared/ListCard'
import { ListPagination } from '@/components/ui/list-pagination'
import { useUrlNumber, useUrlState } from '@/hooks/useUrlState'

type SortKey = 'recent' | 'name' | 'dues' | 'city'
type DuesFilter = 'all' | 'due' | 'clear'
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'recent', label: 'Recently added' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'dues', label: 'Highest dues first' },
  { value: 'city', label: 'City (A–Z)' },
]
const selectCls = 'form-input'

export default function CustomersPage() {
  const router = useRouter()
  const { getCustomerType } = useLookups()
  const { businessName, businessId } = useBusinessContext()

  // Filters
  // Kept in the address bar, so they are still set after opening a customer and coming back.
  const [activeType, setActiveType] = useUrlState('type', 'ALL')
  const [searchQuery, setSearchQuery] = useUrlState('q', '')
  const [activeState, setActiveState] = useUrlState('state', '')
  const [activeDistrict, setActiveDistrict] = useUrlState('district', '')
  const [status, setStatus] = useUrlState<CustomerStatusFilter>('status', 'Active', ['Active', 'Inactive', 'All'])
  const [duesFilter, setDuesFilter] = useUrlState<DuesFilter>('dues', 'all', ['all', 'due', 'clear'])
  const [sort, setSort] = useUrlState<SortKey>('sort', 'recent', ['recent', 'name', 'dues', 'city'])
  const [page, setPage] = useUrlNumber('page', 1)
  const [pageSize, setPageSize] = useUrlNumber('size', 25, { allowed: [25, 50, 100] })

  // Popups
  const [addModalOpen, setAddModalOpen] = useState(false)
  useOpenFromQuery(() => setAddModalOpen(true))
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [statusDialogOpen, setStatusDialogOpen] = useState(false)
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [saving, setSaving] = useState(false)

  const {
    allCustomers, customers, filteredCustomers, counts, statusCounts, states, districts, loading,
    addCustomer, updateCustomer, setCustomerStatus,
  } = useCustomers(activeType, searchQuery, activeState, activeDistrict, { status })

  // Dues per customer, in one query.
  const [dues, setDues] = useState<Record<string, CustomerDues> | undefined>(undefined)
  const [duesVersion, setDuesVersion] = useState(0)
  useEffect(() => {
    let cancelled = false
    createClient()
      .from('v_customer_financial_summary')
      .select('customer_id, pending_amount, pending_orders, total_ordered')
      .eq('business_id', businessId)
      .then(({ data }) => {
        if (cancelled) return
        const map: Record<string, CustomerDues> = {}
        for (const r of (data ?? []) as Pick<CustomerFinancialSummary, 'customer_id' | 'pending_amount' | 'pending_orders' | 'total_ordered'>[]) {
          map[r.customer_id] = { pending_amount: Number(r.pending_amount) || 0, pending_orders: r.pending_orders ?? 0, total_ordered: Number(r.total_ordered) || 0 }
        }
        setDues(map)
      })
    return () => { cancelled = true }
  }, [businessId, duesVersion])

  // ── KPIs (over the customers in the chosen status, not the current page) ──
  const kpis = useMemo(() => {
    let outstanding = 0
    let withDues = 0
    for (const c of customers) {
      const d = dues?.[c.id]?.pending_amount ?? 0
      if (d > 0) { outstanding += d; withDues++ }
    }
    const monthStart = new Date()
    monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
    const added = allCustomers.filter((c) => new Date(c.created_at) >= monthStart).length
    return { outstanding, withDues, added }
  }, [customers, allCustomers, dues])

  // ── Dues filter + sort + page ──
  const listed = useMemo(() => {
    const owed = (c: Customer) => dues?.[c.id]?.pending_amount ?? 0
    let list = filteredCustomers
    if (duesFilter === 'due') list = list.filter((c) => owed(c) > 0)
    if (duesFilter === 'clear') list = list.filter((c) => owed(c) <= 0)
    list = [...list]
    switch (sort) {
      case 'name': return list.sort((a, b) => a.business_name.localeCompare(b.business_name))
      case 'dues': return list.sort((a, b) => owed(b) - owed(a))
      case 'city': return list.sort((a, b) => (a.city ?? '').localeCompare(b.city ?? '') || a.business_name.localeCompare(b.business_name))
      default: return list
    }
  }, [filteredCustomers, duesFilter, sort, dues])

  const pages = Math.max(1, Math.ceil(listed.length / pageSize))
  const current = Math.min(page, pages)
  const pageRows = listed.slice((current - 1) * pageSize, current * pageSize)

  /** Any change to what is listed goes back to page 1. */
  function resetPage<T>(fn: (v: T) => void) { return (v: T) => { fn(v); setPage(1) } }

  const activeFilterCount = (activeState ? 1 : 0) + (activeDistrict ? 1 : 0) + (status !== 'Active' ? 1 : 0) + (duesFilter !== 'all' ? 1 : 0)
  const isFiltered = activeFilterCount > 0 || activeType !== 'ALL' || searchQuery.trim() !== ''
  function clearFilters() {
    setActiveType('ALL'); setSearchQuery(''); setActiveState(''); setActiveDistrict(''); setStatus('Active'); setDuesFilter('all'); setPage(1)
  }

  // ── Handlers ────────────────────────────────────────────────────────────────
  async function handleAddCustomer(data: CustomerFormData) {
    setSaving(true)
    const { success, error, id } = await addCustomer(customerPayload(data))
    setSaving(false)
    if (!success) { toast.error(error ?? 'Failed to add customer'); return }
    setAddModalOpen(false)
    toast.success(`${data.business_name} added.`, id ? { action: { label: 'Open', onClick: () => router.push(`/customers/${id}`) } } : undefined)
  }

  async function handleUpdateCustomer(data: CustomerFormData) {
    if (!selectedCustomer) return
    setSaving(true)
    const { success, error } = await updateCustomer(selectedCustomer.id, customerPayload(data))
    setSaving(false)
    if (!success) { toast.error(error ?? 'Failed to update customer'); return }
    toast.success('Customer updated.')
    setEditModalOpen(false)
    setSelectedCustomer(null)
  }

  async function handleToggleStatus() {
    if (!selectedCustomer) return
    const next = selectedCustomer.status === 'Active' ? 'Inactive' : 'Active'
    setSaving(true)
    const { success, error } = await setCustomerStatus(selectedCustomer.id, next)
    setSaving(false)
    if (!success) { toast.error(error ?? 'Failed to change customer status'); return }
    toast.success(next === 'Inactive' ? `${selectedCustomer.business_name} deactivated.` : `${selectedCustomer.business_name} reactivated.`)
    setStatusDialogOpen(false)
    setSelectedCustomer(null)
    setDuesVersion((v) => v + 1)
  }

  const typeLabel = activeType === 'ALL' ? null : getCustomerType(activeType).label
  const listTitle = status === 'Inactive' ? 'Inactive customers' : status === 'All' ? 'All customers' : 'Customers'

  return (
    <div>
      <PageHeader
        icon={Users}
        title="Customers"
        subtitle={`Pharmacies, hospitals and clinics that buy from ${businessName}`}
        actions={
          <button id="add-customer-btn" type="button" onClick={() => setAddModalOpen(true)} className="btn-primary">
            <UserPlus size={18} aria-hidden="true" />
            Add Customer
          </button>
        }
      />

      {/* Money first: who owes what */}
      <div className="mt-6 grid gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => { setDuesFilter(duesFilter === 'due' ? 'all' : 'due'); setSort('dues'); setPage(1) }}
          aria-pressed={duesFilter === 'due'}
          className="text-left rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-shadow hover:shadow-md"
          style={{ boxShadow: duesFilter === 'due' ? '0 0 0 3px color-mix(in srgb, var(--danger) 20%, transparent)' : undefined }}
          title="Show only customers who owe money, highest first"
        >
          <KpiCard
            title="Outstanding dues"
            value={formatCurrency(kpis.outstanding)}
            subtitle={duesFilter === 'due' ? 'Showing customers with dues · click to show all' : 'Click to list who owes, highest first'}
            icon={<IndianRupee size={18} />}
            accent="var(--danger)"
            accentBg="var(--danger-bg)"
            loading={loading || dues === undefined}
          />
        </button>
        <KpiCard
          title="Customers with dues"
          value={kpis.withDues.toLocaleString('en-IN')}
          subtitle={`of ${plural(customers.length, status === 'Inactive' ? 'inactive customer' : 'customer')}`}
          icon={<AlertCircle size={18} />}
          accent="var(--warning)"
          accentBg="var(--warning-bg)"
          loading={loading || dues === undefined}
        />
        <KpiCard
          title="Added this month"
          value={kpis.added.toLocaleString('en-IN')}
          subtitle={kpis.added === 1 ? 'new customer' : 'new customers'}
          icon={<CalendarPlus size={18} />}
          loading={loading}
        />
      </div>

      <div className="mt-5">
        <CustomerTypeTabs activeType={activeType} onTypeChange={resetPage(setActiveType)} counts={counts} loading={loading} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <SearchBar
          id="customer-search"
          label="Search customers"
          placeholder="Search by name, mobile, city or GSTIN"
          value={searchQuery}
          onChange={resetPage(setSearchQuery)}
          className="flex-[1_1_320px] max-w-[560px]"
          activeFilterCount={activeFilterCount}
          filters={
            <>
              <FilterGroup label="Dues" htmlFor="dues-filter">
                <select id="dues-filter" className={selectCls} value={duesFilter} onChange={(e) => { setDuesFilter(e.target.value as DuesFilter); setPage(1) }}>
                  <option value="all">Any</option>
                  <option value="due">Owes money</option>
                  <option value="clear">No dues</option>
                </select>
              </FilterGroup>
              <FilterGroup label="State" htmlFor="state-filter">
                <select id="state-filter" className={selectCls} value={activeState} onChange={(e) => { setActiveState(e.target.value); setActiveDistrict(''); setPage(1) }}>
                  <option value="">All states</option>
                  {states.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </FilterGroup>
              <FilterGroup label="District" htmlFor="district-filter">
                <select id="district-filter" className={selectCls} value={activeDistrict} onChange={(e) => { setActiveDistrict(e.target.value); setPage(1) }} disabled={districts.length === 0}>
                  <option value="">All districts</option>
                  {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </FilterGroup>
              <FilterGroup label="Status" htmlFor="status-filter">
                <select id="status-filter" className={selectCls} value={status} onChange={(e) => { setStatus(e.target.value as CustomerStatusFilter); setActiveType('ALL'); setPage(1) }}>
                  <option value="Active">Active ({statusCounts.Active.toLocaleString('en-IN')})</option>
                  <option value="Inactive">Inactive ({statusCounts.Inactive.toLocaleString('en-IN')})</option>
                  <option value="All">All ({statusCounts.All.toLocaleString('en-IN')})</option>
                </select>
              </FilterGroup>
              {activeFilterCount > 0 && (
                <button type="button" className="mt-1 text-[13px] font-semibold" style={{ color: 'var(--teal-500)' }}
                  onClick={() => { setActiveState(''); setActiveDistrict(''); setStatus('Active'); setDuesFilter('all'); setPage(1) }}>
                  Reset filters
                </button>
              )}
            </>
          }
        />
        <label className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--text-muted)' }}>
          Sort
          <select value={sort} onChange={(e) => { setSort(e.target.value as SortKey); setPage(1) }} className="form-input" style={{ width: 'auto', height: 40, paddingRight: 30 }}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {/* Active filters, each removable */}
      {activeFilterCount > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {duesFilter !== 'all' && <FilterChip label={duesFilter === 'due' ? 'Owes money' : 'No dues'} onRemove={() => { setDuesFilter('all'); setPage(1) }} />}
          {activeState && <FilterChip label={activeState} onRemove={() => { setActiveState(''); setActiveDistrict(''); setPage(1) }} />}
          {activeDistrict && <FilterChip label={activeDistrict} onRemove={() => { setActiveDistrict(''); setPage(1) }} />}
          {status !== 'Active' && <FilterChip label={status === 'Inactive' ? 'Inactive only' : 'Active and inactive'} onRemove={() => { setStatus('Active'); setPage(1) }} />}
        </div>
      )}

      <div className="mt-4">
        <ListCard
          icon={Users}
          title={typeLabel ? `${listTitle}: ${typeLabel}` : listTitle}
          count={loading ? undefined : plural(listed.length, 'customer')}
        >
          <CustomerTable
            customers={pageRows}
            loading={loading}
            dues={dues}
            onEdit={(c) => { setSelectedCustomer(c); setEditModalOpen(true) }}
            onToggleStatus={(c) => { setSelectedCustomer(c); setStatusDialogOpen(true) }}
            filtered={isFiltered}
            onClearFilters={clearFilters}
            emptyAction={<button type="button" className="btn-primary" onClick={() => setAddModalOpen(true)}><UserPlus size={16} aria-hidden="true" />Add Customer</button>}
          />
        </ListCard>
        {!loading && (
          <ListPagination page={current} pageSize={pageSize} total={listed.length} noun={listed.length === 1 ? 'customer' : 'customers'}
            onPage={setPage} onPageSize={(s) => { setPageSize(s); setPage(1) }} />
        )}
      </div>

      <AddEditCustomerModal open={addModalOpen} onClose={() => setAddModalOpen(false)} onSave={handleAddCustomer} customer={null} loading={saving} existingCustomers={allCustomers} />
      <AddEditCustomerModal
        open={editModalOpen}
        onClose={() => { setEditModalOpen(false); setSelectedCustomer(null) }}
        onSave={handleUpdateCustomer}
        customer={selectedCustomer}
        loading={saving}
        existingCustomers={allCustomers}
      />
      <DeleteCustomerDialog
        open={statusDialogOpen}
        onClose={() => { setStatusDialogOpen(false); setSelectedCustomer(null) }}
        onConfirm={handleToggleStatus}
        customerName={selectedCustomer?.business_name ?? ''}
        mode={selectedCustomer?.status === 'Inactive' ? 'reactivate' : 'deactivate'}
        loading={saving}
      />
    </div>
  )
}

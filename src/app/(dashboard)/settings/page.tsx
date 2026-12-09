'use client'

import { PageHeader } from '@/components/layout/PageHeader'
import { useUrlState } from '@/hooks/useUrlState'
import { useCallback, useEffect, useState } from 'react'
import { SlidersHorizontal, Building2, Lock, Tags, Truck, Users, AlertTriangle, ListChecks, ClipboardList, MessageCircle, BookOpen } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { useLookups } from '@/contexts/LookupsContext'
import { LookupListEditor } from '@/components/settings/LookupListEditor'
import { DeliveryPartnersEditor } from '@/components/settings/DeliveryPartnersEditor'
import { BusinessProfileForm } from '@/components/settings/BusinessProfileForm'
import { OrderStepsEditor } from '@/components/settings/OrderStepsEditor'
import { CatalogueSettings } from '@/components/catalogue/CatalogueSettings'
import { WhatsAppSettings } from '@/components/settings/WhatsAppSettings'
import { LedgerSettings } from '@/components/settings/LedgerSettings'

type Tab = 'delivery' | 'steps' | 'whatsapp' | 'accounts' | 'categories' | 'customer-types' | 'product-list' | 'business'

const TABS: { id: Tab; label: string; icon: typeof Truck }[] = [
  { id: 'delivery', label: 'Delivery partners', icon: Truck },
  { id: 'steps', label: 'Order steps', icon: ListChecks },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'accounts', label: 'Accounts', icon: BookOpen },
  { id: 'categories', label: 'Medicine categories', icon: Tags },
  { id: 'customer-types', label: 'Customer types', icon: Users },
  { id: 'product-list', label: 'Product list for clients', icon: ClipboardList },
  { id: 'business', label: 'Business profile', icon: Building2 },
]

function countBy<T>(rows: T[], key: (r: T) => string) {
  const out: Record<string, number> = {}
  for (const r of rows) out[key(r)] = (out[key(r)] ?? 0) + 1
  return out
}

export default function SettingsPage() {
  const { userRole, businessId } = useBusinessContext()
  const { categories, customerTypes, settingsReady, loading, refresh } = useLookups()
  // Links like /settings?tab=steps open a section directly, and the open section stays in the address bar.
  const [tab, setTab] = useUrlState<Tab>('tab', 'delivery', TABS.map(t => t.id))
  const [productUsage, setProductUsage] = useState<Record<string, number>>({})
  const [customerUsage, setCustomerUsage] = useState<Record<string, number>>({})

  const isAdmin = userRole === 'owner' || userRole === 'admin'

  const loadUsage = useCallback(async () => {
    const supabase = createClient()
    const [p, c] = await Promise.all([
      supabase.from('products').select('category').eq('business_id', businessId),
      supabase.from('customers').select('customer_type').eq('business_id', businessId),
    ])
    setProductUsage(countBy((p.data ?? []) as { category: string }[], r => r.category))
    setCustomerUsage(countBy((c.data ?? []) as { customer_type: string }[], r => r.customer_type))
  }, [businessId])

  useEffect(() => { if (isAdmin) Promise.resolve().then(loadUsage) }, [isAdmin, loadUsage])

  if (!isAdmin) {
    return (
      <div style={{ maxWidth: 480, margin: '80px auto', textAlign: 'center' }}>
        <Lock size={40} style={{ color: 'var(--text-muted)' }} />
        <h1 style={{ fontSize: '20px', fontWeight: 600, color: 'var(--text-primary)', margin: '16px 0 6px' }}>Customisation is for owners and admins</h1>
        <p style={{ fontSize: '14px', color: 'var(--text-muted)', margin: 0 }}>Ask the business owner if something here needs changing.</p>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 1100 }}>
      <PageHeader icon={SlidersHorizontal} title="Customisation" subtitle="Delivery partners, order steps, WhatsApp messages, the customer ledger, categories, your product list for clients and the other lists MedFlow uses." />

      {!loading && !settingsReady && (
        <div role="alert" style={{ display: 'flex', gap: '12px', marginTop: '20px', padding: '14px 16px', borderRadius: '10px', background: 'var(--warning-bg, #FEF3C7)', border: '1px solid var(--warning)', color: 'var(--text-primary)' }}>
          <AlertTriangle size={18} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: '13px' }}>
            <strong>One database step is needed first.</strong> Run{' '}
            <code>supabase/migrations/20261203000001_settings_foundation.sql</code> in the Supabase SQL Editor, then reload this page.
            Until then, categories and customer types use the built-in lists and can&apos;t be edited.
          </div>
        </div>
      )}

      <div role="tablist" aria-label="Customisation sections" style={{ display: 'flex', gap: '8px', marginTop: '24px', overflowX: 'auto', borderBottom: '1px solid var(--border-color)' }}>
        {TABS.map(t => {
          const active = tab === t.id
          const Icon = t.icon
          return (
            <button key={t.id} type="button" role="tab" aria-selected={active} onClick={() => setTab(t.id)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', marginBottom: '-1px', background: 'none', border: 'none', borderBottom: `2px solid ${active ? 'var(--teal-500)' : 'transparent'}`, color: active ? 'var(--teal-500)' : 'var(--text-secondary)', fontSize: '14px', fontWeight: active ? 600 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              <Icon size={16} aria-hidden="true" /> {t.label}
            </button>
          )
        })}
      </div>

      <div style={{ marginTop: '20px' }}>
        {tab === 'delivery' && <DeliveryPartnersEditor />}
        {tab === 'steps' && <OrderStepsEditor />}
        {tab === 'whatsapp' && <WhatsAppSettings />}
        {tab === 'accounts' && <LedgerSettings />}
        {tab === 'categories' && (
          settingsReady ? (
            <LookupListEditor
              table="product_categories"
              title="Medicine categories"
              description="Used to group products and in reports."
              noun="category"
              items={categories}
              usage={productUsage}
              usageNoun="products"
              onChanged={async () => { await refresh(); await loadUsage() }}
            />
          ) : null
        )}
        {tab === 'customer-types' && (
          settingsReady ? (
            <LookupListEditor
              table="customer_types"
              title="Customer types"
              description="Used to group customers, and later for commission rules."
              noun="customer type"
              items={customerTypes}
              usage={customerUsage}
              usageNoun="customers"
              onChanged={async () => { await refresh(); await loadUsage() }}
            />
          ) : null
        )}
        {tab === 'product-list' && <CatalogueSettings />}
        {tab === 'business' && <BusinessProfileForm />}
      </div>
    </div>
  )
}

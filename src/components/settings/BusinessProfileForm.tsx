'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { Business } from '@/lib/types/database'
import { Button, Card, Field, inputStyle } from './ui'

type ProfileFields = Pick<Business, 'name' | 'phone' | 'address' | 'city' | 'state' | 'pincode' | 'gst_number' | 'drug_license_no'>

const FIELDS: { key: keyof ProfileFields; label: string; wide?: boolean; max: number }[] = [
  { key: 'name', label: 'Business name', max: 80 },
  { key: 'phone', label: 'Phone', max: 20 },
  { key: 'gst_number', label: 'GST number', max: 15 },
  { key: 'drug_license_no', label: 'Drug licence number', max: 60 },
  { key: 'address', label: 'Address', wide: true, max: 200 },
  { key: 'city', label: 'City', max: 60 },
  { key: 'state', label: 'State', max: 60 },
  { key: 'pincode', label: 'Pincode', max: 6 },
]

const EMPTY: Record<keyof ProfileFields, string> = {
  name: '', phone: '', address: '', city: '', state: '', pincode: '', gst_number: '', drug_license_no: '',
}

export function BusinessProfileForm() {
  const { businessId } = useBusinessContext()
  const router = useRouter()
  const [values, setValues] = useState(EMPTY)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const supabase = createClient()
    const { data, error } = await supabase
      .from('businesses')
      .select('name, phone, address, city, state, pincode, gst_number, drug_license_no')
      .eq('id', businessId)
      .single()
    if (error) toast.error(error.message)
    else {
      const row = data as ProfileFields
      setValues(Object.fromEntries(FIELDS.map(f => [f.key, row[f.key] ?? ''])) as Record<keyof ProfileFields, string>)
    }
    setLoading(false)
  }, [businessId])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!values.name.trim()) return toast.error('Business name is required')
    if (values.pincode && !/^\d{6}$/.test(values.pincode)) return toast.error('Pincode must be 6 digits')
    if (values.gst_number && !/^[0-9A-Z]{15}$/i.test(values.gst_number)) return toast.error('GST number must be 15 letters and digits')
    setSaving(true)
    const supabase = createClient()
    const patch = Object.fromEntries(FIELDS.map(f => [f.key, values[f.key].trim() || null]))
    patch.name = values.name.trim()
    if (patch.gst_number) patch.gst_number = (patch.gst_number as string).toUpperCase()
    const { data, error } = await supabase.from('businesses').update(patch).eq('id', businessId).select('id')
    if (error) toast.error(error.message)
    else if (!data?.length) toast.error('Not saved. Only owners and admins can edit the business profile.')
    else { toast.success('Business profile saved'); router.refresh() }
    setSaving(false)
  }

  return (
    <Card title="Business profile" description="Shown on bills, receipts and notes.">
      {loading ? (
        <p style={{ padding: '32px 20px', textAlign: 'center', margin: 0 }}><Loader2 size={18} className="animate-spin" /></p>
      ) : (
        <form onSubmit={handleSave} style={{ padding: '20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            {FIELDS.map(f => (
              <div key={f.key} style={{ gridColumn: f.wide ? '1 / -1' : undefined }}>
                <Field label={f.label}>
                  <input style={inputStyle} maxLength={f.max} value={values[f.key]}
                    onChange={e => setValues({ ...values, [f.key]: e.target.value })} />
                </Field>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '18px' }}>
            <Button type="submit" disabled={saving}>{saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save profile</Button>
          </div>
        </form>
      )}
    </Card>
  )
}

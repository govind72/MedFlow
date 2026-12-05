'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Loader2, RotateCcw, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { DEFAULT_ORDER_TEMPLATE, ORDER_PLACEHOLDERS, fillTemplate, formatWhatsApp } from '@/lib/whatsapp'
import { Button, Card, Field, inputStyle } from './ui'

/**
 * The business's WhatsApp number and the order message sent after a new order.
 * Placeholders like {bill_no} are filled from the order; a line whose details
 * are empty is left out of the message.
 */
export function WhatsAppSettings() {
  const { businessId, businessName } = useBusinessContext()
  const [number, setNumber] = useState('')
  const [template, setTemplate] = useState(DEFAULT_ORDER_TEMPLATE)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notReady, setNotReady] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)

  const load = useCallback(async () => {
    const { data, error } = await createClient().from('businesses').select('whatsapp_number, whatsapp_order_template').eq('id', businessId).single()
    if (error) setNotReady(/whatsapp_|schema cache|does not exist/i.test(error.message))
    else {
      const row = data as { whatsapp_number: string | null; whatsapp_order_template: string | null }
      setNumber((row.whatsapp_number ?? '').replace(/^\+?91(?=\d{10}$)/, ''))
      setTemplate(row.whatsapp_order_template || DEFAULT_ORDER_TEMPLATE)
    }
    setLoading(false)
  }, [businessId])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  const preview = useMemo(() => fillTemplate(template, {
    ...Object.fromEntries(ORDER_PLACEHOLDERS.map(p => [p.key, p.example])),
    business: businessName,
    business_whatsapp: number ? formatWhatsApp(number) : '',
  }), [template, businessName, number])

  function insert(key: string) {
    const el = box.current
    const tag = `{${key}}`
    if (!el) { setTemplate(t => t + tag); return }
    const start = el.selectionStart ?? template.length
    const end = el.selectionEnd ?? template.length
    setTemplate(template.slice(0, start) + tag + template.slice(end))
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + tag.length, start + tag.length) })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (number && !/^\d{10}$/.test(number)) return toast.error('Enter a 10-digit WhatsApp number, or leave it empty.')
    if (!template.trim()) return toast.error('Write a message, or reset it to the usual one.')
    if (template.length > 2000) return toast.error('Keep the message under 2,000 characters.')
    setSaving(true)
    const custom = template.trim() === DEFAULT_ORDER_TEMPLATE.trim() ? null : template
    const { data, error } = await createClient().from('businesses')
      .update({ whatsapp_number: number || null, whatsapp_order_template: custom }).eq('id', businessId).select('id')
    if (error) toast.error(error.message)
    else if (!data?.length) toast.error('Not saved. Only owners and admins can change WhatsApp settings.')
    else toast.success('WhatsApp settings saved.')
    setSaving(false)
  }

  return (
    <Card title="WhatsApp" description="Your WhatsApp number and the message customers get after a new order.">
      {loading ? (
        <p style={{ padding: '32px 20px', textAlign: 'center', margin: 0 }}><Loader2 size={18} className="animate-spin" /></p>
      ) : notReady ? (
        <p role="alert" style={{ padding: '20px', margin: 0, fontSize: '13px', color: 'var(--warning-text)' }}>
          WhatsApp settings aren’t set up yet. Run <code>supabase/migrations/20261205000009_orders_customers_whatsapp.sql</code> first, then reload this page.
        </p>
      ) : (
        <form onSubmit={save} style={{ padding: '20px', display: 'grid', gap: '18px' }}>
          <div style={{ maxWidth: 320 }}>
            <Field label="Business WhatsApp number" hint="Shown in the message so customers know where to reply. Leave empty to use your business phone.">
              <input style={inputStyle} type="tel" inputMode="numeric" maxLength={10} placeholder="10-digit number" value={number}
                onChange={e => setNumber(e.target.value.replace(/\D/g, ''))} />
            </Field>
          </div>

          <div style={{ display: 'grid', gap: '18px', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
            <div>
              <Field label="Order message">
                <textarea ref={box} value={template} onChange={e => setTemplate(e.target.value)} rows={18} maxLength={2000}
                  style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.55, fontFamily: 'inherit' }} />
              </Field>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '8px 0 6px' }}>
                Click to add a detail where the cursor is. A line is left out when its details are empty, for example no tracking yet.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {ORDER_PLACEHOLDERS.map(p => (
                  <button key={p.key} type="button" onClick={() => insert(p.key)} title={`Adds {${p.key}}`}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    style={{ fontSize: '12px', fontWeight: 600, padding: '4px 10px', borderRadius: 9999, border: '1px solid var(--border-color)', background: 'var(--teal-50)', color: 'var(--teal-text)', cursor: 'pointer' }}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                <MessageCircle size={14} aria-hidden="true" style={{ color: 'var(--teal-500)' }} />Preview with a sample order
              </span>
              <div aria-live="polite" style={{ whiteSpace: 'pre-wrap', fontSize: '13.5px', lineHeight: 1.55, color: 'var(--text-primary)', background: 'var(--success-bg)', border: '1px solid var(--border-color)', borderRadius: '14px 14px 14px 4px', padding: '14px 16px' }}>
                {preview || <span style={{ color: 'var(--text-muted)' }}>The message is empty.</span>}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button type="submit" disabled={saving}>{saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save WhatsApp settings</Button>
            <Button variant="ghost" onClick={() => setTemplate(DEFAULT_ORDER_TEMPLATE)} disabled={template === DEFAULT_ORDER_TEMPLATE}>
              <RotateCcw size={14} /> Use the usual message
            </Button>
          </div>
        </form>
      )}
    </Card>
  )
}

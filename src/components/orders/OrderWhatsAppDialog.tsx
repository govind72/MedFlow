'use client'

import { useEffect, useState } from 'react'
import { MessageCircle, Copy, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { FormPopup, Field, TextArea } from '@/components/ui/form-popup'
import { useModalA11y } from '@/hooks/useModalA11y'
import { buildOrderMessage, formatWhatsApp, markOrderMessageSent, type OrderMessage } from '@/lib/whatsapp'
import { whatsappLink } from '@/lib/accounts'
import { formatDateShort } from '@/lib/utils/format'

/**
 * Send an order's details on WhatsApp: bill number, date, amount, courier and
 * tracking, written from the message in Settings. The message can be changed
 * here before it opens in WhatsApp.
 */
export function OrderWhatsAppDialog({ orderId, justCreated = false, onClose, onSent }: {
  /** The order to send; null keeps the dialog closed. */
  orderId: string | null
  /** Opened right after the order was made: the title says so. */
  justCreated?: boolean
  onClose: () => void
  onSent?: () => void
}) {
  const open = !!orderId
  useModalA11y(open, onClose)
  const [msg, setMsg] = useState<OrderMessage | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!orderId) return
    let cancelled = false
    Promise.resolve().then(() => { setMsg(null); setError(null) })
    buildOrderMessage(orderId).then(({ data, error: err }) => {
      if (cancelled) return
      if (err || !data) { setError(err ?? 'Could not load the order.'); return }
      setMsg(data); setText(data.text)
    })
    return () => { cancelled = true }
  }, [orderId])

  const hasNumber = !!msg && msg.to.replace(/\D/g, '').length >= 10

  async function copy() {
    try { await navigator.clipboard.writeText(text); toast.success('Message copied.') }
    catch { toast.error('Couldn’t copy. Select the text and copy it instead.') }
  }

  return (
    <FormPopup
      open={open}
      onClose={onClose}
      title={justCreated ? 'Order created. Send it on WhatsApp?' : 'Send order on WhatsApp'}
      subtitle={msg ? `To ${msg.customerName}` : undefined}
      icon={justCreated ? <CheckCircle2 size={20} /> : <MessageCircle size={20} />}
      width={560}
      formId="order-whatsapp-form"
      submitLabel="Open WhatsApp"
      submitIcon={<MessageCircle size={15} />}
      loading={!msg && !error}
      footerNote={msg?.sentAt ? `Last opened in WhatsApp ${formatDateShort(msg.sentAt)}` : 'Opens WhatsApp with this message ready to send'}
    >
      <form id="order-whatsapp-form" noValidate onSubmit={e => {
        e.preventDefault()
        if (!msg) return
        window.open(whatsappLink(msg.to, text), '_blank', 'noopener,noreferrer')
        markOrderMessageSent(msg.orderId).then(() => onSent?.())
        onClose()
      }}>
        {error ? (
          <p role="alert" className="flex gap-2 rounded-xl px-3.5 py-3 text-[13px]" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>
            <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-px" />{error}
          </p>
        ) : !msg ? (
          <p className="flex items-center gap-2 py-8 justify-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />Writing the message…
          </p>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-[13px]" style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--text-secondary)' }}>
                WhatsApp{' '}
                {hasNumber
                  ? <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{formatWhatsApp(msg.to)}</strong>
                  : <strong style={{ color: 'var(--warning-text)' }}>no number on file</strong>}
              </span>
              {!hasNumber && <span style={{ color: 'var(--text-muted)' }}>You can pick the chat in WhatsApp</span>}
            </div>
            <Field label="Message" hint="Change anything here before sending. To change the usual message, go to Settings, WhatsApp.">
              <TextArea value={text} onChange={e => setText(e.target.value)} rows={13} className="font-[inherit] text-[13.5px] leading-relaxed" style={{ height: 'auto', resize: 'vertical' }} />
            </Field>
            <button type="button" onClick={copy} className="btn-outline justify-self-start" style={{ height: 36 }}>
              <Copy size={14} aria-hidden="true" />Copy message
            </button>
          </div>
        )}
      </form>
    </FormPopup>
  )
}

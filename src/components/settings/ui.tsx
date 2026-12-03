'use client'

import type { CSSProperties, ReactNode } from 'react'

export const inputStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  background: 'var(--bg-card)',
  border: '1px solid var(--border-color)',
  borderRadius: '8px',
  padding: '9px 12px',
  fontSize: '14px',
  color: 'var(--text-primary)',
  outline: 'none',
}

export const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: '11px',
  fontWeight: 600,
  color: 'var(--text-secondary)',
  letterSpacing: '0.05em',
  textTransform: 'uppercase',
  marginBottom: '4px',
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label style={{ display: 'block' }}>
      <span style={labelStyle}>{label}</span>
      {children}
      {hint && <span style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{hint}</span>}
    </label>
  )
}

export function Card({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '16px', boxShadow: '0 1px 2px rgba(15,23,42,0.05)', overflow: 'hidden' }}>
      <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', padding: '18px 20px', borderBottom: '1px solid var(--border-color)', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>{title}</h2>
          {description && <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0' }}>{description}</p>}
        </div>
        {action}
      </header>
      <div>{children}</div>
    </section>
  )
}

type ButtonVariant = 'primary' | 'ghost' | 'danger'

export function Button({
  children, onClick, variant = 'primary', disabled, type = 'button', title, small,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: ButtonVariant
  disabled?: boolean
  type?: 'button' | 'submit'
  title?: string
  small?: boolean
}) {
  const styles: Record<ButtonVariant, CSSProperties> = {
    primary: { background: 'var(--teal-500)', color: '#ffffff', border: '1px solid var(--teal-500)' },
    ghost: { background: 'var(--bg-card)', color: 'var(--text-secondary)', border: '1px solid var(--border-color)' },
    danger: { background: 'var(--bg-card)', color: 'var(--danger)', border: '1px solid var(--border-color)' },
  }
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{
        ...styles[variant],
        display: 'inline-flex', alignItems: 'center', gap: '6px',
        padding: small ? '5px 10px' : '8px 16px',
        borderRadius: '8px', fontSize: small ? '12px' : '14px', fontWeight: 500,
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.6 : 1,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  )
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={checked ? 'Active — click to switch off' : 'Switched off — click to turn on'}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        width: 36, height: 20, borderRadius: 9999, border: 'none', padding: 2,
        background: checked ? 'var(--success)' : 'var(--border-color)',
        cursor: disabled ? 'not-allowed' : 'pointer', transition: 'background 150ms', flexShrink: 0,
      }}
    >
      <span style={{ display: 'block', width: 16, height: 16, borderRadius: '50%', background: '#ffffff', transform: checked ? 'translateX(16px)' : 'translateX(0)', transition: 'transform 150ms' }} />
    </button>
  )
}

export const SWATCHES = ['#EF4444', '#F97316', '#F59E0B', '#10B981', '#14B8A6', '#3B82F6', '#6366F1', '#7C3AED', '#EC4899', '#6B7280']

export function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
      {SWATCHES.map(c => (
        <button
          key={c}
          type="button"
          aria-label={`Colour ${c}`}
          onClick={() => onChange(c)}
          style={{ width: 22, height: 22, borderRadius: '50%', background: c, cursor: 'pointer', border: value.toUpperCase() === c ? '2px solid var(--text-primary)' : '2px solid transparent', boxShadow: '0 0 0 1px var(--border-color)' }}
        />
      ))}
      <input type="color" value={value} onChange={e => onChange(e.target.value.toUpperCase())} aria-label="Custom colour"
        style={{ width: 28, height: 24, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }} />
    </div>
  )
}

export function EmptyRow({ children }: { children: ReactNode }) {
  return <p style={{ padding: '32px 20px', textAlign: 'center', fontSize: '14px', color: 'var(--text-muted)', margin: 0 }}>{children}</p>
}

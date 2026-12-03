import type { ReactNode } from 'react'

/** Card frame used by the dashboard widgets. */
export function DashCard({ title, description, action, children, className }: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={`rounded-2xl flex flex-col overflow-hidden shadow-sm ${className ?? ''}`}
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
    >
      <header className="flex items-start justify-between gap-3 px-5 py-3" style={{ background: 'rgba(248,250,252,0.5)', borderBottom: '1px solid var(--border-color)' }}>
        <div className="min-w-0">
          <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>{title}</h2>
          {description && <p className="mt-0.5 text-[13px]" style={{ color: 'var(--text-muted)' }}>{description}</p>}
        </div>
        {action}
      </header>
      <div className="flex-1 px-5 py-4">{children}</div>
    </section>
  )
}

/** Marks a widget that shows example numbers until its backend is built. */
export function SampleBadge({ note }: { note: string }) {
  return (
    <span
      title={note}
      className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}
    >
      Sample data
    </span>
  )
}

export function daysSince(date: string, now = new Date()) {
  const d = new Date(date)
  return Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000))
}

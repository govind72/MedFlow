import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** White list card with a header band: icon, title, muted count, actions on the right. */
export function ListCard({ icon: Icon, title, count, actions, children, footer }: {
  icon: LucideIcon
  title: string
  count?: ReactNode
  actions?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <section className="rounded-2xl overflow-hidden min-w-0" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
        <h2 className="flex items-center gap-2 text-[13px] font-bold uppercase" style={{ letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
          <Icon size={14} aria-hidden="true" style={{ color: 'var(--teal-500)' }} />
          {title}
          {count != null && <span className="normal-case font-medium" style={{ letterSpacing: 0, color: 'var(--text-muted)' }}>{count}</span>}
        </h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
      {footer && <div style={{ borderTop: '1px solid var(--border-color)' }}>{footer}</div>}
    </section>
  )
}

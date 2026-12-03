import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** Title row used at the top of every page: icon, title, one-line subtitle, actions on the right. */
export function PageHeader({ icon: Icon, title, subtitle, actions }: {
  icon: LucideIcon
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        <Icon aria-hidden="true" className="h-7 w-7 shrink-0 mt-0.5" style={{ color: 'var(--teal-500)' }} />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  )
}

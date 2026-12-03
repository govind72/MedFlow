import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** Muted icon in a circle, a title, and one line on what to do next. */
export function EmptyState({ icon: Icon, title, description, action }: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-12">
      <span aria-hidden="true" className="flex items-center justify-center w-14 h-14 rounded-full mb-3" style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
        <Icon size={26} />
      </span>
      <p className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm" style={{ color: 'var(--text-muted)' }}>{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

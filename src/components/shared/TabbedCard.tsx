'use client'

import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export type TabDef<K extends string> = { key: K; label: string; Icon: LucideIcon }

/** Section title between the blocks of the page. */
export function SectionTitle({ id, icon: Icon, title, sub, actions }: { id: string; icon: LucideIcon; title: string; sub: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-start gap-2.5">
        <Icon size={20} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: 'var(--teal-500)' }} />
        <div>
          <h2 id={id} className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
          <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{sub}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label={`${title} actions`}>{actions}</div>}
    </div>
  )
}

/** A tabbed card. Arrow keys move between tabs. */
export function TabbedCard<K extends string>({ id, label, tabs, active, onChange, counts, children }: {
  id: string; label: string; tabs: TabDef<K>[]; active: K; onChange: (k: K) => void; counts: Partial<Record<K, number>>; children: ReactNode
}) {
  const refs = useRef<Partial<Record<K, HTMLButtonElement | null>>>({})
  function onKey(e: KeyboardEvent, i: number) {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = tabs[(i + d + tabs.length) % tabs.length].key
    onChange(next)
    refs.current[next]?.focus()
  }
  return (
    <section className="rounded-2xl overflow-hidden min-w-0 shadow-sm" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
      <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto px-3 pt-2" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
        {tabs.map(({ key, label: text, Icon }, i) => {
          const on = active === key
          return (
            <button
              key={key}
              ref={(el) => { refs.current[key] = el }}
              id={`${id}-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${id}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(key)}
              onKeyDown={(e) => onKey(e, i)}
              className="relative flex items-center gap-2 whitespace-nowrap px-3.5 py-3 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-t-lg"
              style={{ fontWeight: on ? 700 : 500, color: on ? 'var(--teal-500)' : 'var(--text-secondary)' }}
            >
              <Icon size={16} aria-hidden="true" />
              {text}
              {counts[key] != null && (
                <span className="rounded-full px-1.5 py-px text-[11px] font-bold tabular-nums"
                  style={{ background: on ? 'var(--teal-50)' : 'var(--bg-card)', color: on ? 'var(--teal-500)' : 'var(--text-muted)', border: '1px solid var(--border-color)' }}>
                  {counts[key]}
                </span>
              )}
              {on && <span aria-hidden="true" className="absolute inset-x-2 -bottom-px h-[3px] rounded-full" style={{ background: 'var(--teal-500)' }} />}
            </button>
          )
        })}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`} className="pb-1">
        {children}
      </div>
    </section>
  )
}

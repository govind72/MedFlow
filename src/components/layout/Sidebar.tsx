'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard,
  Package,
  Users,
  ShoppingCart,
  BarChart3,
  Settings,
  LogOut,
  Search,
  X,
} from 'lucide-react'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { createClient } from '@/lib/supabase/client'

const NAV_ITEMS = [
  {
    section: 'Business',
    items: [
      { href: '/', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/products', label: 'Products', icon: Package },
      { href: '/customers', label: 'Customers', icon: Users },
    ],
  },
  {
    section: 'Management',
    items: [
      { href: '/orders', label: 'Orders', icon: ShoppingCart },
      { href: '/reports', label: 'Reports', icon: BarChart3 },
    ],
  },
  {
    section: 'Admin',
    adminOnly: true,
    items: [
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
]

export const SIDEBAR_NAV = NAV_ITEMS

interface SidebarProps {
  /** Small screens only: whether the slide-out menu is open. */
  open?: boolean
  onClose?: () => void
  onOpenSearch?: () => void
}

export function Sidebar({ open = false, onClose, onOpenSearch }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { businessName, businessSlug, logoUrl, fullName, userRole } =
    useBusinessContext()

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
  }

  function isActive(href: string) {
    if (href === '/') return pathname === '/'
    return pathname.startsWith(href)
  }

  const initials = fullName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  const roleBadgeColors: Record<string, string> = {
    owner: 'var(--teal-500)',
    admin: 'var(--warning)',
    staff: 'var(--text-muted)',
  }

  return (
    <aside
      id="app-sidebar"
      aria-label="Main navigation"
      className={`fixed inset-y-0 left-0 z-40 flex flex-col shrink-0 h-screen overflow-y-auto transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${open ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}
      style={{
        width: '260px',
        background: 'var(--navy-900)',
        borderRight: '1px solid rgba(255,255,255,0.06)',
      }}
    >
      {/* ── Top: Logo + Business ─────────────────────────── */}
      <div
        className="flex items-center gap-3 px-5 py-5"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
      >
        {/* Logo or pill icon */}
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt={businessName}
            className="w-10 h-10 rounded-xl object-cover shrink-0"
            style={{ border: '1px solid rgba(255,255,255,0.1)' }}
          />
        ) : (
          <div
            className="flex items-center justify-center w-10 h-10 rounded-xl shrink-0"
            style={{ background: 'var(--teal-500)' }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <rect x="3" y="9" width="18" height="6" rx="3" fill="white" opacity="0.9" />
              <rect x="3" y="9" width="9" height="6" rx="3" fill="white" />
              <line x1="12" y1="9" x2="12" y2="15" stroke="var(--teal-500)" strokeWidth="1.5" />
            </svg>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p
            className="text-sm font-semibold"
            style={{
              color: 'var(--navy-text)',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              lineHeight: '1.35',
              wordBreak: 'break-word',
            }}
            title={businessName}
          >
            {businessName}
          </p>
          <p
            className="text-xs truncate mt-0.5"
            style={{ color: 'var(--navy-text-muted)' }}
          >
            @{businessSlug}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="lg:hidden flex items-center justify-center w-8 h-8 rounded-lg shrink-0"
            style={{ color: 'var(--navy-text-muted)', background: 'rgba(255,255,255,0.05)' }}
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* ── Quick search ─────────────────────────────────── */}
      {onOpenSearch && (
        <div className="px-3 pt-4">
          <button
            type="button"
            onClick={onOpenSearch}
            className="sidebar-search w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm"
          >
            <Search size={15} className="shrink-0" />
            <span className="flex-1 text-left truncate">Search</span>
            <kbd className="hidden lg:inline text-[11px] px-1.5 py-0.5 rounded-md" style={{ background: 'rgba(255,255,255,0.08)' }}>Ctrl K</kbd>
          </button>
        </div>
      )}

      {/* ── Navigation ──────────────────────────────────── */}
      <nav className="flex-1 px-3 py-4 space-y-6">
        {NAV_ITEMS.filter((g) => !('adminOnly' in g && g.adminOnly) || userRole === 'owner' || userRole === 'admin').map(({ section, items }) => (
          <div key={section}>
            <p
              className="px-3 mb-2 text-[11px] font-medium"
              style={{ color: 'var(--navy-text-muted)', opacity: 0.8 }}
            >
              {section}
            </p>
            <ul className="space-y-0.5">
              {items.map(({ href, label, icon: Icon }) => {
                const active = isActive(href)
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onClose}
                      aria-current={active ? 'page' : undefined}
                      className={`sidebar-link flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium relative${active ? ' is-active' : ''}`}
                    >
                      {/* Active indicator bar */}
                      {active && (
                        <span
                          className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r-full"
                          style={{ background: 'var(--teal-400)' }}
                        />
                      )}
                      <Icon size={17} className="shrink-0" />
                      {label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* ── Bottom: User + Logout ────────────────────────── */}
      <div
        className="px-3 py-4"
        style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
      >
        {/* User info — click to navigate to profile page */}
        <button
          id="sidebar-user-profile"
          type="button"
          onClick={() => { onClose?.(); router.push('/profile') }}
          aria-label="View profile"
          className="w-full flex items-center gap-3 px-3 py-3 rounded-xl mb-1 text-left transition-all duration-150"
          style={{ background: 'rgba(255,255,255,0.03)', border: 'none', cursor: 'pointer' }}
          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.07)')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.03)')}
        >
          {/* Avatar */}
          <div
            className="flex items-center justify-center w-9 h-9 rounded-full shrink-0 text-sm font-semibold"
            style={{
              background: 'var(--teal-500)',
              color: '#ffffff',
            }}
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p
              className="text-sm font-medium truncate"
              style={{ color: 'var(--navy-text)' }}
            >
              {fullName}
            </p>
            {/* Role badge */}
            <span
              className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded-md capitalize mt-0.5"
              style={{
                background: 'rgba(255,255,255,0.07)',
                color: roleBadgeColors[userRole] ?? 'var(--text-muted)',
              }}
            >
              {userRole}
            </span>
          </div>
        </button>

        {/* Logout */}
        <button
          id="sidebar-logout-button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150"
          style={{ color: 'var(--navy-text-muted)' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(239,68,68,0.10)'
            e.currentTarget.style.color = '#FC8181'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent'
            e.currentTarget.style.color = 'var(--navy-text-muted)'
          }}
        >
          <LogOut size={16} />
          Sign out
        </button>
      </div>
    </aside>
  )
}

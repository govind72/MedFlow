'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard,
  Package,
  Users,
  ShoppingCart,
  BarChart3,
  SlidersHorizontal,
  ReceiptIndianRupee,
  AlarmClock,
  BookText,
  BadgePercent,
  LogOut,
  UserCircle,
  ChevronUp,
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
    section: 'Accounts',
    items: [
      { href: '/accounts', label: 'Receipts & Notes', icon: ReceiptIndianRupee },
      { href: '/outstanding', label: 'Outstanding', icon: AlarmClock },
      { href: '/sales-register', label: 'Sales Register', icon: BookText },
    ],
  },
  {
    section: 'Admin',
    adminOnly: true,
    items: [
      { href: '/staff', label: 'Staff & Commission', icon: BadgePercent },
      { href: '/settings', label: 'Customisation', icon: SlidersHorizontal },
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

  // Profile menu at the bottom of the sidebar
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [menuOpen])
  const isAdmin = userRole === 'owner' || userRole === 'admin'
  function go(href: string) { setMenuOpen(false); onClose?.(); router.push(href) }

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
    owner: '#7DD3C0',
    admin: 'var(--warning)',
    staff: 'var(--navy-text-muted)',
  }

  return (
    <aside
      id="app-sidebar"
      aria-label="Main navigation"
      className={`fixed inset-y-0 left-0 z-40 flex flex-col shrink-0 h-screen overflow-y-auto transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${open ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}
      style={{
        width: '256px',
        background: 'var(--navy-900)',
        borderRight: '1px solid var(--navy-800)',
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
            style={{ background: 'var(--sidebar-active)' }}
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
              <line x1="12" y1="9" x2="12" y2="15" stroke="var(--sidebar-active)" strokeWidth="1.5" />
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
              className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--navy-text-muted)' }}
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
                      className={`sidebar-link flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium relative${active ? ' is-active' : ''}`}
                    >
                      <Icon size={16} className="shrink-0" aria-hidden="true" />
                      {label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* ── Bottom: profile button with its menu ─────────── */}
      <div ref={menuRef} className="relative px-3 py-4" style={{ borderTop: '1px solid var(--navy-800)' }}>
        {menuOpen && (
          <div role="menu" aria-label="Profile menu" className="palette-enter absolute left-3 right-3 bottom-full mb-2 rounded-xl p-1.5 shadow-lg"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
            <div className="px-3 py-2 mb-1" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{fullName}</p>
              <p className="text-[12px] capitalize" style={{ color: 'var(--text-muted)' }}>{userRole} · {businessName}</p>
            </div>
            <button type="button" role="menuitem" onClick={() => go('/profile')} className="profile-menu-item">
              <UserCircle size={16} aria-hidden="true" /> My profile
            </button>
            {isAdmin && (
              <button type="button" role="menuitem" onClick={() => go('/settings')} className="profile-menu-item">
                <SlidersHorizontal size={16} aria-hidden="true" /> Customisation
              </button>
            )}
            <button type="button" role="menuitem" onClick={handleLogout} className="profile-menu-item is-danger">
              <LogOut size={16} aria-hidden="true" /> Sign out
            </button>
          </div>
        )}
        <button
          id="sidebar-user-profile"
          type="button"
          onClick={() => setMenuOpen(v => !v)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="sidebar-profile w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left"
        >
          <div className="flex items-center justify-center w-9 h-9 rounded-full shrink-0 text-sm font-semibold" style={{ background: 'var(--sidebar-active)', color: '#ffffff' }}>
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate" style={{ color: 'var(--navy-text)' }}>{fullName}</p>
            <span className="inline-block text-[11px] font-semibold px-1.5 py-0.5 rounded-md capitalize mt-0.5"
              style={{ background: 'rgba(255,255,255,0.07)', color: roleBadgeColors[userRole] ?? 'var(--navy-text-muted)' }}>
              {userRole}
            </span>
          </div>
          <ChevronUp size={16} aria-hidden="true" style={{ color: 'var(--navy-text-muted)', transform: menuOpen ? 'none' : 'rotate(180deg)', transition: 'transform 200ms' }} />
        </button>
      </div>
    </aside>
  )
}

'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { Menu, Search } from 'lucide-react'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { Sidebar } from './Sidebar'
import { CommandPalette } from './CommandPalette'

/**
 * The page frame: sidebar on large screens, a top bar with a slide-out menu
 * on phones and tablets, and the Ctrl+K quick search everywhere.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const { businessName } = useBusinessContext()
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const openSearch = useCallback(() => { setMenuOpen(false); setSearchOpen(true) }, [])

  // Close the slide-out menu whenever the page changes.
  useEffect(() => { Promise.resolve().then(closeMenu) }, [pathname, closeMenu])

  // Escape closes the menu; Ctrl/Cmd+K opens quick search.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(v => !v)
      } else if (e.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: 'var(--bg-page)' }}>
      <a href="#main-content" className="skip-link">Skip to content</a>

      <Sidebar open={menuOpen} onClose={closeMenu} onOpenSearch={openSearch} />

      {/* Dimmed backdrop behind the slide-out menu */}
      {menuOpen && (
        <div
          aria-hidden="true"
          onClick={closeMenu}
          className="fixed inset-0 z-30 lg:hidden"
          style={{ background: 'rgba(0,0,0,0.4)' }}
        />
      )}

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Top bar, small screens only */}
        <header
          className="lg:hidden flex items-center gap-3 px-4 shrink-0"
          style={{ height: 56, background: 'var(--navy-900)', color: 'var(--navy-text)' }}
        >
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-controls="app-sidebar"
            aria-expanded={menuOpen}
            className="flex items-center justify-center w-10 h-10 rounded-lg"
            style={{ background: 'rgba(255,255,255,0.06)' }}
          >
            <Menu size={20} />
          </button>
          <span className="flex-1 truncate text-sm font-semibold">{businessName}</span>
          <button
            type="button"
            onClick={openSearch}
            aria-label="Search"
            className="flex items-center justify-center w-10 h-10 rounded-lg"
            style={{ background: 'rgba(255,255,255,0.06)' }}
          >
            <Search size={18} />
          </button>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto p-4 sm:p-6 outline-none">
          <div key={pathname} className="page-fade mx-auto max-w-7xl 2xl:max-w-[1600px] pb-20">
            {children}
          </div>
        </main>
      </div>

      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}

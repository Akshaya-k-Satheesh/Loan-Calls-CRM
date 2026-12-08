import { Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { usePortal } from '@/context/PortalContext'
import { cn } from '@/lib/utils'
import { Brand } from './Brand'
import type { NavItem } from './nav'
import { UserMenu } from './UserMenu'

function SidebarNav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const { to } = usePortal()
  let lastGroup: string | undefined
  return (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2 scroll-thin" aria-label="Main">
      {items.map((item) => {
        const header = item.group && item.group !== lastGroup ? item.group : null
        lastGroup = item.group
        return (
          <div key={item.path}>
            {header && <div className="px-3 pt-4 pb-1.5 text-[11px] font-semibold tracking-wider text-sidebar-foreground/45 uppercase">{header}</div>}
            <NavLink
              to={to(item.path)}
              end={item.path === ''}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors',
                  isActive
                    ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_2px_0_0_var(--sidebar-primary)]'
                    : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                )
              }
            >
              <item.icon className="size-4 shrink-0 opacity-90" />
              {item.label}
            </NavLink>
          </div>
        )
      })}
    </nav>
  )
}

function SidebarBody({ items, title, onNavigate }: { items: NavItem[]; title: string; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center px-5 text-white">
        <Brand sub={title} />
      </div>
      <SidebarNav items={items} onNavigate={onNavigate} />
      <div className="border-t border-sidebar-border p-4 text-[11px] text-sidebar-foreground/50">Loan Sales & Call Centre CRM</div>
    </div>
  )
}

/** Desktop shell used by the Admin and Staff portals (collapses to a drawer below lg). */
export function AppShell({ items, title }: { items: NavItem[]; title: string }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="min-h-dvh bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <SidebarBody items={items} title={title} />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 border-0 p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarBody items={items} title={title} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur sm:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu />
          </Button>
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="ml-auto">
            <UserMenu />
          </div>
        </header>
        <main className="mx-auto max-w-[1400px] p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

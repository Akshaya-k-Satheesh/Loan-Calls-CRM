import { ChevronLeft, Grid2x2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { usePortal } from '@/context/PortalContext'
import { cn } from '@/lib/utils'
import { Brand } from './Brand'
import { ADMIN_NAV, MOBILE_TABS } from './nav'
import { UserMenu } from './UserMenu'

/**
 * App-style admin portal at /admin-mobile. Renders the same admin pages inside a phone-width
 * frame with a top app bar, bottom tab bar and a "More" sheet for the remaining modules.
 */
export function MobileAdminLayout() {
  const { to, base } = usePortal()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [more, setMore] = useState(false)
  useEffect(() => {
    document.getElementById('mobile-scroll')?.scrollTo(0, 0)
    setMore(false)
  }, [pathname])

  const sub = pathname.slice(base.length)
  const current = [...ADMIN_NAV].sort((a, b) => b.path.length - a.path.length).find((n) => (n.path === '' ? sub === '' || sub === '/' : sub.startsWith(n.path)))
  const isDetail = current && current.path !== '' && sub.replace(current.path, '').replace(/\//g, '') !== ''
  const tabs = MOBILE_TABS.map((p) => ADMIN_NAV.find((n) => n.path === p)!)
  const inMore = current && !MOBILE_TABS.includes(current.path)

  return (
    <div className="min-h-dvh bg-slate-200/70 sm:py-6">
      <div className="relative mx-auto flex h-dvh max-w-[440px] flex-col overflow-hidden bg-background sm:h-[calc(100dvh-3rem)] sm:rounded-[2rem] sm:shadow-2xl sm:ring-8 sm:ring-slate-900">
        <header className="z-10 flex h-14 shrink-0 items-center gap-2 bg-sidebar px-3 text-white">
          {isDetail ? (
            <button type="button" onClick={() => navigate(-1)} className="flex items-center gap-1 rounded-lg p-1.5 text-sm hover:bg-white/10" aria-label="Back">
              <ChevronLeft className="size-5" />
              <span className="font-medium">{current?.label}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <Brand />
            </div>
          )}
          <div className="ml-auto [&_button]:hover:bg-white/10">
            <UserMenu compact />
          </div>
        </header>

        <main id="mobile-scroll" className="flex-1 overflow-y-auto overscroll-contain p-4 pb-24">
          <Outlet />
        </main>

        <nav className="safe-bottom absolute inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t bg-card/95 backdrop-blur" aria-label="Mobile">
          {tabs.map((t) => (
            <NavLink key={t.path} to={to(t.path)} end={t.path === ''}
              className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium', isActive ? 'text-primary' : 'text-muted-foreground')}>
              <t.icon className="size-5" />
              {t.label === 'Loan Applications' ? 'Loans' : t.label}
            </NavLink>
          ))}
          <button type="button" onClick={() => setMore(true)}
            className={cn('flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium', inMore ? 'text-primary' : 'text-muted-foreground')}>
            <Grid2x2 className="size-5" />
            More
          </button>
        </nav>

        <Sheet open={more} onOpenChange={setMore}>
          <SheetContent side="bottom" className="mx-auto max-w-[440px] rounded-t-2xl pb-8">
            <SheetHeader>
              <SheetTitle>All modules</SheetTitle>
            </SheetHeader>
            <div className="grid grid-cols-3 gap-2 px-4">
              {ADMIN_NAV.map((n) => (
                <NavLink key={n.path} to={to(n.path)} end={n.path === ''}
                  className={({ isActive }) => cn('flex flex-col items-center gap-2 rounded-xl border p-3 text-center text-xs font-medium',
                    isActive ? 'border-primary/40 bg-accent text-primary' : 'bg-card text-foreground hover:bg-muted')}>
                  <span className="grid size-9 place-items-center rounded-lg bg-muted"><n.icon className="size-4.5" /></span>
                  {n.label}
                </NavLink>
              ))}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  )
}

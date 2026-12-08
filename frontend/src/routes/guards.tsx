import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import type { Role } from '@/types'

export function FullPageLoader() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background">
      <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-label="Loading" />
    </div>
  )
}

export const homeFor = (role?: Role) => (role === 'ADMIN' ? '/admin' : '/staff')

/** Client-side guard for UX only — every API endpoint enforces the same rules server-side. */
export function RequireRole({ role }: { role: Role }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading && !user) return <FullPageLoader />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (user.role !== role) return <Navigate to={homeFor(user.role)} replace />
  return <Outlet />
}

export function RedirectHome() {
  const { user, loading } = useAuth()
  if (loading && !user) return <FullPageLoader />
  return <Navigate to={user ? homeFor(user.role) : '/login'} replace />
}

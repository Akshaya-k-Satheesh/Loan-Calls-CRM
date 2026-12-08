import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'
import type { User } from '@/types'

const auth: { user: User | null; loading: boolean } = { user: null, loading: false }
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ ...auth, isAdmin: auth.user?.role === 'ADMIN' }) }))

const { RequireRole } = await import('@/routes/guards')

const user = (role: 'ADMIN' | 'STAFF') => ({ id: 1, email: 'x@y.z', full_name: 'X', role } as User)

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>login page</p>} />
        <Route element={<RequireRole role="ADMIN" />}><Route path="/admin" element={<p>admin area</p>} /></Route>
        <Route element={<RequireRole role="STAFF" />}><Route path="/staff" element={<p>staff area</p>} /></Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('route protection', () => {
  it('sends anonymous users to login', () => {
    auth.user = null
    renderAt('/admin')
    expect(screen.getByText('login page')).toBeInTheDocument()
  })
  it('lets admins into the admin area', () => {
    auth.user = user('ADMIN')
    renderAt('/admin')
    expect(screen.getByText('admin area')).toBeInTheDocument()
  })
  it('redirects staff away from the admin area to their own portal', () => {
    auth.user = user('STAFF')
    renderAt('/admin')
    expect(screen.getByText('staff area')).toBeInTheDocument()
  })
  it('shows a loader while the session is being restored', () => {
    auth.user = null
    auth.loading = true
    renderAt('/staff')
    expect(screen.getByLabelText('Loading')).toBeInTheDocument()
    auth.loading = false
  })
})

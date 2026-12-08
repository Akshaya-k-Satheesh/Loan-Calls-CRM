import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'

const login = vi.fn()
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false, login }) }))
const { default: LoginPage } = await import('@/pages/auth/LoginPage')

describe('login form', () => {
  it('validates before calling the API', async () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Email'), 'not-an-email')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Enter a valid email')).toBeInTheDocument()
    expect(await screen.findByText('Password is required')).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
  })
  it('submits valid credentials', async () => {
    login.mockResolvedValue({ full_name: 'Sarah Admin', role: 'ADMIN' })
    render(<MemoryRouter><LoginPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Email'), 'admin@demo.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Admin@12345')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    expect(login).toHaveBeenCalledWith('admin@demo.com', 'Admin@12345')
  })
})

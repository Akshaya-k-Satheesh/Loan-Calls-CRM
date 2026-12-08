import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setSessionExpiredHandler, tokens } from '@/services/api'
import { authApi } from '@/services/endpoints'
import type { User } from '@/types'

interface AuthState {
  user: User | null
  loading: boolean
  isAdmin: boolean
  login: (email: string, password: string) => Promise<User>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)
const USER_KEY = 'crm.user'

function cachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [user, setUser] = useState<User | null>(() => (tokens.access ? cachedUser() : null))
  const [loading, setLoading] = useState<boolean>(() => !!tokens.access)

  const clear = useCallback(() => {
    tokens.clear()
    localStorage.removeItem(USER_KEY)
    setUser(null)
    qc.clear()
  }, [qc])

  const store = (u: User) => {
    localStorage.setItem(USER_KEY, JSON.stringify(u))
    setUser(u)
  }

  // Validate the stored session on load (also refreshes role/target from the server).
  useEffect(() => {
    setSessionExpiredHandler(clear)
    if (!tokens.access) return
    authApi
      .me()
      .then(store)
      .catch(clear)
      .finally(() => setLoading(false))
  }, [clear])

  const login = useCallback(async (email: string, password: string) => {
    const data = await authApi.login(email, password)
    tokens.set(data.access, data.refresh)
    store(data.user)
    return data.user
  }, [])

  const logout = useCallback(async () => {
    const refresh = tokens.refresh
    try {
      if (refresh) await authApi.logout(refresh)
    } catch {
      /* token may already be invalid; logging out locally is enough */
    }
    clear()
  }, [clear])

  const refreshUser = useCallback(async () => {
    store(await authApi.me())
  }, [])

  const value = useMemo(
    () => ({ user, loading, isAdmin: user?.role === 'ADMIN', login, logout, refreshUser }),
    [user, loading, login, logout, refreshUser],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

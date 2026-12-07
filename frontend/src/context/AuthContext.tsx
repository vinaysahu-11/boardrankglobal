import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api'

export type PlatformRole =
  | 'USER'
  | 'SUPER_ADMIN'
  | 'FINANCE_ADMIN'
  | 'BUSINESS_MODERATOR'
  | 'AUCTION_MANAGER'
  | 'CONTENT_MANAGER'
  | 'SUPPORT_ADMIN'

export interface AuthUser {
  id: string
  email: string
  fullName: string
  countryCode: string
  status: 'active' | 'suspended' | 'blocked'
  emailVerified: boolean
  roles: PlatformRole[]
  isAdmin: boolean
  unreadNotifications: number
  lastLoginAt: string | null
  createdAt: string
}

interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  login: (email: string, password: string) => Promise<AuthUser>
  register: (input: { email: string; password: string; fullName: string; countryCode: string }) => Promise<AuthUser>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: AuthUser }>('/api/auth/me')
      setUser(data.user)
    } catch {
      if (!getStoredToken()) {
        setUser(null)
      } else {
        setStoredToken(null)
        setUser(null)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshUser()
  }, [refreshUser])

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    setStoredToken(data.token)
    setUser(data.user)
    return data.user
  }, [])

  const register = useCallback(
    async (input: { email: string; password: string; fullName: string; countryCode: string }) => {
      const data = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      })
      setStoredToken(data.token)
      setUser(data.user)
      return data.user
    },
    [],
  )

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' })
    } finally {
      setStoredToken(null)
      setUser(null)
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { LoadingBlock } from './UiPrimitives'

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="brg-platform" style={{ padding: '3rem 1.5rem' }}>
        <LoadingBlock label="Verifying authenticated session..." />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return <>{children}</>
}

export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="brg-platform" style={{ padding: '3rem 1.5rem' }}>
        <LoadingBlock label="Checking administrator authorization..." />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (!user.isAdmin) {
    return (
      <div className="brg-platform" style={{ padding: '4rem 1.5rem', maxWidth: 560, marginInline: 'auto' }}>
        <div className="brg-card">
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>
            ACCESS DENIED (403)
          </div>
          <h1 className="brg-page-title" style={{ marginBottom: '0.6rem' }}>
            Administrator Privileges Required
          </h1>
          <p style={{ color: 'var(--p-muted)', marginBottom: '1.25rem' }}>
            Your account ({user.email}) is registered as a standard Business User and does not hold administrative role permissions.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <Link to="/dashboard" className="brg-btn brg-btn-primary">
              Go to Business Dashboard
            </Link>
            <Link to="/" className="brg-btn brg-btn-secondary">
              Return to Public Site
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return <>{children}</>
}

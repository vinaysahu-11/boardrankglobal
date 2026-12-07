import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ErrorBanner } from '../../components/platform/UiPrimitives'
import { useAuth } from '../../context/AuthContext'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const user = await login(email, password)
      const from = (location.state as { from?: string } | null)?.from
      if (from && (!from.startsWith('/admin') || user.isAdmin)) {
        navigate(from, { replace: true })
        return
      }
      navigate(user.isAdmin ? '/admin' : '/dashboard', { replace: true })
    } catch (err: any) {
      setError(err.message || 'Sign in failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="brg-auth-shell">
      <aside className="brg-auth-aside">
        <div>
          <Link to="/" className="brg-auth-brand">
            <span className="brg-auth-brand-title">BOARDRANK GLOBAL</span>
          </Link>
          <div className="brg-auth-hero">
            <div className="brg-auth-eyebrow">SOVEREIGN ENTERPRISE REGISTRY & AUCTION CONSOLE</div>
            <h1 className="brg-auth-heading">
              Global Rankings. <em>Verified Presence.</em>
            </h1>
            <p style={{ color: 'rgba(247, 246, 242, 0.78)', fontSize: 15 }}>
              Access your corporate verification dashboard, organic ranking telemetry, pay-to-rank sponsored auctions, invoices, and team governance.
            </p>
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'rgba(247, 246, 242, 0.62)' }} className="brg-mono">
          195+ SOVEREIGN MARKETS • 22 INDUSTRIES • REAL-TIME AUCTION SETTLEMENT
        </div>
      </aside>

      <main className="brg-auth-main">
        <div className="brg-auth-card">
          <div className="brg-page-kicker">AUTHENTICATION</div>
          <h2 className="brg-page-title" style={{ marginBottom: '0.35rem' }}>
            Sign In to BRG
          </h2>
          <p style={{ color: 'var(--p-muted)', marginBottom: '1.5rem', fontSize: 13.5 }}>
            Enter your business or administrator credentials.
          </p>

          <ErrorBanner message={error} onDismiss={() => setError(null)} />

          <form onSubmit={handleSubmit}>
            <div className="brg-field">
              <label htmlFor="login-email" className="brg-label">
                Work Email
              </label>
              <input
                id="login-email"
                type="email"
                className="brg-input"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@enterprise.com"
              />
            </div>

            <div className="brg-field">
              <label htmlFor="login-password" className="brg-label">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                className="brg-input"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', fontSize: 13 }}>
              <Link to="/forgot-password" style={{ color: 'var(--p-forest)', fontWeight: 600 }}>
                Forgot password?
              </Link>
              <Link to="/" style={{ color: 'var(--p-muted)' }}>
                Back to homepage
              </Link>
            </div>

            <button type="submit" className="brg-btn brg-btn-primary" style={{ width: '100%' }} disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--p-border)', fontSize: 13, textAlign: 'center' }}>
            New to BOARDRANK GLOBAL?{' '}
            <Link to="/register" style={{ color: 'var(--p-terracotta)', fontWeight: 700 }}>
              Register Business Account
            </Link>
          </div>
        </div>
      </main>
    </div>
  )
}

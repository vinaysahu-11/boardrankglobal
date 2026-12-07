import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ErrorBanner } from '../../components/platform/UiPrimitives'
import { useAuth } from '../../context/AuthContext'
import { COUNTRIES } from '../../lib/format'

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [countryCode, setCountryCode] = useState('US')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await register({ fullName, email, countryCode, password })
      navigate('/dashboard', { replace: true })
    } catch (err: any) {
      setError(err.message || 'Registration failed.')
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
            <div className="brg-auth-eyebrow">NEW BUSINESS ONBOARDING</div>
            <h1 className="brg-auth-heading">
              Establish Your <em>Verified Entity.</em>
            </h1>
            <p style={{ color: 'rgba(247, 246, 242, 0.78)', fontSize: 15 }}>
              Register an executive workspace to manage corporate profiles, submit verification documents, compete in sponsored ranking auctions, and monitor international reach.
            </p>
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'rgba(247, 246, 242, 0.62)' }} className="brg-mono">
          ORGANIC & SPONSORED RANKINGS ARE STRICTLY SEPARATED
        </div>
      </aside>

      <main className="brg-auth-main">
        <div className="brg-auth-card">
          <div className="brg-page-kicker">BUSINESS ACCOUNT</div>
          <h2 className="brg-page-title" style={{ marginBottom: '0.35rem' }}>
            Create Enterprise Account
          </h2>
          <p style={{ color: 'var(--p-muted)', marginBottom: '1.5rem', fontSize: 13.5 }}>
            Standard accounts receive immediate Business Dashboard access.
          </p>

          <ErrorBanner message={error} onDismiss={() => setError(null)} />

          <form onSubmit={handleSubmit}>
            <div className="brg-field">
              <label htmlFor="reg-name" className="brg-label">
                Full Name
              </label>
              <input
                id="reg-name"
                type="text"
                className="brg-input"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Elena Vance"
              />
            </div>

            <div className="brg-field">
              <label htmlFor="reg-email" className="brg-label">
                Work Email
              </label>
              <input
                id="reg-email"
                type="email"
                className="brg-input"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="elena@enterprise.com"
              />
            </div>

            <div className="brg-field">
              <label htmlFor="reg-country" className="brg-label">
                Primary Country / Jurisdiction
              </label>
              <select
                id="reg-country"
                className="brg-select"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
              >
                {COUNTRIES.filter((c) => c.code !== 'GLOBAL').map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="brg-field">
              <label htmlFor="reg-password" className="brg-label">
                Password (min 8 characters)
              </label>
              <input
                id="reg-password"
                type="password"
                className="brg-input"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
              />
            </div>

            <button type="submit" className="brg-btn brg-btn-primary" style={{ width: '100%', marginTop: '0.5rem' }} disabled={submitting}>
              {submitting ? 'Creating workspace...' : 'Create Business Account'}
            </button>
          </form>

          <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--p-border)', fontSize: 13, textAlign: 'center' }}>
            Already registered?{' '}
            <Link to="/login" style={{ color: 'var(--p-forest)', fontWeight: 700 }}>
              Sign In
            </Link>
          </div>
        </div>
      </main>
    </div>
  )
}

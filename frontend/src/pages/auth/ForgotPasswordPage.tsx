import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ErrorBanner, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [token, setToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [step, setStep] = useState<'request' | 'reset'>('request')
  const [devPreviewToken, setDevPreviewToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleRequest = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      const res = await apiRequest<{ message: string; developmentResetToken?: string }>(
        '/api/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ email }) },
      )
      setSuccess(res.message)
      if (res.developmentResetToken) {
        setDevPreviewToken(res.developmentResetToken)
        setToken(res.developmentResetToken)
      }
      setStep('reset')
    } catch (err: any) {
      setError(err.message || 'Unable to process reset request.')
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      })
      setSuccess(res.message)
    } catch (err: any) {
      setError(err.message || 'Unable to reset password.')
    } finally {
      setBusy(false)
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
            <div className="brg-auth-eyebrow">CREDENTIAL RECOVERY</div>
            <h1 className="brg-auth-heading">
              Restore <em>Account Access.</em>
            </h1>
            <p style={{ color: 'rgba(247, 246, 242, 0.78)', fontSize: 15 }}>
              Time-limited cryptographic tokens reset your password and revoke prior active sessions automatically.
            </p>
          </div>
        </div>
        <div className="brg-mono" style={{ fontSize: 12, color: 'rgba(247,246,242,0.62)' }}>
          SECURITY PROTOCOL • SCRYPT + SESSION REVOCATION
        </div>
      </aside>

      <main className="brg-auth-main">
        <div className="brg-auth-card">
          <div className="brg-page-kicker">PASSWORD RECOVERY</div>
          <h2 className="brg-page-title" style={{ marginBottom: '0.4rem' }}>
            {step === 'request' ? 'Forgot Password' : 'Reset Password'}
          </h2>
          <p style={{ color: 'var(--p-muted)', marginBottom: '1.25rem', fontSize: 13.5 }}>
            {step === 'request'
              ? 'Enter the email associated with your account to generate a reset token.'
              : 'Enter your reset token and choose a new password.'}
          </p>

          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          <SuccessBanner message={success} />

          {devPreviewToken && (
            <div className="brg-alert is-info" style={{ wordBreak: 'break-all' }}>
              <strong>Development Reset Token:</strong> <code className="brg-mono">{devPreviewToken}</code>
            </div>
          )}

          {step === 'request' ? (
            <form onSubmit={handleRequest}>
              <div className="brg-field">
                <label htmlFor="fp-email" className="brg-label">
                  Account Email
                </label>
                <input
                  id="fp-email"
                  type="email"
                  className="brg-input"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <button type="submit" className="brg-btn brg-btn-primary" style={{ width: '100%' }} disabled={busy}>
                {busy ? 'Generating...' : 'Send Reset Instructions'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleReset}>
              <div className="brg-field">
                <label htmlFor="fp-token" className="brg-label">
                  Reset Token
                </label>
                <input
                  id="fp-token"
                  type="text"
                  className="brg-input brg-mono"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </div>
              <div className="brg-field">
                <label htmlFor="fp-new-pass" className="brg-label">
                  New Password (min 8 chars)
                </label>
                <input
                  id="fp-new-pass"
                  type="password"
                  className="brg-input"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="brg-btn brg-btn-primary" style={{ width: '100%' }} disabled={busy}>
                {busy ? 'Updating...' : 'Confirm Password Reset'}
              </button>
            </form>
          )}

          <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <Link to="/login" style={{ color: 'var(--p-forest)', fontWeight: 600 }}>
              Back to Sign In
            </Link>
            {step === 'reset' && (
              <button type="button" onClick={() => setStep('request')} style={{ background: 'none', border: 'none', color: 'var(--p-muted)', cursor: 'pointer' }}>
                Request another token
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

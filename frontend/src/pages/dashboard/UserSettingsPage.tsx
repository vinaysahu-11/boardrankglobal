import { useState, type FormEvent } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, SuccessBanner } from '../../components/platform/UiPrimitives'
import { useAuth } from '../../context/AuthContext'
import { apiRequest } from '../../lib/api'
import { COUNTRIES } from '../../lib/format'

export default function UserSettingsPage() {
  const { user, refreshUser } = useAuth()
  const [fullName, setFullName] = useState(user?.fullName || '')
  const [countryCode, setCountryCode] = useState(user?.countryCode || 'US')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, countryCode }),
      })
      await refreshUser()
      setSuccess('Profile preferences updated.')
    } catch (e: any) {
      setError(e.message)
    }
  }

  const changePassword = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      setCurrentPassword('')
      setNewPassword('')
      setSuccess('Password rotated successfully.')
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="user" title="Account Settings">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">ACCOUNT SECURITY</div>
          <h1 className="brg-page-title">User Settings</h1>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-grid-2">
        <form onSubmit={saveProfile} className="brg-card">
          <h3 className="brg-card-title" style={{ marginBottom: '1rem' }}>Profile Details</h3>
          <div className="brg-field">
            <label className="brg-label">Email (Immutable)</label>
            <input className="brg-input" disabled value={user?.email || ''} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Full Name</label>
            <input className="brg-input" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Country</label>
            <select className="brg-select" value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
              {COUNTRIES.filter((c) => c.code !== 'GLOBAL').map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="brg-btn brg-btn-primary">Save Profile</button>
        </form>

        <form onSubmit={changePassword} className="brg-card">
          <h3 className="brg-card-title" style={{ marginBottom: '1rem' }}>Change Password</h3>
          <div className="brg-field">
            <label className="brg-label">Current Password</label>
            <input type="password" className="brg-input" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">New Password (min 8 chars)</label>
            <input type="password" className="brg-input" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          <button type="submit" className="brg-btn brg-btn-accent">Update Password</button>
        </form>
      </div>
    </PlatformShell>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'

const TEAM_ROLES = ['OWNER', 'BUSINESS_ADMIN', 'MARKETING_MANAGER', 'FINANCE_MANAGER', 'VIEWER'] as const

export default function TeamManagementPage() {
  const [members, setMembers] = useState<any[]>([])
  const [businesses, setBusinesses] = useState<any[]>([])
  const [businessId, setBusinessId] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('MARKETING_MANAGER')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const [teamRes, bizRes] = await Promise.all([
        apiRequest<any>('/api/dashboard/team'),
        apiRequest<any>('/api/dashboard/businesses'),
      ])
      setMembers(teamRes.members || [])
      setBusinesses(bizRes.businesses || [])
      if ((bizRes.businesses || []).length > 0 && !businessId) {
        setBusinessId(bizRes.businesses[0].id)
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const invite = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    try {
      await apiRequest('/api/dashboard/team/invite', {
        method: 'POST',
        body: JSON.stringify({ businessId, email, role }),
      })
      setEmail('')
      setSuccess('Team invitation saved.')
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const updateRole = async (memberId: string, nextRole: string) => {
    setError(null)
    try {
      await apiRequest(`/api/dashboard/team/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      })
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const removeMember = async (memberId: string) => {
    setError(null)
    try {
      await apiRequest(`/api/dashboard/team/${memberId}`, { method: 'DELETE' })
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="user" title="Team & Access Control">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">ORGANIZATION ACCESS</div>
          <h1 className="brg-page-title">Team Management</h1>
          <p className="brg-page-subtitle">Invite colleagues and assign scoped business permissions (Owner, Business Admin, Marketing, Finance, Viewer).</p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-card" style={{ marginBottom: '1.25rem' }}>
        <h3 className="brg-card-title" style={{ marginBottom: '0.85rem' }}>Invite Team Member</h3>
        <form onSubmit={invite} className="brg-form-grid">
          <div className="brg-field">
            <label className="brg-label">Business</label>
            <select className="brg-select" required value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Member Email</label>
            <input type="email" className="brg-input" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@enterprise.com" />
          </div>
          <div className="brg-field">
            <label className="brg-label">Role</label>
            <select className="brg-select" value={role} onChange={(e) => setRole(e.target.value)}>
              {TEAM_ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div className="brg-field" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="brg-btn brg-btn-primary" disabled={businesses.length === 0}>Send Invitation</button>
          </div>
        </form>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : members.length === 0 ? (
        <EmptyState title="No team members yet" description="Register a business and invite team members above." />
      ) : (
        <div className="brg-table-wrap">
          <table className="brg-table">
            <thead>
              <tr>
                <th>Business</th>
                <th>Email / Name</th>
                <th>Role</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td style={{ fontWeight: 600 }}>{m.business_name}</td>
                  <td>
                    <div>{m.full_name || m.invited_email}</div>
                    <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>{m.invited_email}</div>
                  </td>
                  <td>
                    <select className="brg-select" style={{ minHeight: 32 }} value={m.role} onChange={(e) => void updateRole(m.id, e.target.value)}>
                      {TEAM_ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </td>
                  <td><StatusBadge status={m.status} /></td>
                  <td>
                    <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void removeMember(m.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PlatformShell>
  )
}

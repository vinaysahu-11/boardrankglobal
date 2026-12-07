import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { useAuth } from '../../context/AuthContext'
import { apiRequest } from '../../lib/api'
import { formatDateTime } from '../../lib/format'

const ADMIN_ROLES = [
  { value: 'SUPER_ADMIN', label: 'SUPER_ADMIN — Full Platform & RBAC Authority' },
  { value: 'FINANCE_ADMIN', label: 'FINANCE_ADMIN — Payments, Refunds & CSV Reports' },
  { value: 'BUSINESS_MODERATOR', label: 'BUSINESS_MODERATOR — KYB Verifications & Entities' },
  { value: 'AUCTION_MANAGER', label: 'AUCTION_MANAGER — Auctions, Bids & Rankings' },
  { value: 'CONTENT_MANAGER', label: 'CONTENT_MANAGER — Taxonomy & Editorial Content' },
  { value: 'SUPPORT_ADMIN', label: 'SUPPORT_ADMIN — User Accounts & Support Oversight' },
  { value: 'USER', label: 'USER — Standard Business Operator' },
]

export default function AdminRolesPage() {
  const { user: currentUser } = useAuth()
  const [assignments, setAssignments] = useState<any[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('BUSINESS_MODERATOR')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const data = await apiRequest<any>('/api/admin/roles')
      setAssignments(data.assignments || [])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const assignRole = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      await apiRequest('/api/admin/roles/assign', {
        method: 'POST',
        body: JSON.stringify({ email, role }),
      })
      setSuccess(`Assigned ${role} to ${email}.`)
      setEmail('')
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const revokeRole = async (userId: string, roleName: string, targetEmail: string) => {
    if (!window.confirm(`Revoke ${roleName} from ${targetEmail}?`)) return
    setError(null)
    setSuccess(null)
    try {
      await apiRequest('/api/admin/roles/revoke', {
        method: 'DELETE',
        body: JSON.stringify({ userId, role: roleName }),
      })
      setSuccess(`Revoked ${roleName} from ${targetEmail}.`)
      await load()
    } catch (err: any) {
      setError(err.message)
    }
  }

  return (
    <PlatformShell mode="admin" title="Roles & Access Control">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>AUTHORIZATION MATRIX</div>
          <h1 className="brg-page-title">Admin Roles & RBAC Assignments</h1>
          <p className="brg-page-subtitle">
            Delegate scoped administrative permissions to verified operator accounts. Every role mutation is recorded in the audit log.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-card" style={{ marginBottom: '1.5rem' }}>
        <div className="brg-card-header">
          <h2 className="brg-card-title">Assign Platform Role</h2>
        </div>
        <form onSubmit={assignRole} className="brg-form-grid">
          <div className="brg-field">
            <label className="brg-label" htmlFor="rbac-email">Existing User Email</label>
            <input id="rbac-email" type="email" className="brg-input" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="operator@boardrank.org" />
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="rbac-role">Role Grant</label>
            <select id="rbac-role" className="brg-select" value={role} onChange={(e) => setRole(e.target.value)}>
              {ADMIN_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <div className="brg-form-full">
            <button type="submit" className="brg-btn brg-btn-primary" disabled={busy}>
              {busy ? 'Assigning...' : 'Grant Role'}
            </button>
          </div>
        </form>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : assignments.length === 0 ? (
        <EmptyState title="No role records found" description="Platform RBAC grants are displayed here." />
      ) : (
        <div className="brg-table-wrap">
          <table className="brg-table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Assigned Role</th>
                <th>Account Status</th>
                <th>Granted On</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((a) => {
                const isSelfSuper = a.user_id === currentUser?.id && a.role === 'SUPER_ADMIN'
                return (
                  <tr key={a.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{a.full_name}</div>
                      <div className="brg-mono" style={{ fontSize: 12, color: 'var(--p-muted)' }}>{a.email}</div>
                    </td>
                    <td><span className="brg-badge is-success">{a.role}</span></td>
                    <td><StatusBadge status={a.status} /></td>
                    <td className="brg-mono" style={{ fontSize: 12 }}>{formatDateTime(a.created_at)}</td>
                    <td>
                      {isSelfSuper ? (
                        <span style={{ fontSize: 12, color: 'var(--p-muted)' }}>Active self lock</span>
                      ) : (
                        <button
                          type="button"
                          className="brg-btn brg-btn-danger brg-btn-sm"
                          onClick={() => void revokeRole(a.user_id, a.role, a.email)}
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </PlatformShell>
  )
}

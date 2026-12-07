import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ConfirmDialog, ErrorBanner, LoadingBlock, PaginationBar, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { COUNTRIES, formatDateTime } from '../../lib/format'

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [country, setCountry] = useState('')
  const [status, setStatus] = useState('')
  const [detail, setDetail] = useState<any>(null)
  const [pendingAction, setPendingAction] = useState<{ userId: string; status: string; email: string } | null>(null)
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = async (targetPage = page) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: String(targetPage), limit: '20' })
      if (q) params.set('q', q)
      if (country) params.set('country', country)
      if (status) params.set('status', status)
      const data = await apiRequest<any>(`/api/admin/users?${params.toString()}`)
      setUsers(data.users)
      setTotal(data.total)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load(page)
  }, [page, country, status])

  const inspectUser = async (id: string) => {
    try {
      const d = await apiRequest<any>(`/api/admin/users/${id}`)
      setDetail(d)
    } catch (e: any) {
      setError(e.message)
    }
  }

  const executeStatusChange = async () => {
    if (!pendingAction) return
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/users/${pendingAction.userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: pendingAction.status, reason }),
      })
      setSuccess(`Updated ${pendingAction.email} to ${pendingAction.status}.`)
      setPendingAction(null)
      setReason('')
      await load(page)
    } catch (e: any) {
      setPendingAction(null)
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="admin" title="User Management">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">IDENTITY GOVERNANCE</div>
          <h1 className="brg-page-title">Platform Users</h1>
          <p className="brg-page-subtitle">Search accounts, filter by jurisdiction or status, inspect activity, and suspend/reactivate/block accounts.</p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-toolbar">
        <input className="brg-input" placeholder="Search email or name..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void load(1)} />
        <select className="brg-select" value={country} onChange={(e) => { setPage(1); setCountry(e.target.value) }}>
          <option value="">All Countries</option>
          {COUNTRIES.filter((c) => c.code !== 'GLOBAL').map((c) => (
            <option key={c.code} value={c.code}>{c.name}</option>
          ))}
        </select>
        <select className="brg-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value) }}>
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="blocked">Blocked</option>
        </select>
        <button type="button" className="brg-btn brg-btn-secondary" onClick={() => { setPage(1); void load(1) }}>Filter</button>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="brg-table-wrap">
            <table className="brg-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Country</th>
                  <th>Roles</th>
                  <th>Businesses</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{u.full_name}</div>
                      <div className="brg-mono" style={{ fontSize: 12, color: 'var(--p-muted)' }}>{u.email}</div>
                    </td>
                    <td className="brg-mono">{u.country_code}</td>
                    <td className="brg-mono" style={{ fontSize: 11 }}>{u.roles_csv || 'USER'}</td>
                    <td className="brg-mono">{u.business_count}</td>
                    <td><StatusBadge status={u.status} /></td>
                    <td className="brg-mono" style={{ fontSize: 11 }}>{formatDateTime(u.last_login_at)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void inspectUser(u.id)}>Inspect</button>
                        {u.status === 'active' ? (
                          <>
                            <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => setPendingAction({ userId: u.id, status: 'suspended', email: u.email })}>Suspend</button>
                            <button type="button" className="brg-btn brg-btn-accent brg-btn-sm" onClick={() => setPendingAction({ userId: u.id, status: 'blocked', email: u.email })}>Block</button>
                          </>
                        ) : (
                          <button type="button" className="brg-btn brg-btn-primary brg-btn-sm" onClick={() => setPendingAction({ userId: u.id, status: 'active', email: u.email })}>Reactivate</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} limit={20} total={total} onPageChange={setPage} />
        </>
      )}

      {detail && (
        <div className="brg-modal-backdrop" role="dialog" aria-modal="true">
          <div className="brg-modal" style={{ maxWidth: 640 }}>
            <div className="brg-card-header">
              <h3 className="brg-card-title">Account Details: {detail.user.full_name}</h3>
              <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => setDetail(null)}>Close</button>
            </div>
            <p className="brg-mono" style={{ fontSize: 12, marginBottom: '0.75rem' }}>
              {detail.user.email} • {detail.user.country_code} • Status: {detail.user.status}
            </p>
            <h4 className="brg-label" style={{ marginBottom: '0.4rem' }}>Owned Businesses</h4>
            {detail.businesses.length === 0 ? <p style={{ fontSize: 13, color: 'var(--p-muted)' }}>None</p> : (
              detail.businesses.map((b: any) => (
                <div key={b.id} style={{ padding: '0.4rem 0', borderBottom: '1px solid var(--p-border)', display: 'flex', justifyContent: 'space-between' }}>
                  <span>{b.name} ({b.country_code})</span>
                  <StatusBadge status={b.verification_status} />
                </div>
              ))
            )}
            <h4 className="brg-label" style={{ marginTop: '1rem', marginBottom: '0.4rem' }}>Recent Activity</h4>
            {detail.activity.slice(0, 8).map((a: any) => (
              <div key={a.id} style={{ fontSize: 12, padding: '0.3rem 0', borderBottom: '1px solid var(--p-border)' }}>
                <span className="brg-mono">{a.action}</span> — {formatDateTime(a.created_at)}
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={`Confirm Account ${pendingAction?.status.toUpperCase()}`}
        message={`Change account status for ${pendingAction?.email} to "${pendingAction?.status}"?`}
        confirmLabel="Apply Status Change"
        onConfirm={() => void executeStatusChange()}
        onCancel={() => setPendingAction(null)}
      >
        <div className="brg-field">
          <label className="brg-label">Audit Reason</label>
          <input className="brg-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Document moderation or security reason..." />
        </div>
      </ConfirmDialog>
    </PlatformShell>
  )
}

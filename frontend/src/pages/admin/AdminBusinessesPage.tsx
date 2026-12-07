import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, LoadingBlock, PaginationBar, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { COUNTRIES } from '../../lib/format'

export default function AdminBusinessesPage() {
  const [businesses, setBusinesses] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<any>(null)
  const [editReason, setEditReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = async (targetPage = page) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: String(targetPage), limit: '20' })
      if (q) params.set('q', q)
      if (status) params.set('status', status)
      const data = await apiRequest<any>(`/api/admin/businesses?${params.toString()}`)
      setBusinesses(data.businesses)
      setTotal(data.total)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load(page)
  }, [page, status])

  const quickUpdate = async (id: string, patch: Record<string, unknown>, msg: string) => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/businesses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      })
      setSuccess(msg)
      await load(page)
    } catch (e: any) {
      setError(e.message)
    }
  }

  const saveEdit = async () => {
    if (!editing) return
    await quickUpdate(
      editing.id,
      {
        name: editing.name,
        legalName: editing.legal_name,
        website: editing.website,
        countryCode: editing.country_code,
        verificationStatus: editing.verification_status,
        approvedProfile: Boolean(editing.approved_profile),
        reason: editReason || 'Admin correction',
      },
      `Updated ${editing.name} with audit log.`,
    )
    setEditing(null)
    setEditReason('')
  }

  return (
    <PlatformShell mode="admin" title="Business Management">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">ENTITY MODERATION</div>
          <h1 className="brg-page-title">All Registered Businesses</h1>
          <p className="brg-page-subtitle">Approve profiles, verify/suspend entities, and edit incorrect information with automatic audit logging.</p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-toolbar">
        <input className="brg-input" placeholder="Search business..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void load(1)} />
        <select className="brg-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value) }}>
          <option value="">All Statuses</option>
          <option value="not_submitted">Not Submitted</option>
          <option value="pending">Pending</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
          <option value="suspended">Suspended</option>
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
                  <th>Business</th>
                  <th>Owner</th>
                  <th>Industry</th>
                  <th>Country</th>
                  <th>Verification</th>
                  <th>Profile Approved</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {businesses.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{b.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{b.website || b.legal_name}</div>
                    </td>
                    <td>
                      <div>{b.owner_name}</div>
                      <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>{b.owner_email}</div>
                    </td>
                    <td>{b.industry_name}</td>
                    <td className="brg-mono">{b.country_code}</td>
                    <td><StatusBadge status={b.verification_status} /></td>
                    <td><StatusBadge status={b.approved_profile ? 'approved' : 'pending'} /></td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => setEditing({ ...b })}>Edit</button>
                        {b.verification_status !== 'verified' && (
                          <button type="button" className="brg-btn brg-btn-primary brg-btn-sm" onClick={() => void quickUpdate(b.id, { verificationStatus: 'verified', approvedProfile: true, reason: 'Admin quick verify' }, `Verified ${b.name}`)}>Verify</button>
                        )}
                        {b.verification_status !== 'suspended' && (
                          <button type="button" className="brg-btn brg-btn-accent brg-btn-sm" onClick={() => void quickUpdate(b.id, { verificationStatus: 'suspended', approvedProfile: false, reason: 'Admin suspension' }, `Suspended ${b.name}`)}>Suspend</button>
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

      {editing && (
        <div className="brg-modal-backdrop" role="dialog" aria-modal="true">
          <div className="brg-modal">
            <h3 className="brg-card-title" style={{ marginBottom: '0.85rem' }}>Edit Business (Audited)</h3>
            <div className="brg-field">
              <label className="brg-label">Business Name</label>
              <input className="brg-input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </div>
            <div className="brg-field">
              <label className="brg-label">Legal Name</label>
              <input className="brg-input" value={editing.legal_name} onChange={(e) => setEditing({ ...editing, legal_name: e.target.value })} />
            </div>
            <div className="brg-field">
              <label className="brg-label">Website</label>
              <input className="brg-input" value={editing.website} onChange={(e) => setEditing({ ...editing, website: e.target.value })} />
            </div>
            <div className="brg-form-grid">
              <div className="brg-field">
                <label className="brg-label">Country</label>
                <select className="brg-select" value={editing.country_code} onChange={(e) => setEditing({ ...editing, country_code: e.target.value })}>
                  {COUNTRIES.filter((c) => c.code !== 'GLOBAL').map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </div>
              <div className="brg-field">
                <label className="brg-label">Verification Status</label>
                <select className="brg-select" value={editing.verification_status} onChange={(e) => setEditing({ ...editing, verification_status: e.target.value })}>
                  <option value="not_submitted">Not Submitted</option>
                  <option value="pending">Pending</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
            </div>
            <div className="brg-field">
              <label className="brg-label">Audit Reason *</label>
              <input className="brg-input" value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="Explain edit for audit log..." />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button type="button" className="brg-btn brg-btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="brg-btn brg-btn-primary" onClick={() => void saveEdit()}>Save Audited Change</button>
            </div>
          </div>
        </div>
      )}
    </PlatformShell>
  )
}

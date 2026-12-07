import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest, resolveApiUrl } from '../../lib/api'
import { formatDateTime } from '../../lib/format'

export default function AdminVerificationsPage() {
  const [data, setData] = useState<any>(null)
  const [status, setStatus] = useState('pending')
  const [notesByBiz, setNotesByBiz] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const q = status ? `?status=${encodeURIComponent(status)}` : ''
      const res = await apiRequest<any>(`/api/admin/verifications${q}`)
      setData(res)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [status])

  const decide = async (businessId: string, decision: 'approve' | 'reject' | 'request_info') => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/verifications/${businessId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes: notesByBiz[businessId] || '' }),
      })
      setSuccess(`Verification decision "${decision}" recorded.`)
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="admin" title="Verification Queue">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">COMPLIANCE REVIEW</div>
          <h1 className="brg-page-title">Business Verification Queue</h1>
          <p className="brg-page-subtitle">Inspect submitted corporate records and approve, reject, or request additional information.</p>
        </div>
        <select className="brg-select" style={{ maxWidth: 220 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">Pending Queue</option>
          <option value="">All Statuses</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
          <option value="not_submitted">Info Requested / Draft</option>
        </select>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : data ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
            {data.queue.length === 0 ? (
              <div className="brg-card-paper">No verification records match this filter.</div>
            ) : (
              data.queue.map((item: any) => {
                const docs = (data.documents || []).filter((d: any) => d.business_id === item.business_id)
                return (
                  <div key={item.business_id} className="brg-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '0.85rem' }}>
                      <div>
                        <h3 style={{ fontFamily: 'var(--p-font-display)', fontSize: '1.15rem', textTransform: 'uppercase' }}>{item.business_name}</h3>
                        <div style={{ fontSize: 13, color: 'var(--p-muted)' }}>
                          {item.legal_name} • {item.country_code} • {item.industry_name} • Owner: {item.owner_name} ({item.owner_email})
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <StatusBadge status={item.verification_status} />
                        <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)', marginTop: 4 }}>
                          Updated {formatDateTime(item.submission_date)}
                        </div>
                      </div>
                    </div>

                    <div className="brg-card-paper" style={{ marginBottom: '0.9rem' }}>
                      <div className="brg-kpi-label">Submitted Documents ({docs.length})</div>
                      {docs.length === 0 ? (
                        <p style={{ fontSize: 12.5, color: 'var(--p-muted)' }}>No documents attached yet.</p>
                      ) : (
                        docs.map((doc: any) => (
                          <div key={doc.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.35rem 0', borderBottom: '1px solid var(--p-border)' }}>
                            <div>
                              <strong>{doc.document_type}</strong> — <span className="brg-mono" style={{ fontSize: 12 }}>{doc.file_name}</span>
                              {doc.reviewer_name && <span style={{ fontSize: 11, color: 'var(--p-muted)' }}> • Reviewer: {doc.reviewer_name}</span>}
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                              <StatusBadge status={doc.review_status} />
                              {doc.storage_path?.startsWith('/uploads/') && (
                                <a href={resolveApiUrl(doc.storage_path)} target="_blank" rel="noreferrer" className="brg-btn brg-btn-secondary brg-btn-sm">Open</a>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
                      <input
                        className="brg-input"
                        style={{ flex: 1, minWidth: 220 }}
                        placeholder="Reviewer notes (sent to business owner)..."
                        value={notesByBiz[item.business_id] || ''}
                        onChange={(e) => setNotesByBiz({ ...notesByBiz, [item.business_id]: e.target.value })}
                      />
                      <button type="button" className="brg-btn brg-btn-primary" onClick={() => void decide(item.business_id, 'approve')}>Approve</button>
                      <button type="button" className="brg-btn brg-btn-secondary" onClick={() => void decide(item.business_id, 'request_info')}>Request Info</button>
                      <button type="button" className="brg-btn brg-btn-accent" onClick={() => void decide(item.business_id, 'reject')}>Reject</button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="brg-card">
            <h3 className="brg-card-title" style={{ marginBottom: '0.85rem' }}>Verification Decision History</h3>
            {data.history.length === 0 ? (
              <p style={{ color: 'var(--p-muted)' }}>No verification decisions logged yet.</p>
            ) : (
              <div className="brg-table-wrap">
                <table className="brg-table">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Business ID</th>
                      <th>Reviewer</th>
                      <th>Notes</th>
                      <th>Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.map((h: any) => (
                      <tr key={h.id}>
                        <td className="brg-mono" style={{ fontWeight: 600 }}>{h.action}</td>
                        <td className="brg-mono" style={{ fontSize: 12 }}>{h.entity_id}</td>
                        <td>{h.actor_email || 'Admin'}</td>
                        <td>{h.reason || '—'}</td>
                        <td className="brg-mono" style={{ fontSize: 11 }}>{formatDateTime(h.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </PlatformShell>
  )
}

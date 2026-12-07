import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, PaginationBar } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime } from '../../lib/format'

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [action, setAction] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const limit = 25

  const load = async (targetPage = page) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: String(targetPage), limit: String(limit) })
      if (action) params.set('action', action)
      const data = await apiRequest<any>(`/api/admin/audit-logs?${params.toString()}`)
      setLogs(data.logs || [])
      setTotal(data.total || 0)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load(page)
  }, [page])

  return (
    <PlatformShell mode="admin" title="Audit Logs">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>IMMUTABLE SECURITY TRAIL</div>
          <h1 className="brg-page-title">Governance Audit Log</h1>
          <p className="brg-page-subtitle">
            Complete append-only audit trail of admin approvals, role assignments, auction settlements, taxonomy mutations, and treasury reversals.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="brg-toolbar">
        <input
          className="brg-input"
          placeholder="Filter by action code (e.g. AUCTION, VERIFICATION, ROLE)..."
          value={action}
          onChange={(e) => setAction(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (setPage(1), void load(1))}
        />
        <button type="button" className="brg-btn brg-btn-secondary" onClick={() => { setPage(1); void load(1) }}>
          Search Action
        </button>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : logs.length === 0 ? (
        <EmptyState title="No audit events match" description="Administrative actions and sensitive state transitions appear here automatically." />
      ) : (
        <>
          <div className="brg-table-wrap">
            <table className="brg-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Entity</th>
                  <th>Reason / Diff</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="brg-mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{formatDateTime(log.created_at)}</td>
                    <td className="brg-mono" style={{ fontWeight: 700, fontSize: 12 }}>{log.action}</td>
                    <td>
                      <div>{log.actor_name || log.actor_email || 'System'}</div>
                      <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>{log.actor_role}</div>
                    </td>
                    <td className="brg-mono" style={{ fontSize: 12 }}>
                      {log.entity_type} / {String(log.entity_id).slice(0, 12)}
                    </td>
                    <td style={{ maxWidth: 380, fontSize: 12 }}>
                      {log.reason && <div style={{ marginBottom: 4 }}>{log.reason}</div>}
                      {log.new_value_json && (
                        <code style={{ display: 'block', background: '#EFEEE9', padding: '0.25rem 0.4rem', fontSize: 11, overflowX: 'auto' }}>
                          {log.new_value_json}
                        </code>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} limit={limit} total={total} onPageChange={setPage} />
        </>
      )}
    </PlatformShell>
  )
}

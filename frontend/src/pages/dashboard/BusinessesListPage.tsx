import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, PaginationBar, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDate } from '../../lib/format'

export default function BusinessesListPage() {
  const [businesses, setBusinesses] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = async (targetPage = page) => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ page: String(targetPage), limit: '15' })
      if (q) params.set('q', q)
      if (status) params.set('status', status)
      const data = await apiRequest<any>(`/api/dashboard/businesses?${params.toString()}`)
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

  return (
    <PlatformShell mode="user" title="My Businesses">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">CORPORATE ENTITIES</div>
          <h1 className="brg-page-title">Managed Businesses</h1>
          <p className="brg-page-subtitle">Manage multiple corporate profiles, taxonomy classification, media, and verification status.</p>
        </div>
        <Link to="/dashboard/businesses/new" className="brg-btn brg-btn-primary">
          + Register New Business
        </Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="brg-toolbar">
        <input
          type="search"
          className="brg-input"
          placeholder="Search business name..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void load(1)}
        />
        <select className="brg-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value) }}>
          <option value="">All Verification Statuses</option>
          <option value="not_submitted">Not Submitted</option>
          <option value="pending">Pending</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
          <option value="suspended">Suspended</option>
        </select>
        <button type="button" className="brg-btn brg-btn-secondary" onClick={() => { setPage(1); void load(1) }}>
          Search
        </button>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : businesses.length === 0 ? (
        <EmptyState
          title="No businesses found"
          description="Register your first corporate profile to submit verification and participate in BOARDRANK GLOBAL auctions."
          action={<Link to="/dashboard/businesses/new" className="brg-btn brg-btn-primary">Register Business</Link>}
        />
      ) : (
        <>
          <div className="brg-table-wrap">
            <table className="brg-table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Country</th>
                  <th>Industry & Category</th>
                  <th>Role</th>
                  <th>Verification</th>
                  <th>Created</th>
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
                    <td className="brg-mono">{b.country_code}</td>
                    <td>
                      <div>{b.industry_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{b.category_name || '—'}</div>
                    </td>
                    <td><StatusBadge status={b.my_role || 'OWNER'} /></td>
                    <td><StatusBadge status={b.verification_status} /></td>
                    <td className="brg-mono" style={{ fontSize: 12 }}>{formatDate(b.created_at)}</td>
                    <td>
                      <Link to={`/dashboard/businesses/${b.id}`} className="brg-btn brg-btn-secondary brg-btn-sm">
                        Manage & Verify
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} limit={15} total={total} onPageChange={setPage} />
        </>
      )}
    </PlatformShell>
  )
}

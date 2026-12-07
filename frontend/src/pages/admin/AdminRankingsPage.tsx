import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime } from '../../lib/format'

export default function AdminRankingsPage() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const res = await apiRequest<any>('/api/admin/rankings')
      setData(res)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const updateSponsored = async (id: string, status: string) => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/rankings/sponsored/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setSuccess(`Sponsored placement updated to ${status}.`)
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const updateOrganic = async (id: string, eligibilityStatus: string) => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/rankings/organic/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ eligibilityStatus }),
      })
      setSuccess(`Organic ranking eligibility set to ${eligibilityStatus}.`)
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="admin" title="Rankings & Sponsored Placements">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">INDEX INTEGRITY</div>
          <h1 className="brg-page-title">Ranking Management</h1>
          <p className="brg-page-subtitle">Separate governance for Organic Merit Rankings and Paid Sponsored Placements.</p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <section className="brg-card">
            <div className="brg-card-header">
              <h2 className="brg-card-title">Sponsored Placements (Settled Auctions & Sponsorships)</h2>
              <span className="brg-badge is-sponsored">SPONSORED</span>
            </div>
            <div className="brg-table-wrap">
              <table className="brg-table">
                <thead>
                  <tr>
                    <th>Business</th>
                    <th>Scope</th>
                    <th>Window</th>
                    <th>Status</th>
                    <th>Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sponsoredPlacements.map((sp: any) => (
                    <tr key={sp.id}>
                      <td style={{ fontWeight: 700 }}>{sp.business_name}</td>
                      <td className="brg-mono">{sp.placement_scope} • {sp.country_code}</td>
                      <td className="brg-mono" style={{ fontSize: 11 }}>{formatDateTime(sp.start_at)} → {formatDateTime(sp.end_at)}</td>
                      <td><StatusBadge status={sp.status} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          {sp.status === 'active' && (
                            <button type="button" className="brg-btn brg-btn-accent brg-btn-sm" onClick={() => void updateSponsored(sp.id, 'removed')}>Remove</button>
                          )}
                          {sp.status !== 'expired' && (
                            <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void updateSponsored(sp.id, 'expired')}>Expire</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="brg-card">
            <div className="brg-card-header">
              <h2 className="brg-card-title">Organic Rankings Registry</h2>
              <span className="brg-badge">ORGANIC MERIT</span>
            </div>
            <div className="brg-table-wrap">
              <table className="brg-table">
                <thead>
                  <tr>
                    <th>Global Rank</th>
                    <th>Business</th>
                    <th>Industry / Country</th>
                    <th>Score</th>
                    <th>Eligibility</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.organicRankings.map((o: any) => (
                    <tr key={o.id}>
                      <td className="brg-mono" style={{ fontWeight: 700 }}>#{o.global_rank}</td>
                      <td style={{ fontWeight: 600 }}>{o.business_name}</td>
                      <td>{o.industry_name} ({o.country_code})</td>
                      <td className="brg-mono">{(o.score_bps / 100).toFixed(1)}</td>
                      <td><StatusBadge status={o.eligibility_status} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button type="button" className="brg-btn brg-btn-primary brg-btn-sm" onClick={() => void updateOrganic(o.id, 'eligible')}>Eligible</button>
                          <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void updateOrganic(o.id, 'disputed')}>Dispute</button>
                          <button type="button" className="brg-btn brg-btn-accent brg-btn-sm" onClick={() => void updateOrganic(o.id, 'excluded')}>Exclude</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </PlatformShell>
  )
}

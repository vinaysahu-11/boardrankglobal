import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime } from '../../lib/format'

export default function MyRankingsPage() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiRequest<any>('/api/dashboard/rankings')
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <PlatformShell mode="user" title="My Rankings">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">ORGANIC VS SPONSORED SEPARATION</div>
          <h1 className="brg-page-title">Ranking Telemetry</h1>
          <p className="brg-page-subtitle">
            Organic rankings are strictly calculated from merit telemetry and are never merged with paid Sponsored placements.
          </p>
        </div>
        <Link to="/dashboard/auctions" className="brg-btn brg-btn-accent">Bid for Sponsored Placement</Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock />
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <section className="brg-card">
            <div className="brg-card-header">
              <div>
                <h2 className="brg-card-title">Active & Historical Sponsored Placements</h2>
                <p style={{ fontSize: 12.5, color: 'var(--p-muted)' }}>Paid auction/sponsorship positions always display a clear Sponsored label.</p>
              </div>
              <span className="brg-badge is-sponsored">SPONSORED INVENTORY</span>
            </div>

            {data.sponsoredPlacements.length === 0 ? (
              <EmptyState
                title="No sponsored placements yet"
                description="Win an auction or activate an approved sponsorship campaign to unlock Sponsored visibility."
                action={<Link to="/dashboard/auctions" className="brg-btn brg-btn-primary brg-btn-sm">Browse Auctions</Link>}
              />
            ) : (
              <div className="brg-table-wrap">
                <table className="brg-table">
                  <thead>
                    <tr>
                      <th>Business</th>
                      <th>Label</th>
                      <th>Scope</th>
                      <th>Industry / Market</th>
                      <th>Active Window</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sponsoredPlacements.map((sp: any) => (
                      <tr key={sp.id}>
                        <td style={{ fontWeight: 700 }}>{sp.business_name}</td>
                        <td><span className="brg-badge is-sponsored">{sp.label || 'Sponsored'}</span></td>
                        <td className="brg-mono">{sp.placement_scope}</td>
                        <td>{sp.industry_name || 'Global'} • {sp.country_code}</td>
                        <td className="brg-mono" style={{ fontSize: 12 }}>
                          {formatDateTime(sp.start_at)} → {formatDateTime(sp.end_at)}
                        </td>
                        <td><StatusBadge status={sp.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="brg-card">
            <div className="brg-card-header">
              <div>
                <h2 className="brg-card-title">Organic Rankings & History</h2>
                <p style={{ fontSize: 12.5, color: 'var(--p-muted)' }}>Merit-based Global, Industry, Country, and Category standings.</p>
              </div>
              <span className="brg-badge">ORGANIC INDEX</span>
            </div>

            {data.organicRankings.length === 0 ? (
              <EmptyState
                title="No organic rankings recorded yet"
                description="Organic rankings appear here as verified businesses accumulate index snapshots."
              />
            ) : (
              <div className="brg-table-wrap">
                <table className="brg-table">
                  <thead>
                    <tr>
                      <th>Business</th>
                      <th>Global Rank</th>
                      <th>Industry Rank</th>
                      <th>Country Rank</th>
                      <th>Category Rank</th>
                      <th>Index Score</th>
                      <th>Recorded At</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.organicRankings.map((o: any) => (
                      <tr key={o.id}>
                        <td style={{ fontWeight: 700 }}>{o.business_name}</td>
                        <td className="brg-mono">#{o.global_rank}</td>
                        <td className="brg-mono">#{o.industry_rank} ({o.industry_name})</td>
                        <td className="brg-mono">#{o.country_rank} ({o.country_code})</td>
                        <td className="brg-mono">#{o.category_rank} ({o.category_name || 'All'})</td>
                        <td className="brg-mono">{(o.score_bps / 100).toFixed(1)}</td>
                        <td className="brg-mono" style={{ fontSize: 12 }}>{formatDateTime(o.recorded_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </PlatformShell>
  )
}

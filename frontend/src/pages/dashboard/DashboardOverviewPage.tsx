import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LineTrendChart, BarChart } from '../../components/platform/DataChart'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, KpiCard, LoadingBlock, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime, formatMoney } from '../../lib/format'

export default function DashboardOverviewPage() {
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest<any>('/api/dashboard/overview')
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <PlatformShell mode="user" title="Business Dashboard Overview">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">ENTERPRISE COMMAND</div>
          <h1 className="brg-page-title">Executive Overview</h1>
          <p className="brg-page-subtitle">
            Monitor corporate verification status, live Pay-to-Rank auction positions, sponsorship campaigns, and measured profile telemetry.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <Link to="/dashboard/businesses/new" className="brg-btn brg-btn-primary">
            + Register Business
          </Link>
          <Link to="/dashboard/auctions" className="brg-btn brg-btn-accent">
            Browse Live Auctions
          </Link>
          <Link to="/dashboard/sponsorships" className="brg-btn brg-btn-secondary">
            Explore Sponsorships
          </Link>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock label="Loading enterprise workspace overview..." />
      ) : data ? (
        <>
          <div className="brg-kpi-grid">
            <KpiCard label="Registered Businesses" value={data.kpis.totalBusinesses} note={`${data.kpis.verifiedBusinesses} verified`} accent="green" />
            <KpiCard label="Active Sponsored Rankings" value={data.kpis.activeSponsoredRankings} note="Clearly labelled Sponsored placements" />
            <KpiCard label="Active Bids" value={data.kpis.activeBids} note={`${data.kpis.auctionsWon} auctions won`} accent="terracotta" />
            <KpiCard label="Total Auction Spending" value={formatMoney(data.kpis.totalAuctionSpendingCents, data.currency)} note="Settled winning bids" />
            <KpiCard label="Campaign Opportunities" value={data.kpis.openCampaignOpportunities} note="Open sponsorship inventory" />
            <KpiCard label="Profile Impressions / Clicks" value={`${data.kpis.profileImpressions} / ${data.kpis.profileClicks}`} note="Measured directory telemetry" />
          </div>

          <div className="brg-grid-2">
            <BarChart
              title="Auction & Sponsorship Spending"
              subtitle="Recorded payment authorizations and settlements"
              data={(data.spendingSeries || []).map((s: any) => ({
                label: s.date,
                value: Number(s.amount_cents || 0) / 100,
                formatted: formatMoney(s.amount_cents, data.currency),
              }))}
              color="#123F33"
              emptyText="No payment transactions recorded yet."
            />
            <LineTrendChart
              title="Organic Ranking Score Trend"
              subtitle="Organic index performance (separate from paid placements)"
              data={(data.rankingSeries || []).map((r: any) => ({
                label: r.date,
                value: Number(r.avg_score || 0),
                formatted: `Score ${r.avg_score} (Rank #${r.best_global_rank})`,
              }))}
              stroke="#B74735"
              emptyText="Register and verify a business to track organic ranking snapshots."
            />
          </div>

          <div className="brg-grid-2">
            <div className="brg-card">
              <div className="brg-card-header">
                <h3 className="brg-card-title">Recent Auction Activity</h3>
                <Link to="/dashboard/bids" className="brg-btn brg-btn-secondary brg-btn-sm">
                  View All Bids
                </Link>
              </div>
              {data.recentAuctionActivity.length === 0 ? (
                <EmptyState
                  title="No auction activity yet"
                  description="Verify a business and add a payment method to participate in live Pay-to-Rank auctions."
                  action={<Link to="/dashboard/auctions" className="brg-btn brg-btn-primary brg-btn-sm">Open Marketplace</Link>}
                />
              ) : (
                <div className="brg-table-wrap">
                  <table className="brg-table">
                    <thead>
                      <tr>
                        <th>Auction</th>
                        <th>Amount</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentAuctionActivity.map((item: any) => (
                        <tr key={item.id}>
                          <td>
                            <Link to={`/dashboard/auctions/${item.auction_id || item.id}`} style={{ fontWeight: 600 }}>
                              {item.auction_title || item.title}
                            </Link>
                            <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{item.business_name || item.placement_label}</div>
                          </td>
                          <td className="brg-mono">{formatMoney(item.amount_cents ?? item.current_highest_bid_cents, item.currency)}</td>
                          <td><StatusBadge status={item.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="brg-card">
              <div className="brg-card-header">
                <h3 className="brg-card-title">Active Campaigns & Transactions</h3>
                <Link to="/dashboard/payments" className="brg-btn brg-btn-secondary brg-btn-sm">
                  Payments
                </Link>
              </div>
              {data.recentTransactions.length === 0 && data.activeCampaigns.length === 0 ? (
                <EmptyState
                  title="No active campaigns or transactions"
                  description="Approved sponsorship campaigns and auction settlements appear here automatically."
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {data.activeCampaigns.map((c: any) => (
                    <div key={c.id} className="brg-card-paper" style={{ padding: '0.8rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{c.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{c.business_name} • {c.location_scope}</div>
                      </div>
                      <StatusBadge status={c.status} />
                    </div>
                  ))}
                  {data.recentTransactions.map((p: any) => (
                    <div key={p.id} style={{ padding: '0.65rem 0', borderBottom: '1px solid var(--p-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{p.business_name} — {String(p.source_type).replace(/_/g, ' ')}</div>
                        <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>{formatDateTime(p.created_at)}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(p.amount_cents, p.currency)}</div>
                        <StatusBadge status={p.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="brg-card">
            <div className="brg-card-header">
              <h3 className="brg-card-title">Recent Notifications</h3>
              <Link to="/dashboard/notifications" className="brg-btn brg-btn-secondary brg-btn-sm">
                All Notifications
              </Link>
            </div>
            {data.recentNotifications.length === 0 ? (
              <p style={{ color: 'var(--p-muted)', fontSize: 13 }}>No recent alerts.</p>
            ) : (
              data.recentNotifications.map((n: any) => (
                <div key={n.id} style={{ padding: '0.7rem 0', borderBottom: '1px solid var(--p-border)', display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{n.title}</div>
                    <div style={{ fontSize: 13, color: 'var(--p-muted)' }}>{n.body}</div>
                  </div>
                  <span className="brg-mono" style={{ fontSize: 11, color: 'var(--p-subtle)', whiteSpace: 'nowrap' }}>
                    {formatDateTime(n.created_at)}
                  </span>
                </div>
              ))
            )}
          </div>
        </>
      ) : null}
    </PlatformShell>
  )
}

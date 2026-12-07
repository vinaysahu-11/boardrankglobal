import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart, LineTrendChart } from '../../components/platform/DataChart'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, KpiCard, LoadingBlock, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime, formatMoney } from '../../lib/format'

export default function AdminOverviewPage() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiRequest<any>('/api/admin/overview')
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <PlatformShell mode="admin" title="Super Admin Overview">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>PLATFORM GOVERNANCE</div>
          <h1 className="brg-page-title">Executive Command Center</h1>
          <p className="brg-page-subtitle">
            Strict financial separation between Auction GMV, BRG Platform Commissions, Sponsorship Revenue, and Refunds/Processing Fees.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <Link to="/admin/verifications" className="brg-btn brg-btn-primary">Verification Queue</Link>
          <Link to="/admin/auctions/create" className="brg-btn brg-btn-accent">+ Create Auction</Link>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock label="Loading platform telemetry..." />
      ) : data ? (
        <>
          <div className="brg-kpi-grid">
            <KpiCard label="Registered Users" value={data.kpis.totalUsers} note="Total platform accounts" />
            <KpiCard label="Businesses (Verified)" value={`${data.kpis.totalBusinesses} (${data.kpis.verifiedBusinesses})`} note={`${data.kpis.pendingVerifications} pending verification`} accent="green" />
            <KpiCard label="Auctions (Active / Done)" value={`${data.kpis.activeAuctions} / ${data.kpis.completedAuctions}`} note={`${data.kpis.activeBids} active bids`} />
            <KpiCard label="1. Auction GMV" value={formatMoney(data.kpis.auctionGmvCents)} note="Total settled winning bid volume (not BRG net revenue)" />
            <KpiCard label="2. BRG Commission Revenue" value={formatMoney(data.kpis.platformCommissionRevenueCents)} note="Earned platform fees from auctions" accent="green" />
            <KpiCard label="3. Sponsorship Revenue" value={formatMoney(data.kpis.sponsorshipRevenueCents)} note="Direct sponsorship campaigns" />
            <KpiCard label="4. Refunds & Fees" value={formatMoney(data.kpis.totalRefundsCents + data.kpis.processingFeesCents)} note={`${formatMoney(data.kpis.totalRefundsCents)} refunds • ${data.kpis.failedPaymentsCount} failed`} accent="terracotta" />
            <KpiCard label="Net Platform Revenue" value={formatMoney(data.kpis.netPlatformRevenueCents)} note="Commission + Sponsorship - Refunds - Processing" accent="green" />
          </div>

          <div className="brg-grid-2">
            <BarChart
              title="Revenue & GMV Breakdown"
              subtitle="Daily settled auction GMV vs platform commissions"
              data={(data.charts.revenueSeries || []).map((r: any) => ({
                label: r.date,
                value: Number(r.auction_gmv_cents || 0) / 100,
                formatted: `GMV ${formatMoney(r.auction_gmv_cents)} • Fee ${formatMoney(r.commission_cents)}`,
              }))}
              color="#123F33"
            />
            <LineTrendChart
              title="User Registration Trend"
              subtitle="Daily new account registrations"
              data={(data.charts.userTrend || []).map((u: any) => ({
                label: u.date,
                value: Number(u.count || 0),
              }))}
              stroke="#B74735"
            />
          </div>

          <div className="brg-grid-2">
            <BarChart
              title="Country-Wise Business Distribution"
              data={(data.charts.byCountry || []).map((c: any) => ({
                label: c.country_code,
                value: Number(c.count || 0),
              }))}
              color="#123F33"
            />
            <BarChart
              title="Industry-Wise Business Distribution"
              data={(data.charts.byIndustry || []).map((i: any) => ({
                label: i.industry_name,
                value: Number(i.count || 0),
              }))}
              color="#B74735"
            />
          </div>

          <div className="brg-grid-2">
            <div className="brg-card">
              <div className="brg-card-header">
                <h3 className="brg-card-title">Recent Audit Activity</h3>
                <Link to="/admin/audit-logs" className="brg-btn brg-btn-secondary brg-btn-sm">Full Audit Log</Link>
              </div>
              {data.recentActivity.length === 0 ? (
                <p style={{ color: 'var(--p-muted)' }}>No administrative actions recorded yet.</p>
              ) : (
                data.recentActivity.map((log: any) => (
                  <div key={log.id} style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--p-border)', display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
                    <div>
                      <div className="brg-mono" style={{ fontSize: 12, fontWeight: 700 }}>{log.action}</div>
                      <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{log.actor_email || 'System'} • {log.entity_type} ({log.entity_id.slice(0, 8)})</div>
                    </div>
                    <span className="brg-mono" style={{ fontSize: 11, color: 'var(--p-subtle)' }}>{formatDateTime(log.created_at)}</span>
                  </div>
                ))
              )}
            </div>

            <div className="brg-card">
              <h3 className="brg-card-title" style={{ marginBottom: '0.85rem' }}>Admin Alerts</h3>
              {data.adminNotifications.length === 0 ? (
                <p style={{ color: 'var(--p-muted)' }}>No pending admin notifications.</p>
              ) : (
                data.adminNotifications.map((n: any) => (
                  <div key={n.id} style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--p-border)', display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>{n.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{n.body}</div>
                    </div>
                    <StatusBadge status={n.event_type} />
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      ) : null}
    </PlatformShell>
  )
}

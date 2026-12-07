import { useEffect, useState } from 'react'
import { BarChart, LineTrendChart } from '../../components/platform/DataChart'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, KpiCard, LoadingBlock } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatMoney } from '../../lib/format'

export default function AdminAnalyticsPage() {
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
    <PlatformShell mode="admin" title="Platform Analytics">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>MACRO TELEMETRY</div>
          <h1 className="brg-page-title">Global Market & Auction Analytics</h1>
          <p className="brg-page-subtitle">
            Monitor entity onboarding velocity, country penetration, industry concentration, and daily monetization yield across BRG.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock label="Aggregating global telemetry..." />
      ) : data ? (
        <>
          <div className="brg-kpi-grid">
            <KpiCard label="Verified Conversion Rate" value={`${data.kpis.totalBusinesses > 0 ? Math.round((data.kpis.verifiedBusinesses / data.kpis.totalBusinesses) * 100) : 0}%`} note={`${data.kpis.verifiedBusinesses} of ${data.kpis.totalBusinesses} verified`} accent="green" />
            <KpiCard label="Active Auctions" value={data.kpis.activeAuctions} note={`${data.kpis.completedAuctions} completed cycles`} />
            <KpiCard label="Total Auction GMV" value={formatMoney(data.kpis.auctionGmvCents)} note="Settled auction bid volume" />
            <KpiCard label="Net BRG Platform Yield" value={formatMoney(data.kpis.netPlatformRevenueCents)} note="Commissions + sponsorships minus fees/refunds" accent="green" />
          </div>

          <div className="brg-grid-2">
            <LineTrendChart
              title="Business Onboarding Velocity"
              subtitle="Daily newly registered corporate profiles"
              data={(data.charts.businessTrend || []).map((b: any) => ({
                label: b.date,
                value: Number(b.count || 0),
              }))}
              stroke="#123F33"
            />
            <LineTrendChart
              title="User Growth Trend"
              subtitle="Daily newly registered accounts"
              data={(data.charts.userTrend || []).map((u: any) => ({
                label: u.date,
                value: Number(u.count || 0),
              }))}
              stroke="#B74735"
            />
          </div>

          <div className="brg-grid-2">
            <BarChart
              title="Top Countries by Registered Businesses"
              data={(data.charts.byCountry || []).map((c: any) => ({
                label: c.country_code,
                value: Number(c.count || 0),
              }))}
              color="#123F33"
            />
            <BarChart
              title="Top Industries by Registered Businesses"
              data={(data.charts.byIndustry || []).map((i: any) => ({
                label: i.industry_name,
                value: Number(i.count || 0),
              }))}
              color="#B74735"
            />
          </div>

          <BarChart
            title="Daily Revenue & Commission Yield"
            subtitle="Settled auction GMV compared to BRG commission share"
            data={(data.charts.revenueSeries || []).map((r: any) => ({
              label: r.date,
              value: Number(r.auction_gmv_cents || 0) / 100,
              formatted: `GMV ${formatMoney(r.auction_gmv_cents)} • BRG Fee ${formatMoney(r.commission_cents)}`,
            }))}
            color="#123F33"
          />
        </>
      ) : null}
    </PlatformShell>
  )
}

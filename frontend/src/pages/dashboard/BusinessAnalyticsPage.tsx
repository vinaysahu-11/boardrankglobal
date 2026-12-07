import { useEffect, useState } from 'react'
import { BarChart, LineTrendChart } from '../../components/platform/DataChart'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, KpiCard, LoadingBlock, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'

export default function BusinessAnalyticsPage() {
  const [data, setData] = useState<any>(null)
  const [businesses, setBusinesses] = useState<any[]>([])
  const [businessId, setBusinessId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiRequest<any>('/api/dashboard/businesses').then((b) => setBusinesses(b.businesses || [])).catch(() => undefined)
  }, [])

  useEffect(() => {
    setLoading(true)
    const q = businessId ? `?businessId=${encodeURIComponent(businessId)}` : ''
    apiRequest<any>(`/api/dashboard/analytics${q}`)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [businessId])

  return (
    <PlatformShell mode="user" title="Analytics & Reach Telemetry">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">TELEMETRY & AUDIENCE</div>
          <h1 className="brg-page-title">Performance Analytics</h1>
          <p className="brg-page-subtitle">Actual measured directory events vs clearly labelled reach estimates.</p>
        </div>
        {businesses.length > 0 && (
          <select className="brg-select" style={{ maxWidth: 260 }} value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
            <option value="">All My Businesses</option>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        )}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock />
      ) : data ? (
        <>
          <div className="brg-kpi-grid">
            <KpiCard label="Measured Profile Impressions" value={data.measuredTotals.profileImpressions} note="Measured event telemetry" accent="green" />
            <KpiCard label="Measured Profile Visits" value={data.measuredTotals.profileVisits} note="Measured event telemetry" />
            <KpiCard label="Measured Website Clicks" value={data.measuredTotals.websiteClicks} note="Outbound domain referrals" />
            <KpiCard label="Sponsored Impressions" value={data.measuredTotals.sponsoredImpressions} note="Sponsored placement views" accent="terracotta" />
            <KpiCard label="Sponsored Clicks" value={data.measuredTotals.sponsoredClicks} note="Sponsored engagement" />
          </div>

          <div className="brg-grid-2">
            <LineTrendChart
              title="Measured Impressions Over Time"
              subtitle="Recorded non-estimated telemetry events"
              data={(data.timeline || []).map((t: any) => ({
                label: t.date,
                value: Number(t.impressions || 0),
                formatted: `${t.impressions} impressions / ${t.engagements} clicks`,
              }))}
              stroke="#123F33"
            />
            <BarChart
              title="Audience by Country"
              subtitle="Measured geographic event distribution"
              data={(data.byCountry || []).map((c: any) => ({
                label: c.country_code,
                value: Number(c.events_count || 0),
              }))}
              color="#B74735"
            />
          </div>

          <div className="brg-grid-2">
            <BarChart
              title="Industry Breakdown"
              subtitle="Measured sector telemetry"
              data={(data.byIndustry || []).map((i: any) => ({
                label: i.industry_name,
                value: Number(i.events_count || 0),
              }))}
              color="#123F33"
            />
            <div className="brg-card-paper">
              <div className="brg-card-header">
                <h3 className="brg-card-title">Estimated Reach Benchmark</h3>
                <span className="brg-badge is-warn">ESTIMATED</span>
              </div>
              <div className="brg-kpi-value" style={{ marginBottom: '0.5rem' }}>
                {data.estimatedBenchmarks?.projectedMonthlyImpressions?.toLocaleString() || '0'} / mo
              </div>
              <p style={{ fontSize: 13, color: 'var(--p-muted)', marginBottom: '1rem' }}>
                {data.estimatedBenchmarks?.note}
              </p>
              <h4 className="brg-label" style={{ marginBottom: '0.5rem' }}>Campaign Measured Performance</h4>
              {(data.campaignMetrics || []).length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--p-muted)' }}>No campaigns recorded.</p>
              ) : (
                data.campaignMetrics.map((c: any) => (
                  <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.45rem 0', borderBottom: '1px solid var(--p-border)' }}>
                    <span>{c.title}</span>
                    <span className="brg-mono">{c.impressions_actual} imp / {c.clicks_actual} clk <StatusBadge status={c.status} /></span>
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

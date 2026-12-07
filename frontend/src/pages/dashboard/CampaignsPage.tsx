import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDate, formatMoney } from '../../lib/format'

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiRequest<any>('/api/dashboard/campaigns')
      .then((d) => setCampaigns(d.campaigns))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <PlatformShell mode="user" title="My Campaigns">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">SPONSORSHIP CAMPAIGNS</div>
          <h1 className="brg-page-title">Campaigns & Approvals</h1>
          <p className="brg-page-subtitle">Track sponsorship approval status, active dates, and measured campaign performance.</p>
        </div>
        <Link to="/dashboard/sponsorships" className="brg-btn brg-btn-primary">Browse Inventory</Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock />
      ) : campaigns.length === 0 ? (
        <EmptyState
          title="No campaigns requested"
          description="Request a homepage, industry, country, or category sponsorship package to launch a campaign."
          action={<Link to="/dashboard/sponsorships" className="brg-btn brg-btn-primary">Explore Sponsorships</Link>}
        />
      ) : (
        <div className="brg-table-wrap">
          <table className="brg-table">
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Business</th>
                <th>Scope</th>
                <th>Budget</th>
                <th>Window</th>
                <th>Impressions / Clicks</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{c.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{c.sponsorship_title}</div>
                  </td>
                  <td>{c.business_name}</td>
                  <td className="brg-mono">{c.location_scope}</td>
                  <td className="brg-mono">{formatMoney(c.budget_cents, c.currency)}</td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>
                    {c.start_at ? `${formatDate(c.start_at)} → ${formatDate(c.end_at)}` : `${c.duration_days}d pending`}
                  </td>
                  <td className="brg-mono">{c.impressions_actual} / {c.clicks_actual}</td>
                  <td><StatusBadge status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PlatformShell>
  )
}

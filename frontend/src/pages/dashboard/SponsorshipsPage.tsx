import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatMoney } from '../../lib/format'

export default function SponsorshipsPage() {
  const [sponsorships, setSponsorships] = useState<any[]>([])
  const [businesses, setBusinesses] = useState<any[]>([])
  const [selectedBizId, setSelectedBizId] = useState('')
  const [scope, setScope] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const params = scope ? `?scope=${encodeURIComponent(scope)}` : ''
      const [spData, bizData] = await Promise.all([
        apiRequest<any>(`/api/dashboard/sponsorships${params}`),
        apiRequest<any>('/api/dashboard/businesses'),
      ])
      setSponsorships(spData.sponsorships)
      setBusinesses(bizData.businesses || [])
      if ((bizData.businesses || []).length > 0 && !selectedBizId) {
        setSelectedBizId(bizData.businesses[0].id)
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [scope])

  const requestSponsorship = async (sponsorshipId: string) => {
    if (!selectedBizId) {
      setError('Register a business before requesting a sponsorship.')
      return
    }
    setError(null)
    setSuccess(null)
    try {
      await apiRequest('/api/dashboard/campaigns', {
        method: 'POST',
        body: JSON.stringify({ sponsorshipId, businessId: selectedBizId }),
      })
      setSuccess('Sponsorship campaign request submitted for administrator review.')
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="user" title="Sponsorship Inventory">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">SPONSORED VISIBILITY INVENTORY</div>
          <h1 className="brg-page-title">Sponsorship Packages</h1>
          <p className="brg-page-subtitle">Browse fixed-duration homepage, industry, country, and category sponsorship opportunities.</p>
        </div>
        <Link to="/dashboard/campaigns" className="brg-btn brg-btn-secondary">View My Campaigns</Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-toolbar">
        <select className="brg-select" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">All Inventory Scopes</option>
          <option value="homepage">Homepage Inventory</option>
          <option value="industry">Industry Inventory</option>
          <option value="country">Country Inventory</option>
          <option value="category">Category Inventory</option>
        </select>
        {businesses.length > 0 && (
          <select className="brg-select" value={selectedBizId} onChange={(e) => setSelectedBizId(e.target.value)}>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>Apply as: {b.name}</option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <LoadingBlock />
      ) : sponsorships.length === 0 ? (
        <EmptyState title="No sponsorship packages open" description="No sponsorship packages match this filter right now." />
      ) : (
        <div className="brg-grid-2">
          {sponsorships.map((sp) => (
            <div key={sp.id} className="brg-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <span className="brg-badge is-sponsored">{sp.location_scope}</span>
                  <StatusBadge status={sp.status} />
                </div>
                <h2 style={{ fontFamily: 'var(--p-font-display)', fontSize: '1.15rem', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                  {sp.title}
                </h2>
                <p style={{ fontSize: 13, color: 'var(--p-muted)', marginBottom: '0.9rem' }}>{sp.description}</p>
                <div className="brg-card-paper" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
                  <div>
                    <div className="brg-kpi-label">Price</div>
                    <div className="brg-mono" style={{ fontWeight: 700 }}>{formatMoney(sp.price_cents, sp.currency)}</div>
                  </div>
                  <div>
                    <div className="brg-kpi-label">Duration</div>
                    <div className="brg-mono">{sp.duration_days} days</div>
                  </div>
                  <div>
                    <div className="brg-kpi-label">Slots Used</div>
                    <div className="brg-mono">{sp.occupied_slots} / {sp.total_slots}</div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="brg-btn brg-btn-primary"
                disabled={sp.status !== 'open' || businesses.length === 0}
                onClick={() => void requestSponsorship(sp.id)}
              >
                {businesses.length === 0 ? 'Register Business to Request' : 'Request Sponsorship'}
              </button>
            </div>
          ))}
        </div>
      )}
    </PlatformShell>
  )
}

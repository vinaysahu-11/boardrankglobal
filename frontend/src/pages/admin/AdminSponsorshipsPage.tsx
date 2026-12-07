import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { COUNTRIES, formatDateTime, formatMoney } from '../../lib/format'

export default function AdminSponsorshipsPage() {
  const [sponsorships, setSponsorships] = useState<any[]>([])
  const [campaigns, setCampaigns] = useState<any[]>([])
  const [taxonomy, setTaxonomy] = useState<{ industries: any[]; categories: any[] }>({ industries: [], categories: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [form, setForm] = useState({
    title: '',
    locationScope: 'homepage',
    industryId: '',
    categoryId: '',
    countryCode: 'GLOBAL',
    durationDays: '30',
    priceDollars: '2500.00',
    currency: 'USD',
    totalSlots: '2',
    description: '',
  })

  const load = async () => {
    setLoading(true)
    try {
      const [sData, tax] = await Promise.all([
        apiRequest<any>('/api/admin/sponsorships'),
        apiRequest<any>('/api/public/taxonomy'),
      ])
      setSponsorships(sData.sponsorships || [])
      setCampaigns(sData.campaigns || [])
      setTaxonomy({ industries: tax.industries || [], categories: tax.categories || [] })
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const filteredCategories = form.industryId
    ? taxonomy.categories.filter((c) => c.industry_id === form.industryId)
    : taxonomy.categories

  const createPackage = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    const priceCents = Math.round(Number(form.priceDollars) * 100)
    if (!Number.isInteger(priceCents) || priceCents <= 0) {
      setError('Enter a valid positive price.')
      return
    }
    setBusy(true)
    try {
      await apiRequest('/api/admin/sponsorships', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          locationScope: form.locationScope,
          industryId: form.industryId || null,
          categoryId: form.categoryId || null,
          countryCode: form.countryCode,
          durationDays: Number(form.durationDays),
          priceCents,
          currency: form.currency,
          totalSlots: Number(form.totalSlots),
          description: form.description,
        }),
      })
      setSuccess(`Published sponsorship package "${form.title}".`)
      setForm({ ...form, title: '', description: '' })
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handleCampaignDecision = async (campaignId: string, decision: 'approve' | 'reject') => {
    const notes = window.prompt(
      decision === 'approve' ? 'Optional approval notes (payment will be charged immediately):' : 'Reason for rejection:',
      '',
    )
    if (notes === null) return
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      await apiRequest(`/api/admin/campaigns/${campaignId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes }),
      })
      setSuccess(
        decision === 'approve'
          ? 'Campaign approved, sponsorship payment captured, and placement activated.'
          : 'Campaign request rejected.',
      )
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PlatformShell mode="admin" title="Sponsorship Management">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>COMMERCIAL INVENTORY</div>
          <h1 className="brg-page-title">Sponsorship Packages & Campaigns</h1>
          <p className="brg-page-subtitle">
            Publish fixed-price sponsorship slots and review business campaign requests. Placements activate only after confirmed payment capture.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-card" style={{ marginBottom: '1.5rem' }}>
        <div className="brg-card-header">
          <h2 className="brg-card-title">Create Sponsorship Package</h2>
        </div>
        <form onSubmit={createPackage} className="brg-form-grid">
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-title">Package Title</label>
            <input id="sp-title" className="brg-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Global Homepage Institutional Spotlight" />
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-scope">Placement Scope</label>
            <select id="sp-scope" className="brg-select" value={form.locationScope} onChange={(e) => setForm({ ...form, locationScope: e.target.value })}>
              <option value="homepage">Homepage Spotlight</option>
              <option value="industry">Industry Directory</option>
              <option value="country">Country Leaderboard</option>
              <option value="category">Category Header</option>
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-country">Market / Country</label>
            <select id="sp-country" className="brg-select" value={form.countryCode} onChange={(e) => setForm({ ...form, countryCode: e.target.value })}>
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-industry">Industry (Optional)</label>
            <select id="sp-industry" className="brg-select" value={form.industryId} onChange={(e) => setForm({ ...form, industryId: e.target.value, categoryId: '' })}>
              <option value="">All Industries</option>
              {taxonomy.industries.map((ind) => <option key={ind.id} value={ind.id}>{ind.name}</option>)}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-cat">Category (Optional)</label>
            <select id="sp-cat" className="brg-select" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">All Categories</option>
              {filteredCategories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-price">Fixed Price ({form.currency})</label>
            <input id="sp-price" type="number" step="0.01" min="1" className="brg-input" required value={form.priceDollars} onChange={(e) => setForm({ ...form, priceDollars: e.target.value })} />
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-currency">Currency</label>
            <select id="sp-currency" className="brg-select" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-days">Duration (Days)</label>
            <input id="sp-days" type="number" min="1" className="brg-input" required value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} />
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="sp-slots">Available Slots</label>
            <input id="sp-slots" type="number" min="1" className="brg-input" required value={form.totalSlots} onChange={(e) => setForm({ ...form, totalSlots: e.target.value })} />
          </div>
          <div className="brg-field brg-form-full">
            <label className="brg-label" htmlFor="sp-desc">Package Description</label>
            <input id="sp-desc" className="brg-input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Deliverables, placement labeling, and eligibility terms" />
          </div>
          <div className="brg-form-full">
            <button type="submit" className="brg-btn brg-btn-primary" disabled={busy}>
              {busy ? 'Saving...' : 'Publish Sponsorship Package'}
            </button>
          </div>
        </form>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="brg-card" style={{ marginBottom: '1.5rem' }}>
            <div className="brg-card-header">
              <h2 className="brg-card-title">Campaign Approval Queue ({campaigns.length})</h2>
            </div>
            {campaigns.length === 0 ? (
              <EmptyState title="No campaign requests" description="Business sponsorship campaign submissions appear here for commercial approval and billing capture." />
            ) : (
              <div className="brg-table-wrap">
                <table className="brg-table">
                  <thead>
                    <tr>
                      <th>Campaign</th>
                      <th>Package / Scope</th>
                      <th>Business & Requester</th>
                      <th>Budget</th>
                      <th>Delivery</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((cm) => (
                      <tr key={cm.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{cm.title}</div>
                          <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>
                            Submitted {formatDateTime(cm.created_at)}
                          </div>
                        </td>
                        <td>
                          <div>{cm.sponsorship_title}</div>
                          <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>
                            {cm.location_scope} • {cm.duration_days}d
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{cm.business_name}</div>
                          <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{cm.requester_email}</div>
                        </td>
                        <td className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(cm.budget_cents, cm.currency)}</td>
                        <td className="brg-mono" style={{ fontSize: 12 }}>
                          {cm.impressions_actual} imp / {cm.clicks_actual} clicks
                        </td>
                        <td><StatusBadge status={cm.status} /></td>
                        <td>
                          {cm.status === 'requested' ? (
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                              <button
                                type="button"
                                className="brg-btn brg-btn-primary brg-btn-sm"
                                disabled={busy}
                                onClick={() => void handleCampaignDecision(cm.id, 'approve')}
                              >
                                Approve & Charge
                              </button>
                              <button
                                type="button"
                                className="brg-btn brg-btn-danger brg-btn-sm"
                                disabled={busy}
                                onClick={() => void handleCampaignDecision(cm.id, 'reject')}
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--p-muted)' }}>{cm.admin_notes || 'Reviewed'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="brg-card">
            <div className="brg-card-header">
              <h2 className="brg-card-title">Published Sponsorship Inventory ({sponsorships.length})</h2>
            </div>
            {sponsorships.length === 0 ? (
              <EmptyState title="No sponsorship packages" description="Create a package above to make sponsorship placements available to verified businesses." />
            ) : (
              <div className="brg-table-wrap">
                <table className="brg-table">
                  <thead>
                    <tr>
                      <th>Package Title</th>
                      <th>Scope</th>
                      <th>Taxonomy / Market</th>
                      <th>Duration</th>
                      <th>Price</th>
                      <th>Slots</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sponsorships.map((sp) => (
                      <tr key={sp.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{sp.title}</div>
                          {sp.description && <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{sp.description}</div>}
                        </td>
                        <td className="brg-mono">{sp.location_scope}</td>
                        <td style={{ fontSize: 12 }}>
                          {sp.industry_name || 'All Industries'}
                          {sp.category_name ? ` / ${sp.category_name}` : ''} • {sp.country_code}
                        </td>
                        <td className="brg-mono">{sp.duration_days} days</td>
                        <td className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(sp.price_cents, sp.currency)}</td>
                        <td className="brg-mono">{sp.total_slots}</td>
                        <td><StatusBadge status={sp.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </PlatformShell>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { COUNTRIES } from '../../lib/format'

export default function AdminCreateAuctionPage() {
  const navigate = useNavigate()
  const [tax, setTax] = useState<any>({ industries: [], categories: [] })
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [industryId, setIndustryId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [countryCode, setCountryCode] = useState('GLOBAL')
  const [placementType, setPlacementType] = useState('industry')
  const [placementLabel, setPlacementLabel] = useState('')
  const [placementDurationDays, setPlacementDurationDays] = useState('30')
  const [startAt, setStartAt] = useState(new Date().toISOString().slice(0, 16))
  const [endAt, setEndAt] = useState(new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 16))
  const [startingBidDollars, setStartingBidDollars] = useState('2500')
  const [minIncrementDollars, setMinIncrementDollars] = useState('100')
  const [currency, setCurrency] = useState('USD')
  const [requireVerified, setRequireVerified] = useState(true)
  const [eligibilityRules, setEligibilityRules] = useState('Verified BRG business profile in good standing.')
  const [auctionRules, setAuctionRules] = useState('Highest valid bid at server close wins. No maximum bid ceiling.')
  const [paymentPolicy, setPaymentPolicy] = useState('Payment guarantee hold required per bid. Winner settled on close.')
  const [visibility, setVisibility] = useState('public')
  const [status, setStatus] = useState('live')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    apiRequest<any>('/api/public/taxonomy')
      .then((t) => {
        setTax(t)
        if (t.industries.length > 0) setIndustryId(t.industries[0].id)
      })
      .catch(() => undefined)
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await apiRequest('/api/admin/auctions', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          industryId: industryId || null,
          categoryId: categoryId || null,
          countryCode,
          placementType,
          placementLabel: placementLabel || title,
          placementDurationDays: Number(placementDurationDays),
          startAt: new Date(startAt).toISOString(),
          endAt: new Date(endAt).toISOString(),
          startingBidCents: Math.round(Number(startingBidDollars) * 100),
          minIncrementCents: Math.round(Number(minIncrementDollars) * 100),
          currency,
          requireVerified,
          eligibilityRules,
          auctionRules,
          paymentPolicy,
          visibility,
          status,
        }),
      })
      navigate('/admin/auctions')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PlatformShell mode="admin" title="Create Auction">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">NEW AUCTION LOT</div>
          <h1 className="brg-page-title">Create Sponsored Auction</h1>
        </div>
        <Link to="/admin/auctions" className="brg-btn brg-btn-secondary">Back to Auctions</Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <form onSubmit={submit} className="brg-card">
        <div className="brg-form-grid">
          <div className="brg-field">
            <label className="brg-label">Auction Title *</label>
            <input className="brg-input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Q2 Global Software Leader — #1 Sponsored Slot" />
          </div>
          <div className="brg-field">
            <label className="brg-label">Sponsored Placement Label *</label>
            <input className="brg-input" required value={placementLabel} onChange={(e) => setPlacementLabel(e.target.value)} placeholder="Sponsored #1 — Software Leaderboard" />
          </div>
          <div className="brg-field">
            <label className="brg-label">Placement Scope</label>
            <select className="brg-select" value={placementType} onChange={(e) => setPlacementType(e.target.value)}>
              <option value="global">Global</option>
              <option value="industry">Industry</option>
              <option value="country">Country</option>
              <option value="category">Category</option>
              <option value="homepage">Homepage</option>
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Target Country</label>
            <select className="brg-select" value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Industry</label>
            <select className="brg-select" value={industryId} onChange={(e) => { setIndustryId(e.target.value); setCategoryId('') }}>
              <option value="">All Industries</option>
              {tax.industries.map((i: any) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Category</label>
            <select className="brg-select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All Categories</option>
              {tax.categories.filter((c: any) => c.industry_id === industryId).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Start Date/Time</label>
            <input type="datetime-local" className="brg-input" required value={startAt} onChange={(e) => setStartAt(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">End Date/Time</label>
            <input type="datetime-local" className="brg-input" required value={endAt} onChange={(e) => setEndAt(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Starting Bid ({currency})</label>
            <input type="number" min="1" step="0.01" className="brg-input brg-mono" required value={startingBidDollars} onChange={(e) => setStartingBidDollars(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Min Bid Increment ({currency})</label>
            <input type="number" min="1" step="0.01" className="brg-input brg-mono" required value={minIncrementDollars} onChange={(e) => setMinIncrementDollars(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Currency</label>
            <select className="brg-select" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Placement Duration (Days)</label>
            <input type="number" min="1" className="brg-input" required value={placementDurationDays} onChange={(e) => setPlacementDurationDays(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Visibility</label>
            <select className="brg-select" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="public">Public Marketplace</option>
              <option value="invite_only">Invite Only</option>
              <option value="hidden">Hidden</option>
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Initial State</label>
            <select className="brg-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="live">Publish Live Immediately</option>
              <option value="scheduled">Scheduled</option>
              <option value="draft">Draft</option>
            </select>
          </div>
          <div className="brg-field brg-field-full">
            <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" checked={requireVerified} onChange={(e) => setRequireVerified(e.target.checked)} />
              <span>Require Verified BRG Business Status for participation</span>
            </label>
          </div>
          <div className="brg-field brg-field-full">
            <label className="brg-label">Description</label>
            <textarea className="brg-textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Eligibility Rules</label>
            <input className="brg-input" value={eligibilityRules} onChange={(e) => setEligibilityRules(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Auction Rules</label>
            <input className="brg-input" value={auctionRules} onChange={(e) => setAuctionRules(e.target.value)} />
          </div>
          <div className="brg-field brg-field-full">
            <label className="brg-label">Payment Policy</label>
            <input className="brg-input" value={paymentPolicy} onChange={(e) => setPaymentPolicy(e.target.value)} />
          </div>
        </div>
        <button type="submit" className="brg-btn brg-btn-primary" disabled={busy}>
          {busy ? 'Creating...' : 'Create Auction'}
        </button>
      </form>
    </PlatformShell>
  )
}

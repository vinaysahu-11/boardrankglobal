import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, PaginationBar, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { COUNTRIES, formatCountdown, formatDateTime, formatMoney } from '../../lib/format'

export default function AuctionMarketplacePage() {
  const [auctions, setAuctions] = useState<any[]>([])
  const [industries, setIndustries] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [industryId, setIndustryId] = useState('')
  const [country, setCountry] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    apiRequest<any>('/api/public/taxonomy').then((t) => setIndustries(t.industries)).catch(() => undefined)
  }, [])

  const load = async (targetPage = page) => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ page: String(targetPage), limit: '12' })
      if (q) params.set('q', q)
      if (status) params.set('status', status)
      if (industryId) params.set('industryId', industryId)
      if (country) params.set('country', country)
      const data = await apiRequest<any>(`/api/dashboard/auctions?${params.toString()}`)
      setAuctions(data.auctions)
      setTotal(data.total)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load(page)
  }, [page, status, industryId, country])

  return (
    <PlatformShell mode="user" title="Pay-to-Rank Auction Marketplace">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">SPONSORED PLACEMENT EXCHANGE</div>
          <h1 className="brg-page-title">Auction Marketplace</h1>
          <p className="brg-page-subtitle">
            Discover and bid for verified Sponsored ranking placements. Server-authoritative closing, atomic bidding, no artificial maximum bid ceiling.
          </p>
        </div>
        <Link to="/dashboard/bids" className="brg-btn brg-btn-secondary">My Bids</Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="brg-toolbar">
        <input
          type="search"
          className="brg-input"
          placeholder="Search auction or placement..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void load(1)}
        />
        <select className="brg-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value) }}>
          <option value="">All Statuses</option>
          <option value="live">Live</option>
          <option value="scheduled">Scheduled</option>
          <option value="settled">Settled</option>
          <option value="ended">Ended</option>
        </select>
        <select className="brg-select" value={industryId} onChange={(e) => { setPage(1); setIndustryId(e.target.value) }}>
          <option value="">All Industries</option>
          {industries.map((ind) => (
            <option key={ind.id} value={ind.id}>{ind.name}</option>
          ))}
        </select>
        <select className="brg-select" value={country} onChange={(e) => { setPage(1); setCountry(e.target.value) }}>
          <option value="">All Countries</option>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>{c.name}</option>
          ))}
        </select>
        <button type="button" className="brg-btn brg-btn-secondary" onClick={() => { setPage(1); void load(1) }}>
          Filter
        </button>
      </div>

      {loading ? (
        <LoadingBlock label="Loading live auctions..." />
      ) : auctions.length === 0 ? (
        <EmptyState title="No auctions match filters" description="Try clearing search filters or check back for newly scheduled auctions." />
      ) : (
        <>
          <div className="brg-grid-3">
            {auctions.map((a) => (
              <div key={a.id} className="brg-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                    <StatusBadge status={a.status} />
                    <span className="brg-mono" style={{ fontSize: 11, color: 'var(--p-terracotta)' }}>
                      {a.status === 'live' ? `Closes in ${formatCountdown(a.end_at, nowMs)}` : formatDateTime(a.end_at)}
                    </span>
                  </div>
                  <h2 style={{ fontFamily: 'var(--p-font-display)', fontSize: '1.1rem', textTransform: 'uppercase', lineHeight: 1.2, marginBottom: '0.4rem' }}>
                    {a.title}
                  </h2>
                  <div style={{ fontSize: 12.5, color: 'var(--p-muted)', marginBottom: '0.85rem' }}>
                    {a.industry_name || 'Cross-Industry'} • {a.category_name || 'All Categories'} • {a.country_code}
                  </div>
                  <div className="brg-card-paper" style={{ padding: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="brg-kpi-label" style={{ marginBottom: 2 }}>Sponsored Placement</div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{a.placement_label} ({a.placement_duration_days} days)</div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginBottom: '0.85rem' }}>
                    <div>
                      <div className="brg-kpi-label" style={{ marginBottom: 2 }}>Highest Bid</div>
                      <div className="brg-mono" style={{ fontWeight: 600 }}>
                        {a.current_highest_bid_cents > 0 ? formatMoney(a.current_highest_bid_cents, a.currency) : 'No bids yet'}
                      </div>
                    </div>
                    <div>
                      <div className="brg-kpi-label" style={{ marginBottom: 2 }}>Min Next Bid</div>
                      <div className="brg-mono" style={{ fontWeight: 600, color: 'var(--p-forest)' }}>
                        {formatMoney(a.min_next_bid_cents, a.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="brg-kpi-label" style={{ marginBottom: 2 }}>Participants</div>
                      <div className="brg-mono">{a.participants_count} businesses</div>
                    </div>
                    <div>
                      <div className="brg-kpi-label" style={{ marginBottom: 2 }}>Window</div>
                      <div className="brg-mono" style={{ fontSize: 11 }}>{formatDateTime(a.start_at)}</div>
                    </div>
                  </div>
                </div>

                <Link to={`/dashboard/auctions/${a.id}`} className="brg-btn brg-btn-primary" style={{ width: '100%' }}>
                  View Auction
                </Link>
              </div>
            ))}
          </div>
          <PaginationBar page={page} limit={12} total={total} onPageChange={setPage} />
        </>
      )}
    </PlatformShell>
  )
}

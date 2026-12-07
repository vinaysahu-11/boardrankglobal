import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ConfirmDialog, ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatCountdown, formatDateTime, formatMoney } from '../../lib/format'

export default function AuctionDetailPage() {
  const { id } = useParams()
  const [data, setData] = useState<any>(null)
  const [paymentMethods, setPaymentMethods] = useState<any[]>([])
  const [selectedBusinessId, setSelectedBusinessId] = useState('')
  const [selectedMethodId, setSelectedMethodId] = useState('')
  const [bidDollars, setBidDollars] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [acceptedRules, setAcceptedRules] = useState(false)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      const [detail, pay] = await Promise.all([
        apiRequest<any>(`/api/dashboard/auctions/${id}`),
        apiRequest<any>('/api/dashboard/payments'),
      ])
      setData(detail)
      setPaymentMethods(pay.paymentMethods || [])
      if (detail.eligibleBusinesses.length > 0 && !selectedBusinessId) {
        const firstVerified = detail.eligibleBusinesses.find((b: any) => b.verification_status === 'verified')
        setSelectedBusinessId((firstVerified || detail.eligibleBusinesses[0]).id)
      }
      if ((pay.paymentMethods || []).length > 0 && !selectedMethodId) {
        setSelectedMethodId(pay.paymentMethods[0].id)
      }
      setBidDollars((Number(detail.auction.min_next_bid_cents) / 100).toFixed(2))
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [id])

  const openConfirm = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!acceptedRules) {
      setError('You must review and accept the auction rules and payment authorization policy.')
      return
    }
    if (!selectedBusinessId) {
      setError('Register a business before bidding.')
      return
    }
    if (!selectedMethodId) {
      setError('Add a payment authorization method in Payments before placing a bid.')
      return
    }
    setConfirmOpen(true)
  }

  const submitBid = async () => {
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      const amountCents = Math.round(Number(bidDollars) * 100)
      await apiRequest(`/api/dashboard/auctions/${id}/bids`, {
        method: 'POST',
        body: JSON.stringify({
          businessId: selectedBusinessId,
          amountCents,
          paymentMethodId: selectedMethodId,
          idempotencyKey: crypto.randomUUID(),
        }),
      })
      setConfirmOpen(false)
      setSuccess(`Bid of ${formatMoney(amountCents, data.auction.currency)} submitted and payment authorized.`)
      await load()
    } catch (e: any) {
      setConfirmOpen(false)
      setError(e.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <PlatformShell mode="user" title="Auction Details & Bidding">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">SERVER-AUTHORITATIVE AUCTION</div>
          <h1 className="brg-page-title">{data?.auction?.title || 'Auction Room'}</h1>
        </div>
        <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center' }}>
          {data?.auction && <StatusBadge status={data.auction.status} />}
          <Link to="/dashboard/auctions" className="brg-btn brg-btn-secondary">All Auctions</Link>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : data ? (
        <>
          <div className="brg-kpi-grid">
            <div className="brg-card">
              <div className="brg-kpi-label">Current Highest Eligible Bid</div>
              <div className="brg-kpi-value">
                {data.auction.current_highest_bid_cents > 0
                  ? formatMoney(data.auction.current_highest_bid_cents, data.auction.currency)
                  : 'No bids yet'}
              </div>
              <div className="brg-kpi-note">{data.auction.winner_business_name ? `Leader: ${data.auction.winner_business_name}` : 'Opening bid available'}</div>
            </div>
            <div className="brg-card">
              <div className="brg-kpi-label">Minimum Next Eligible Bid</div>
              <div className="brg-kpi-value" style={{ color: 'var(--p-forest)' }}>
                {formatMoney(data.auction.min_next_bid_cents, data.auction.currency)}
              </div>
              <div className="brg-kpi-note">Min increment: {formatMoney(data.auction.min_increment_cents, data.auction.currency)} • No max ceiling</div>
            </div>
            <div className="brg-card">
              <div className="brg-kpi-label">Server Countdown</div>
              <div className="brg-kpi-value" style={{ color: 'var(--p-terracotta)' }}>
                {data.auction.status === 'live' ? formatCountdown(data.auction.end_at, nowMs) : data.auction.status.toUpperCase()}
              </div>
              <div className="brg-kpi-note">Ends {formatDateTime(data.auction.end_at)}</div>
            </div>
            <div className="brg-card">
              <div className="brg-kpi-label">Sponsored Placement</div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{data.auction.placement_label}</div>
              <div className="brg-kpi-note">{data.auction.placement_duration_days} days • {data.auction.participants_count} participants</div>
            </div>
          </div>

          <div className="brg-grid-2">
            <div className="brg-card">
              <h3 className="brg-card-title" style={{ marginBottom: '0.75rem' }}>Auction Rules & Participation</h3>
              <p style={{ marginBottom: '1rem' }}>{data.auction.description}</p>
              <div className="brg-card-paper" style={{ marginBottom: '0.9rem' }}>
                <div className="brg-kpi-label">Eligibility Requirements</div>
                <p style={{ fontSize: 13 }}>{data.auction.eligibility_rules || (data.auction.require_verified ? 'Verified BRG business required.' : 'Open to active businesses.')}</p>
              </div>
              <div className="brg-card-paper" style={{ marginBottom: '0.9rem' }}>
                <div className="brg-kpi-label">Auction Terms & Rules</div>
                <p style={{ fontSize: 13 }}>{data.auction.auction_rules || 'Highest valid bid at server close wins. Duplicate submissions are prevented via idempotency keys.'}</p>
              </div>
              <div className="brg-card-paper">
                <div className="brg-kpi-label">Payment Authorization Policy</div>
                <p style={{ fontSize: 13 }}>{data.auction.payment_policy || 'Payment guarantee hold required per bid. Winner settled on close; losing holds released.'}</p>
              </div>
            </div>

            <div className="brg-card">
              <h3 className="brg-card-title" style={{ marginBottom: '0.75rem' }}>Submit Authorized Bid</h3>
              {data.auction.status !== 'live' ? (
                <div className="brg-alert is-info">
                  This auction is currently <strong>{data.auction.status}</strong>. Bidding is open only while live.
                </div>
              ) : (
                <form onSubmit={openConfirm}>
                  <div className="brg-field">
                    <label className="brg-label">Select Bidding Business</label>
                    {data.eligibleBusinesses.length === 0 ? (
                      <Link to="/dashboard/businesses/new" className="brg-btn brg-btn-secondary">Register a Business First</Link>
                    ) : (
                      <select className="brg-select" value={selectedBusinessId} onChange={(e) => setSelectedBusinessId(e.target.value)}>
                        {data.eligibleBusinesses.map((b: any) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.country_code}) — {b.verification_status}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="brg-field">
                    <label className="brg-label">Payment Authorization Method</label>
                    {paymentMethods.length === 0 ? (
                      <div className="brg-alert is-error" style={{ marginBottom: 0 }}>
                        No payment method on file. <Link to="/dashboard/payments" style={{ fontWeight: 700, textDecoration: 'underline' }}>Add a payment method</Link> first.
                      </div>
                    ) : (
                      <select className="brg-select" value={selectedMethodId} onChange={(e) => setSelectedMethodId(e.target.value)}>
                        {paymentMethods.map((pm: any) => (
                          <option key={pm.id} value={pm.id}>
                            {pm.brand} •••• {pm.last4} (Exp {pm.exp_month}/{pm.exp_year})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="brg-field">
                    <label className="brg-label">Bid Amount ({data.auction.currency})</label>
                    <input
                      type="number"
                      step="0.01"
                      min={(Number(data.auction.min_next_bid_cents) / 100).toFixed(2)}
                      className="brg-input brg-mono"
                      required
                      value={bidDollars}
                      onChange={(e) => setBidDollars(e.target.value)}
                    />
                  </div>

                  <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', fontSize: 12.5, marginBottom: '1rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={acceptedRules} onChange={(e) => setAcceptedRules(e.target.checked)} />
                    <span>I accept the auction rules and authorize a payment hold for this bid amount.</span>
                  </label>

                  <button type="submit" className="brg-btn brg-btn-accent" style={{ width: '100%' }} disabled={paymentMethods.length === 0 || data.eligibleBusinesses.length === 0}>
                    Review & Authorize Bid
                  </button>
                </form>
              )}
            </div>
          </div>

          <div className="brg-card" style={{ marginTop: '1.25rem' }}>
            <h3 className="brg-card-title" style={{ marginBottom: '0.9rem' }}>Immutable Bid History</h3>
            {data.bidHistory.length === 0 ? (
              <p style={{ color: 'var(--p-muted)' }}>No bids submitted yet.</p>
            ) : (
              <div className="brg-table-wrap">
                <table className="brg-table">
                  <thead>
                    <tr>
                      <th>Business</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Auth</th>
                      <th>Server Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.bidHistory.map((bid: any) => (
                      <tr key={bid.id}>
                        <td style={{ fontWeight: 600 }}>{bid.business_name} ({bid.country_code})</td>
                        <td className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(bid.amount_cents, bid.currency)}</td>
                        <td><StatusBadge status={bid.status} /></td>
                        <td><StatusBadge status={bid.payment_authorization_status} /></td>
                        <td className="brg-mono" style={{ fontSize: 12 }}>{formatDateTime(bid.server_timestamp)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <ConfirmDialog
            open={confirmOpen}
            title="Confirm Bid & Payment Authorization"
            message={`Authorize a hold of ${bidDollars} ${data.auction.currency} for "${data.auction.title}"? If outbid or unsuccessful, your authorization is released according to auction policy.`}
            confirmLabel="Confirm & Place Bid"
            busy={submitting}
            onConfirm={() => void submitBid()}
            onCancel={() => setConfirmOpen(false)}
          />
        </>
      ) : null}
    </PlatformShell>
  )
}

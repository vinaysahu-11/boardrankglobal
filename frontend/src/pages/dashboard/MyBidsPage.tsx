import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, PaginationBar, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime, formatMoney } from '../../lib/format'

export default function MyBidsPage() {
  const [bids, setBids] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    const params = new URLSearchParams({ page: String(page), limit: '20' })
    if (status) params.set('status', status)
    apiRequest<any>(`/api/dashboard/bids?${params.toString()}`)
      .then((d) => {
        setBids(d.bids)
        setTotal(d.total)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [page, status])

  return (
    <PlatformShell mode="user" title="My Bids">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">BID TRACKER</div>
          <h1 className="brg-page-title">My Auction Bids</h1>
          <p className="brg-page-subtitle">Track leading, outbid, won, lost, cancelled, and payment-pending bid positions.</p>
        </div>
        <Link to="/dashboard/auctions" className="brg-btn brg-btn-primary">Browse Auctions</Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="brg-toolbar">
        <select className="brg-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value) }}>
          <option value="">All Bid Statuses</option>
          <option value="leading">Leading</option>
          <option value="outbid">Outbid</option>
          <option value="won">Won</option>
          <option value="lost">Lost</option>
          <option value="cancelled">Cancelled</option>
          <option value="payment_pending">Payment Pending</option>
        </select>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : bids.length === 0 ? (
        <EmptyState
          title="No bids placed yet"
          description="Explore live sponsored placement auctions to place your first bid."
          action={<Link to="/dashboard/auctions" className="brg-btn brg-btn-primary">Open Auction Marketplace</Link>}
        />
      ) : (
        <>
          <div className="brg-table-wrap">
            <table className="brg-table">
              <thead>
                <tr>
                  <th>Auction</th>
                  <th>Business</th>
                  <th>My Bid</th>
                  <th>Current Highest</th>
                  <th>Bid Status</th>
                  <th>Payment Auth</th>
                  <th>Auction Ends</th>
                </tr>
              </thead>
              <tbody>
                {bids.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <Link to={`/dashboard/auctions/${b.auction_id}`} style={{ fontWeight: 700 }}>{b.auction_name}</Link>
                    </td>
                    <td>{b.business_name}</td>
                    <td className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(b.amount_cents, b.currency)}</td>
                    <td className="brg-mono">{formatMoney(b.current_highest_bid_cents, b.auction_currency)}</td>
                    <td><StatusBadge status={b.status} /></td>
                    <td><StatusBadge status={b.payment_authorization_status} /></td>
                    <td className="brg-mono" style={{ fontSize: 12 }}>{formatDateTime(b.auction_end_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} limit={20} total={total} onPageChange={setPage} />
        </>
      )}
    </PlatformShell>
  )
}

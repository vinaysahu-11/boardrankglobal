import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, LoadingBlock, PaginationBar, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime, formatMoney } from '../../lib/format'

export default function AdminBidsPage() {
  const [bids, setBids] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = async (targetPage = page) => {
    setLoading(true)
    try {
      const data = await apiRequest<any>(`/api/admin/bids?page=${targetPage}&limit=25`)
      setBids(data.bids)
      setTotal(data.total)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load(page)
  }, [page])

  const flagBid = async (bidId: string, validity: 'valid' | 'flagged' | 'invalidated') => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/bids/${bidId}/flag`, {
        method: 'POST',
        body: JSON.stringify({ validity, reason: `Admin bid review: ${validity}` }),
      })
      setSuccess(`Bid marked ${validity} (historical amount & timestamp preserved).`)
      await load(page)
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="admin" title="Bid Management & Audit">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">IMMUTABLE BID LEDGER</div>
          <h1 className="brg-page-title">Bid Audit & Investigation</h1>
          <p className="brg-page-subtitle">Review participating businesses, payment authorizations, and validity. Historical bid amounts and timestamps are immutable.</p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="brg-table-wrap">
            <table className="brg-table">
              <thead>
                <tr>
                  <th>Auction</th>
                  <th>Business</th>
                  <th>Bid Amount</th>
                  <th>Auth Status</th>
                  <th>Validity</th>
                  <th>Winner Status</th>
                  <th>Server Timestamp</th>
                  <th>Audit Actions</th>
                </tr>
              </thead>
              <tbody>
                {bids.map((b) => (
                  <tr key={b.id}>
                    <td style={{ fontWeight: 600 }}>{b.auction_title}</td>
                    <td>
                      <div>{b.business_name}</div>
                      <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>{b.submitter_email}</div>
                    </td>
                    <td className="brg-mono" style={{ fontWeight: 700 }}>{formatMoney(b.amount_cents, b.currency)}</td>
                    <td><StatusBadge status={b.payment_authorization_status} /></td>
                    <td><StatusBadge status={b.validity} /></td>
                    <td><StatusBadge status={b.status} /></td>
                    <td className="brg-mono" style={{ fontSize: 11 }}>{formatDateTime(b.server_timestamp)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void flagBid(b.id, 'flagged')}>Flag</button>
                        <button type="button" className="brg-btn brg-btn-primary brg-btn-sm" onClick={() => void flagBid(b.id, 'valid')}>Clear</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} limit={25} total={total} onPageChange={setPage} />
        </>
      )}
    </PlatformShell>
  )
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime, formatMoney } from '../../lib/format'

export default function AdminAuctionsPage() {
  const [auctions, setAuctions] = useState<any[]>([])
  const [reasonByAuction, setReasonByAuction] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const data = await apiRequest<any>('/api/admin/auctions')
      setAuctions(data.auctions)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const triggerAction = async (id: string, action: string) => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/auctions/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, reason: reasonByAuction[id] || `Admin ${action}` }),
      })
      setSuccess(`Auction action "${action}" completed and logged.`)
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="admin" title="Auction Management">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">EXCHANGE OPERATIONS</div>
          <h1 className="brg-page-title">Pay-to-Rank Auctions</h1>
          <p className="brg-page-subtitle">Publish, pause, resume, close, settle, or cancel auctions. All interventions are audit-logged.</p>
        </div>
        <Link to="/admin/auctions/create" className="brg-btn brg-btn-accent">+ Create Auction</Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {auctions.map((a) => (
            <div key={a.id} className="brg-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '0.75rem' }}>
                <div>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: 4 }}>
                    <StatusBadge status={a.status} />
                    {a.settlement_status && <StatusBadge status={a.settlement_status} />}
                  </div>
                  <h3 style={{ fontFamily: 'var(--p-font-display)', fontSize: '1.15rem', textTransform: 'uppercase' }}>{a.title}</h3>
                  <div style={{ fontSize: 12.5, color: 'var(--p-muted)' }}>
                    {a.placement_label} • {a.industry_name || 'Global'} • {a.country_code} • {a.participants_count} bidders ({a.bids_count} bids)
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="brg-kpi-label">Highest Bid / Starting</div>
                  <div className="brg-mono" style={{ fontWeight: 700 }}>
                    {a.current_highest_bid_cents > 0 ? formatMoney(a.current_highest_bid_cents, a.currency) : formatMoney(a.starting_bid_cents, a.currency)}
                  </div>
                  <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>
                    {formatDateTime(a.start_at)} → {formatDateTime(a.end_at)}
                  </div>
                </div>
              </div>

              {a.winner_business_name && (
                <div className="brg-card-paper" style={{ padding: '0.65rem 0.9rem', marginBottom: '0.75rem', fontSize: 13 }}>
                  <strong>Leader / Winner:</strong> {a.winner_business_name} • Platform Commission: <span className="brg-mono">{formatMoney(a.platform_fee_cents || 0, a.currency)}</span>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  className="brg-input"
                  style={{ flex: 1, minWidth: 200 }}
                  placeholder="Audit reason for intervention..."
                  value={reasonByAuction[a.id] || ''}
                  onChange={(e) => setReasonByAuction({ ...reasonByAuction, [a.id]: e.target.value })}
                />
                {(a.status === 'draft' || a.status === 'scheduled') && (
                  <button type="button" className="brg-btn brg-btn-primary brg-btn-sm" onClick={() => void triggerAction(a.id, 'publish')}>Publish</button>
                )}
                {a.status === 'live' && (
                  <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void triggerAction(a.id, 'pause')}>Pause</button>
                )}
                {a.status === 'paused' && (
                  <button type="button" className="brg-btn brg-btn-primary brg-btn-sm" onClick={() => void triggerAction(a.id, 'resume')}>Resume</button>
                )}
                {['live', 'paused', 'ended'].includes(a.status) && (
                  <button type="button" className="brg-btn brg-btn-primary brg-btn-sm" onClick={() => void triggerAction(a.id, 'close')}>Close & Settle</button>
                )}
                {a.status === 'settled' && (
                  <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void triggerAction(a.id, 'resolve_dispute')}>Log Dispute Note</button>
                )}
                {!['settled', 'cancelled'].includes(a.status) && (
                  <button type="button" className="brg-btn brg-btn-accent brg-btn-sm" onClick={() => void triggerAction(a.id, 'cancel')}>Cancel</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </PlatformShell>
  )
}

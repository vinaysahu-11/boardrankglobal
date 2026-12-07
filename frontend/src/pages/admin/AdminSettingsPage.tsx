import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, LoadingBlock, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<Record<string, any>>({
    platform_name: 'BOARDRANK GLOBAL',
    default_currency: 'USD',
    platform_commission_bps: 1000,
    auction_require_verified: true,
    allow_unverified_draft_bids: false,
  })
  const [paymentIntegration, setPaymentIntegration] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    apiRequest<any>('/api/admin/settings')
      .then((d) => {
        if (d.settings) setSettings((prev) => ({ ...prev, ...d.settings }))
        setPaymentIntegration(d.paymentIntegration || null)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          settings: {
            ...settings,
            platform_commission_bps: Number(settings.platform_commission_bps) || 0,
            auction_require_verified: Boolean(settings.auction_require_verified),
            allow_unverified_draft_bids: Boolean(settings.allow_unverified_draft_bids),
          },
        }),
      })
      setSuccess('Platform governance and auction rules updated.')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <PlatformShell mode="admin" title="Platform Settings">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>SYSTEM CONFIGURATION</div>
          <h1 className="brg-page-title">Platform Governance & Rules</h1>
          <p className="brg-page-subtitle">
            Configure auction verification gates, BRG commission basis points, settlement currency defaults, and inspect gateway status.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : (
        <div className="brg-grid-2">
          <div className="brg-card">
            <div className="brg-card-header">
              <h2 className="brg-card-title">Global Auction & Financial Rules</h2>
            </div>
            <form onSubmit={save} className="brg-stack">
              <div className="brg-field">
                <label className="brg-label" htmlFor="set-name">Platform Name</label>
                <input
                  id="set-name"
                  className="brg-input"
                  value={String(settings.platform_name || '')}
                  onChange={(e) => setSettings({ ...settings, platform_name: e.target.value })}
                />
              </div>
              <div className="brg-field">
                <label className="brg-label" htmlFor="set-currency">Default Settlement Currency</label>
                <select
                  id="set-currency"
                  className="brg-select"
                  value={String(settings.default_currency || 'USD')}
                  onChange={(e) => setSettings({ ...settings, default_currency: e.target.value })}
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
              <div className="brg-field">
                <label className="brg-label" htmlFor="set-bps">Platform Commission (Basis Points — 1000 = 10%)</label>
                <input
                  id="set-bps"
                  type="number"
                  min="0"
                  max="5000"
                  className="brg-input"
                  value={Number(settings.platform_commission_bps ?? 1000)}
                  onChange={(e) => setSettings({ ...settings, platform_commission_bps: Number(e.target.value) })}
                />
                <span className="brg-field-hint">
                  Effective commission rate: {(Number(settings.platform_commission_bps || 0) / 100).toFixed(2)}%
                </span>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={Boolean(settings.auction_require_verified)}
                  onChange={(e) => setSettings({ ...settings, auction_require_verified: e.target.checked })}
                />
                Require KYB Verified Business status to enter live auctions
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={Boolean(settings.allow_unverified_draft_bids)}
                  onChange={(e) => setSettings({ ...settings, allow_unverified_draft_bids: e.target.checked })}
                />
                Allow unverified draft bids (not recommended for production)
              </label>
              <div>
                <button type="submit" className="brg-btn brg-btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Configuration'}
                </button>
              </div>
            </form>
          </div>

          <div className="brg-card-paper">
            <div className="brg-card-header">
              <h2 className="brg-card-title">Payment & Environment Integration</h2>
            </div>
            <div className="brg-stack">
              <div className="brg-card">
                <div className="brg-kpi-label">Active Payment Provider</div>
                <div className="brg-kpi-value" style={{ fontSize: '1.4rem' }}>
                  {String(paymentIntegration?.activeProvider || 'sandbox').toUpperCase()}
                </div>
                <p className="brg-kpi-note" style={{ marginTop: 6 }}>
                  {paymentIntegration?.sandboxMode
                    ? 'Stripe live key is not set; BRG executes deterministic sandbox holds/captures and test declines (last4 0002).'
                    : 'Stripe secret key detected; live PaymentIntent authorization and capture enabled.'}
                </p>
              </div>
              <div className="brg-card">
                <div className="brg-kpi-label">Security & Anti-Tampering Guards</div>
                <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem', fontSize: 13, color: 'var(--p-muted)', display: 'grid', gap: '0.35rem' }}>
                  <li>Organic rankings strictly isolated in separate ledger from paid placements</li>
                  <li>Atomic SQLite BEGIN IMMEDIATE bid lock + idempotency key deduplication</li>
                  <li>No arbitrary maximum bid cap enforced</li>
                  <li>Webhook & payment capture required prior to winner placement activation</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </PlatformShell>
  )
}

import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, KpiCard, LoadingBlock, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest, downloadAuthorizedFile } from '../../lib/api'
import { formatDateTime, formatMoney } from '../../lib/format'

export default function AdminFinancePage() {
  const [data, setData] = useState<any>(null)
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (status) params.set('status', status)
      if (q) params.set('q', q)
      const res = await apiRequest<any>(`/api/admin/finance?${params.toString()}`)
      setData(res)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [status])

  const summary = data?.summary || {}
  const integration = data?.integration

  return (
    <PlatformShell mode="admin" title="Payments & Revenue">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>TREASURY & SETTLEMENTS</div>
          <h1 className="brg-page-title">Payments, GMV & Revenue Ledger</h1>
          <p className="brg-page-subtitle">
            Reconcile gross auction volume, BRG commission income, direct sponsorship collections, processing fees, and gateway settlement status.
          </p>
        </div>
        <button
          type="button"
          className="brg-btn brg-btn-secondary"
          onClick={() => {
            void downloadAuthorizedFile('/api/admin/reports/export', 'brg-financial-report.csv').catch((e: any) =>
              setError(e.message),
            )
          }}
        >
          Export Financial CSV
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {integration && (
        <div className="brg-alert is-warn" style={{ marginBottom: '1rem' }}>
          <strong>Payment Gateway Mode: {String(integration.activeProvider || 'sandbox').toUpperCase()}</strong>
          {' — '}
          {integration.sandboxMode
            ? 'Running deterministic test/sandbox settlement mode (no live funds charged). Configure STRIPE_SECRET_KEY on backend to switch to live Stripe captures.'
            : 'Stripe live payment adapter enabled.'}
        </div>
      )}

      {data && (
        <div className="brg-kpi-grid" style={{ marginBottom: '1.5rem' }}>
          <KpiCard label="1. Auction GMV" value={formatMoney(summary.auction_gmv_cents)} note="Gross winning bid captures" />
          <KpiCard label="2. Platform Commission Income" value={formatMoney(summary.commission_income_cents)} note="BRG fee earned on settled auctions" accent="green" />
          <KpiCard label="3. Sponsorship Revenue" value={formatMoney(summary.sponsorship_income_cents)} note="Fixed-price campaign billing" accent="green" />
          <KpiCard label="4. Processing Fees & Refunds" value={formatMoney(Number(summary.processing_fees_cents || 0) + Number(summary.total_refunds_cents || 0))} note={`${formatMoney(summary.processing_fees_cents)} fees • ${formatMoney(summary.total_refunds_cents)} refunded`} accent="terracotta" />
          <KpiCard label="Pending Holds" value={formatMoney(summary.pending_settlements_cents)} note={`${summary.failed_payments_count || 0} failed attempts`} />
        </div>
      )}

      <div className="brg-toolbar">
        <input
          className="brg-input"
          placeholder="Search business or provider payment ID..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void load()}
        />
        <select className="brg-select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Payment Statuses</option>
          <option value="succeeded">Succeeded</option>
          <option value="authorized">Authorized (Hold)</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button type="button" className="brg-btn brg-btn-secondary" onClick={() => void load()}>Filter</button>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : (data?.payments || []).length === 0 ? (
        <EmptyState title="No payment records match" description="Transaction records for bid holds, auction settlements, and sponsorships appear here." />
      ) : (
        <div className="brg-table-wrap">
          <table className="brg-table">
            <thead>
              <tr>
                <th>Provider Ref</th>
                <th>Business / Account</th>
                <th>Source</th>
                <th>Gross Amount</th>
                <th>Commission</th>
                <th>Proc. Fee</th>
                <th>Card</th>
                <th>Status</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p: any) => (
                <tr key={p.id}>
                  <td>
                    <div className="brg-mono" style={{ fontSize: 12, fontWeight: 600 }}>{p.provider_payment_id}</div>
                    <div style={{ fontSize: 11, color: 'var(--p-muted)' }}>{p.provider}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.business_name}</div>
                    <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{p.user_email}</div>
                  </td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>{p.source_type}</td>
                  <td className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(p.amount_cents, p.currency)}</td>
                  <td className="brg-mono">{formatMoney(p.platform_commission_cents, p.currency)}</td>
                  <td className="brg-mono" style={{ color: 'var(--p-muted)' }}>{formatMoney(p.processing_fee_cents, p.currency)}</td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>
                    {p.payment_method_brand ? `${p.payment_method_brand} •••• ${p.payment_method_last4}` : '—'}
                  </td>
                  <td>
                    <StatusBadge status={p.status} />
                    {p.failure_reason && <div style={{ fontSize: 11, color: 'var(--p-terracotta)', marginTop: 2 }}>{p.failure_reason}</div>}
                  </td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>{formatDateTime(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PlatformShell>
  )
}

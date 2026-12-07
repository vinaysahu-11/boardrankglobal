import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime, formatMoney } from '../../lib/format'

export default function PaymentsPage() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [brand, setBrand] = useState('Visa')
  const [last4, setLast4] = useState('4242')
  const [expMonth, setExpMonth] = useState('12')
  const [expYear, setExpYear] = useState('2029')

  const [refundPaymentId, setRefundPaymentId] = useState('')
  const [refundReason, setRefundReason] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const res = await apiRequest<any>('/api/dashboard/payments')
      setData(res)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const addMethod = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    try {
      await apiRequest('/api/dashboard/payment-methods', {
        method: 'POST',
        body: JSON.stringify({ brand, last4, expMonth, expYear }),
      })
      setSuccess('Payment method saved.')
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const removeMethod = async (id: string) => {
    setError(null)
    try {
      await apiRequest(`/api/dashboard/payment-methods/${id}`, { method: 'DELETE' })
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const requestRefund = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    try {
      await apiRequest('/api/dashboard/refunds', {
        method: 'POST',
        body: JSON.stringify({ paymentId: refundPaymentId, reason: refundReason }),
      })
      setRefundPaymentId('')
      setRefundReason('')
      setSuccess('Refund request submitted for Finance Admin review.')
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="user" title="Payments & Billing">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">FINANCIAL LEDGER</div>
          <h1 className="brg-page-title">Payments, Methods & Refunds</h1>
          <p className="brg-page-subtitle">Manage payment authorization cards for auctions, review settled transactions, and submit refund requests.</p>
        </div>
        <Link to="/dashboard/invoices" className="brg-btn brg-btn-secondary">View Invoices</Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : data ? (
        <>
          <div className="brg-alert is-info">
            <strong>Payment Gateway Mode:</strong> <code className="brg-mono">{data.integration.activeProvider.toUpperCase()}</code>{' '}
            {data.integration.stripeConfigured
              ? '(Stripe server credentials detected)'
              : '(Sandbox integration mode — no live card charges are processed without STRIPE_SECRET_KEY. Use last4 0002 to test authorization decline handling.)'}
          </div>

          <div className="brg-grid-2">
            <div className="brg-card">
              <h3 className="brg-card-title" style={{ marginBottom: '0.85rem' }}>Saved Authorization Methods</h3>
              <form onSubmit={addMethod} style={{ marginBottom: '1rem' }}>
                <div className="brg-form-grid">
                  <div className="brg-field">
                    <label className="brg-label">Brand</label>
                    <select className="brg-select" value={brand} onChange={(e) => setBrand(e.target.value)}>
                      <option>Visa</option>
                      <option>Mastercard</option>
                      <option>American Express</option>
                    </select>
                  </div>
                  <div className="brg-field">
                    <label className="brg-label">Last 4 Digits</label>
                    <input className="brg-input brg-mono" maxLength={4} minLength={4} required value={last4} onChange={(e) => setLast4(e.target.value)} />
                  </div>
                  <div className="brg-field">
                    <label className="brg-label">Exp Month</label>
                    <input type="number" min={1} max={12} className="brg-input" required value={expMonth} onChange={(e) => setExpMonth(e.target.value)} />
                  </div>
                  <div className="brg-field">
                    <label className="brg-label">Exp Year</label>
                    <input type="number" min={2025} max={2040} className="brg-input" required value={expYear} onChange={(e) => setExpYear(e.target.value)} />
                  </div>
                </div>
                <button type="submit" className="brg-btn brg-btn-primary">Add Payment Method</button>
              </form>

              {data.paymentMethods.length === 0 ? (
                <p style={{ color: 'var(--p-muted)', fontSize: 13 }}>No payment methods added yet.</p>
              ) : (
                data.paymentMethods.map((pm: any) => (
                  <div key={pm.id} className="brg-card-paper" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', padding: '0.75rem 1rem' }}>
                    <div>
                      <strong className="brg-mono">{pm.brand} •••• {pm.last4}</strong>
                      <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>Exp {pm.exp_month}/{pm.exp_year} • {pm.provider}</div>
                    </div>
                    <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void removeMethod(pm.id)}>
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="brg-card">
              <h3 className="brg-card-title" style={{ marginBottom: '0.85rem' }}>Refund Requests</h3>
              <form onSubmit={requestRefund} style={{ marginBottom: '1rem' }}>
                <div className="brg-field">
                  <label className="brg-label">Settled Payment</label>
                  <select className="brg-select" required value={refundPaymentId} onChange={(e) => setRefundPaymentId(e.target.value)}>
                    <option value="">Select succeeded payment...</option>
                    {data.payments
                      .filter((p: any) => p.status === 'succeeded')
                      .map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.business_name} — {formatMoney(p.amount_cents, p.currency)} ({p.source_type})
                        </option>
                      ))}
                  </select>
                </div>
                <div className="brg-field">
                  <label className="brg-label">Reason</label>
                  <input className="brg-input" required minLength={5} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Explain refund request..." />
                </div>
                <button type="submit" className="brg-btn brg-btn-secondary">Submit Refund Request</button>
              </form>

              {data.refunds.length === 0 ? (
                <p style={{ color: 'var(--p-muted)', fontSize: 13 }}>No refund requests recorded.</p>
              ) : (
                data.refunds.map((r: any) => (
                  <div key={r.id} style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--p-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>{r.business_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{r.reason}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="brg-mono">{formatMoney(r.amount_cents, r.currency)}</div>
                      <StatusBadge status={r.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="brg-card" style={{ marginTop: '1.25rem' }}>
            <h3 className="brg-card-title" style={{ marginBottom: '0.85rem' }}>Transaction History</h3>
            {data.payments.length === 0 ? (
              <EmptyState title="No transactions yet" description="Bid authorizations, auction settlements, and sponsorship charges will appear here." />
            ) : (
              <div className="brg-table-wrap">
                <table className="brg-table">
                  <thead>
                    <tr>
                      <th>Business</th>
                      <th>Type</th>
                      <th>Gateway / Card</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payments.map((p: any) => (
                      <tr key={p.id}>
                        <td style={{ fontWeight: 600 }}>{p.business_name}</td>
                        <td className="brg-mono">{String(p.source_type).replace(/_/g, ' ')}</td>
                        <td className="brg-mono" style={{ fontSize: 12 }}>{p.provider} • {p.payment_method_brand} {p.payment_method_last4}</td>
                        <td className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(p.amount_cents, p.currency)}</td>
                        <td>
                          <StatusBadge status={p.status} />
                          {p.failure_reason && <div style={{ fontSize: 11, color: 'var(--p-terracotta)' }}>{p.failure_reason}</div>}
                        </td>
                        <td className="brg-mono" style={{ fontSize: 12 }}>{formatDateTime(p.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </PlatformShell>
  )
}

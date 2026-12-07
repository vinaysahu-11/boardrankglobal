import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ConfirmDialog, EmptyState, ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime, formatMoney } from '../../lib/format'

export default function AdminRefundsPage() {
  const [refunds, setRefunds] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [pending, setPending] = useState<{ refund: any; decision: 'approve_and_process' | 'reject' } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const data = await apiRequest<any>('/api/admin/refunds')
      setRefunds(data.refunds || [])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const executeDecision = async () => {
    if (!pending) return
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/refunds/${pending.refund.id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision: pending.decision }),
      })
      setSuccess(
        pending.decision === 'approve_and_process'
          ? `Refund processed for ${pending.refund.business_name} and associated sponsored placements paused/removed.`
          : `Refund request for ${pending.refund.business_name} rejected.`,
      )
      setPending(null)
      await load()
    } catch (e: any) {
      setPending(null)
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PlatformShell mode="admin" title="Refunds & Disputes">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>TREASURY CONTROLS</div>
          <h1 className="brg-page-title">Refund Requests & Reversals</h1>
          <p className="brg-page-subtitle">
            Approve or reject financial refund requests. Approved refunds are logged to the immutable ledger and automatically revoke any linked active placements.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : refunds.length === 0 ? (
        <EmptyState title="No refund requests" description="No business refund requests have been submitted yet." />
      ) : (
        <div className="brg-table-wrap">
          <table className="brg-table">
            <thead>
              <tr>
                <th>Business</th>
                <th>Payment Reference</th>
                <th>Amount</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Requested</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {refunds.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.business_name}</div>
                    <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{r.requester_email || 'System'}</div>
                  </td>
                  <td>
                    <div className="brg-mono" style={{ fontSize: 12 }}>{r.provider_payment_id}</div>
                    <div style={{ fontSize: 11, color: 'var(--p-muted)' }}>{r.source_type} ({r.provider})</div>
                  </td>
                  <td className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(r.amount_cents, r.currency)}</td>
                  <td style={{ maxWidth: 280 }}>{r.reason}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>{formatDateTime(r.created_at)}</td>
                  <td>
                    {r.status === 'requested' ? (
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="brg-btn brg-btn-accent brg-btn-sm"
                          onClick={() => setPending({ refund: r, decision: 'approve_and_process' })}
                        >
                          Approve & Refund
                        </button>
                        <button
                          type="button"
                          className="brg-btn brg-btn-secondary brg-btn-sm"
                          onClick={() => setPending({ refund: r, decision: 'reject' })}
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="brg-mono" style={{ fontSize: 12, color: 'var(--p-muted)' }}>
                        {r.processed_at ? formatDateTime(r.processed_at) : 'Processed'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.decision === 'approve_and_process' ? 'Process Refund via Payment Gateway' : 'Reject Refund Request'}
        message={
          pending?.decision === 'approve_and_process'
            ? `Issue ${pending ? formatMoney(pending.refund.amount_cents, pending.refund.currency) : ''} refund to ${pending?.refund.business_name} and remove linked sponsored placement?`
            : `Decline refund request for ${pending?.refund.business_name}?`
        }
        confirmLabel={pending?.decision === 'approve_and_process' ? 'Execute Refund' : 'Reject Request'}
        busy={busy}
        onConfirm={() => void executeDecision()}
        onCancel={() => setPending(null)}
      />
    </PlatformShell>
  )
}

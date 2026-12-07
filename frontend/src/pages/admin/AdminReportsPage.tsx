import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, KpiCard, LoadingBlock } from '../../components/platform/UiPrimitives'
import { apiRequest, downloadAuthorizedFile } from '../../lib/api'
import { formatMoney } from '../../lib/format'

function triggerJsonDownload(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export default function AdminReportsPage() {
  const [finance, setFinance] = useState<any>(null)
  const [auctions, setAuctions] = useState<any[]>([])
  const [verifications, setVerifications] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      apiRequest<any>('/api/admin/finance'),
      apiRequest<any>('/api/admin/auctions'),
      apiRequest<any>('/api/admin/verifications'),
    ])
      .then(([fin, auc, ver]) => {
        setFinance(fin)
        setAuctions(auc.auctions || [])
        setVerifications(ver.verifications || [])
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const summary = finance?.summary || {}

  return (
    <PlatformShell mode="admin" title="Financial & Governance Reports">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>COMPLIANCE EXPORTS</div>
          <h1 className="brg-page-title">Regulatory & Financial Reporting</h1>
          <p className="brg-page-subtitle">
            Generate downloadable CSV financial ledgers, auction settlement summaries, and corporate KYB verification logs.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="brg-kpi-grid" style={{ marginBottom: '1.5rem' }}>
            <KpiCard label="Recorded Payment Events" value={(finance?.payments || []).length} note="Recent ledger entries ready for CSV export" />
            <KpiCard label="Auction Cycles Tracked" value={auctions.length} note="Live, scheduled, completed & cancelled" />
            <KpiCard label="Verification Queue Depth" value={verifications.length} note="Pending / info requested KYB submissions" />
            <KpiCard label="Settled GMV" value={formatMoney(summary.auction_gmv_cents)} note={`Commission: ${formatMoney(summary.commission_income_cents)}`} accent="green" />
          </div>

          <div className="brg-grid-2">
            <div className="brg-card">
              <div className="brg-card-header">
                <h2 className="brg-card-title">Financial Ledger CSV Export</h2>
              </div>
              <p style={{ color: 'var(--p-muted)', marginBottom: '1rem' }}>
                Exports itemized payment provider IDs, currency, gross amounts, platform commissions, processing fees, and statuses directly from the backend ledger.
              </p>
              <button
                type="button"
                className="brg-btn brg-btn-primary"
                onClick={() => {
                  void downloadAuthorizedFile('/api/admin/reports/export', 'brg-financial-report.csv').catch((e: any) =>
                    setError(e.message),
                  )
                }}
              >
                Download Financial CSV
              </button>
            </div>

            <div className="brg-card">
              <div className="brg-card-header">
                <h2 className="brg-card-title">Auction & KYB Compliance Snapshots</h2>
              </div>
              <p style={{ color: 'var(--p-muted)', marginBottom: '1rem' }}>
                Download structured JSON snapshots of auction clearing prices, participant counts, or KYB verification backlogs for executive review.
              </p>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="brg-btn brg-btn-secondary"
                  onClick={() => triggerJsonDownload('brg-auctions-report.json', { exportedAt: new Date().toISOString(), auctions })}
                >
                  Export Auctions JSON
                </button>
                <button
                  type="button"
                  className="brg-btn brg-btn-secondary"
                  onClick={() => triggerJsonDownload('brg-verifications-report.json', { exportedAt: new Date().toISOString(), verifications })}
                >
                  Export Verification Queue JSON
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </PlatformShell>
  )
}

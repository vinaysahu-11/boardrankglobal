import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge } from '../../components/platform/UiPrimitives'
import { apiRequest, downloadAuthorizedFile } from '../../lib/api'
import { formatDate, formatMoney } from '../../lib/format'

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiRequest<any>('/api/dashboard/invoices')
      .then((d) => setInvoices(d.invoices))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <PlatformShell mode="user" title="Invoices">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">BILLING DOCUMENTS</div>
          <h1 className="brg-page-title">Corporate Invoices</h1>
          <p className="brg-page-subtitle">Download formatted invoices for settled auctions and sponsorship campaigns.</p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock />
      ) : invoices.length === 0 ? (
        <EmptyState title="No invoices issued yet" description="Invoices are automatically generated once an auction settlement or sponsorship payment succeeds." />
      ) : (
        <div className="brg-table-wrap">
          <table className="brg-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Business</th>
                <th>Total</th>
                <th>Status</th>
                <th>Issued</th>
                <th>Download</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="brg-mono" style={{ fontWeight: 700 }}>{inv.invoice_number}</td>
                  <td>{inv.legal_name || inv.business_name} ({inv.country_code})</td>
                  <td className="brg-mono" style={{ fontWeight: 600 }}>{formatMoney(inv.total_cents, inv.currency)}</td>
                  <td><StatusBadge status={inv.status} /></td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>{formatDate(inv.issued_at)}</td>
                  <td>
                    <button
                      type="button"
                      className="brg-btn brg-btn-secondary brg-btn-sm"
                      onClick={() => {
                        void downloadAuthorizedFile(
                          `/api/dashboard/invoices/${inv.id}/download`,
                          `${inv.invoice_number || 'invoice'}.html`,
                        ).catch((e: any) => setError(e.message))
                      }}
                    >
                      Download Invoice
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PlatformShell>
  )
}

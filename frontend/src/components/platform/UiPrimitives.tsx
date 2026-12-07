import type { ReactNode } from 'react'

export function StatusBadge({ status }: { status: string }) {
  const normalized = String(status || '').toLowerCase()
  let tone = ''
  if (['verified', 'active', 'live', 'leading', 'won', 'succeeded', 'paid', 'settled', 'approved', 'processed', 'open', 'eligible'].includes(normalized)) {
    tone = 'is-success'
  } else if (['pending', 'scheduled', 'requested', 'authorized', 'outbid', 'payment_pending', 'info_requested', 'paused', 'flagged'].includes(normalized)) {
    tone = 'is-warn'
  } else if (['rejected', 'suspended', 'blocked', 'failed', 'cancelled', 'lost', 'expired', 'removed', 'invalidated', 'disputed', 'refunded', 'void'].includes(normalized)) {
    tone = 'is-danger'
  }
  return <span className={`brg-badge ${tone}`}>{normalized.replace(/_/g, ' ')}</span>
}

export function KpiCard({
  label,
  value,
  note,
  accent,
}: {
  label: string
  value: string | number
  note?: string
  accent?: 'green' | 'terracotta'
}) {
  return (
    <div className="brg-card" style={accent ? { borderTop: `3px solid ${accent === 'terracotta' ? '#B74735' : '#123F33'}` } : undefined}>
      <div className="brg-kpi-label">{label}</div>
      <div className="brg-kpi-value">{value}</div>
      {note && <div className="brg-kpi-note">{note}</div>}
    </div>
  )
}

export function LoadingBlock({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div className="brg-card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--p-muted)' }}>
      <span className="brg-mono" style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        {label}
      </span>
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="brg-card-paper" style={{ padding: '2.25rem', textAlign: 'center' }}>
      <h3 style={{ fontFamily: 'var(--p-font-display)', textTransform: 'uppercase', fontSize: '1.15rem', marginBottom: '0.4rem' }}>
        {title}
      </h3>
      <p style={{ color: 'var(--p-muted)', maxWidth: 520, marginInline: 'auto', marginBottom: action ? '1rem' : 0 }}>
        {description}
      </p>
      {action}
    </div>
  )
}

export function ErrorBanner({ message, onDismiss }: { message: string | null; onDismiss?: () => void }) {
  if (!message) return null
  return (
    <div className="brg-alert is-error" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
      <span>{message}</span>
      {onDismiss && (
        <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  )
}

export function SuccessBanner({ message, onDismiss }: { message: string | null; onDismiss?: () => void }) {
  if (!message) return null
  return (
    <div className="brg-alert is-success" role="status" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
      <span>{message}</span>
      {onDismiss && (
        <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  busy = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
  children?: ReactNode
}) {
  if (!open) return null
  return (
    <div className="brg-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="brg-confirm-title">
      <div className="brg-modal">
        <h3 id="brg-confirm-title" className="brg-card-title" style={{ marginBottom: '0.5rem' }}>
          {title}
        </h3>
        <p style={{ color: 'var(--p-muted)', marginBottom: '1rem' }}>{message}</p>
        {children}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '1.25rem' }}>
          <button type="button" className="brg-btn brg-btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="brg-btn brg-btn-accent" onClick={onConfirm} disabled={busy}>
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function PaginationBar({
  page,
  limit,
  total,
  onPageChange,
}: {
  page: number
  limit: number
  total: number
  onPageChange: (nextPage: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / limit))
  if (total <= limit) return null
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', fontSize: 13 }}>
      <span className="brg-mono" style={{ color: 'var(--p-muted)' }}>
        Page {page} of {totalPages} ({total} total)
      </span>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          Previous
        </button>
        <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          Next
        </button>
      </div>
    </div>
  )
}

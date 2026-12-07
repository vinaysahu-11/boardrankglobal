import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge } from '../../components/platform/UiPrimitives'
import { useAuth } from '../../context/AuthContext'
import { apiRequest } from '../../lib/api'
import { formatDateTime } from '../../lib/format'

export default function NotificationsPage() {
  const { refreshUser } = useAuth()
  const [notifications, setNotifications] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const data = await apiRequest<any>('/api/dashboard/notifications')
      setNotifications(data.notifications || [])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const markRead = async (notificationId?: string) => {
    await apiRequest('/api/dashboard/notifications/read', {
      method: 'POST',
      body: JSON.stringify(notificationId ? { notificationId } : {}),
    })
    await Promise.all([load(), refreshUser()])
  }

  return (
    <PlatformShell mode="user" title="Notifications">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">ALERTS & AUCTION EVENTS</div>
          <h1 className="brg-page-title">Notifications</h1>
          <p className="brg-page-subtitle">Verification decisions, outbid alerts, auction results, and settlement confirmations.</p>
        </div>
        <button type="button" className="brg-btn brg-btn-secondary" onClick={() => void markRead()}>
          Mark All Read
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingBlock />
      ) : notifications.length === 0 ? (
        <EmptyState title="No notifications yet" description="In-app alerts appear here when verifications, bids, or payments update." />
      ) : (
        <div className="brg-card">
          {notifications.map((n) => (
            <div key={n.id} style={{ padding: '0.85rem 0', borderBottom: '1px solid var(--p-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: 4 }}>
                  <strong>{n.title}</strong>
                  <StatusBadge status={n.is_read ? 'read' : 'unread'} />
                </div>
                <p style={{ fontSize: 13, color: 'var(--p-muted)' }}>{n.body}</p>
                <span className="brg-mono" style={{ fontSize: 11, color: 'var(--p-subtle)' }}>
                  {formatDateTime(n.created_at)} • Email adapter: {n.email_status}
                </span>
              </div>
              {!n.is_read && (
                <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void markRead(n.id)}>
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </PlatformShell>
  )
}

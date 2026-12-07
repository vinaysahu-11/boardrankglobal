import { useEffect, useState } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { EmptyState, ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { formatDateTime } from '../../lib/format'

const BLOCK_TYPES = [
  { value: 'featured_business', label: 'Featured Business' },
  { value: 'banner', label: 'Homepage / Market Banner' },
  { value: 'featured_industry', label: 'Featured Industry' },
  { value: 'featured_category', label: 'Featured Category' },
  { value: 'announcement', label: 'Platform Announcement' },
  { value: 'editorial', label: 'Editorial Spotlight' },
  { value: 'promotional_placement', label: 'Promotional Placement' },
]

export default function AdminContentPage() {
  const [blocks, setBlocks] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [form, setForm] = useState({
    blockType: 'announcement',
    title: '',
    subtitle: '',
    targetRef: '',
    sortOrder: '1',
  })

  const load = async () => {
    setLoading(true)
    try {
      const data = await apiRequest<any>('/api/admin/content')
      setBlocks(data.blocks || [])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const createBlock = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      await apiRequest('/api/admin/content', {
        method: 'POST',
        body: JSON.stringify({
          blockType: form.blockType,
          title: form.title,
          subtitle: form.subtitle,
          targetRef: form.targetRef,
          sortOrder: Number(form.sortOrder) || 1,
        }),
      })
      setSuccess(`Published content block "${form.title}".`)
      setForm({ ...form, title: '', subtitle: '', targetRef: '' })
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (block: any) => {
    setError(null)
    try {
      await apiRequest(`/api/admin/content/${block.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !block.is_active }),
      })
      setSuccess(`Updated visibility of "${block.title}".`)
      await load()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const removeBlock = async (id: string, title: string) => {
    if (!window.confirm(`Delete content block "${title}"?`)) return
    setError(null)
    try {
      await apiRequest(`/api/admin/content/${id}`, { method: 'DELETE' })
      setSuccess(`Deleted "${title}".`)
      await load()
    } catch (err: any) {
      setError(err.message)
    }
  }

  return (
    <PlatformShell mode="admin" title="Editorial & Content">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker" style={{ color: 'var(--p-terracotta)' }}>EDITORIAL GOVERNANCE</div>
          <h1 className="brg-page-title">Content Blocks & Featured Surfaces</h1>
          <p className="brg-page-subtitle">
            Manage editorial spotlights, featured industries, homepage announcements, and curated placements without altering public layout code.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-card" style={{ marginBottom: '1.5rem' }}>
        <div className="brg-card-header">
          <h2 className="brg-card-title">Create Content Block</h2>
        </div>
        <form onSubmit={createBlock} className="brg-form-grid">
          <div className="brg-field">
            <label className="brg-label" htmlFor="cb-type">Block Type</label>
            <select id="cb-type" className="brg-select" value={form.blockType} onChange={(e) => setForm({ ...form, blockType: e.target.value })}>
              {BLOCK_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="cb-title">Headline / Title</label>
            <input id="cb-title" className="brg-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Q4 Sovereign Market Audit Published" />
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="cb-target">Target Slug / URL Reference</label>
            <input id="cb-target" className="brg-input" value={form.targetRef} onChange={(e) => setForm({ ...form, targetRef: e.target.value })} placeholder="Optional slug, ID, or relative link" />
          </div>
          <div className="brg-field">
            <label className="brg-label" htmlFor="cb-order">Sort Order</label>
            <input id="cb-order" type="number" className="brg-input" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
          </div>
          <div className="brg-field brg-form-full">
            <label className="brg-label" htmlFor="cb-sub">Subtitle / Body Copy</label>
            <input id="cb-sub" className="brg-input" value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} placeholder="Concise editorial copy or banner subheadline" />
          </div>
          <div className="brg-form-full">
            <button type="submit" className="brg-btn brg-btn-primary" disabled={busy}>
              {busy ? 'Publishing...' : 'Publish Content Block'}
            </button>
          </div>
        </form>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : blocks.length === 0 ? (
        <EmptyState title="No content blocks created" description="Publish announcements, featured businesses, or editorial banners above." />
      ) : (
        <div className="brg-table-wrap">
          <table className="brg-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Title & Subtitle</th>
                <th>Target Reference</th>
                <th>Order</th>
                <th>Status</th>
                <th>Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {blocks.map((b) => (
                <tr key={b.id}>
                  <td className="brg-mono" style={{ fontSize: 12 }}>{b.block_type}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{b.title}</div>
                    {b.subtitle && <div style={{ fontSize: 12, color: 'var(--p-muted)' }}>{b.subtitle}</div>}
                  </td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>{b.target_ref || '—'}</td>
                  <td className="brg-mono">{b.sort_order}</td>
                  <td><StatusBadge status={b.is_active ? 'active' : 'paused'} /></td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>{formatDateTime(b.updated_at)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void toggleActive(b)}>
                        {b.is_active ? 'Pause' : 'Activate'}
                      </button>
                      <button type="button" className="brg-btn brg-btn-danger brg-btn-sm" onClick={() => void removeBlock(b.id, b.title)}>
                        Delete
                      </button>
                    </div>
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

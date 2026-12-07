import { useEffect, useState, type FormEvent } from 'react'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'

type Level = 'industries' | 'categories' | 'subcategories' | 'specializations' | 'business-types'

export default function AdminTaxonomyPage({ defaultLevel = 'industries' }: { defaultLevel?: Level }) {
  const [tax, setTax] = useState<any>({ industries: [], categories: [], subcategories: [], specializations: [], businessTypes: [] })
  const [level, setLevel] = useState<Level>(defaultLevel)
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState('')
  const [description, setDescription] = useState('')
  const [sortOrder, setSortOrder] = useState('1')
  const [reassignById, setReassignById] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    setLevel(defaultLevel)
  }, [defaultLevel])

  const load = async () => {
    setLoading(true)
    try {
      const data = await apiRequest<any>('/api/admin/taxonomy')
      setTax(data)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const parentOptions =
    level === 'categories'
      ? tax.industries
      : level === 'subcategories'
        ? tax.categories
        : level === 'specializations'
          ? tax.subcategories
          : level === 'business-types'
            ? tax.specializations
            : []

  const activeRows =
    level === 'industries'
      ? tax.industries
      : level === 'categories'
        ? tax.categories
        : level === 'subcategories'
          ? tax.subcategories
          : level === 'specializations'
            ? tax.specializations
            : tax.businessTypes

  const createEntry = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/taxonomy/${level}`, {
        method: 'POST',
        body: JSON.stringify({
          name,
          parentId: level === 'industries' ? null : parentId || parentOptions[0]?.id,
          description,
          sortOrder: Number(sortOrder) || 1,
        }),
      })
      setName('')
      setDescription('')
      setSuccess(`Created ${level} entry.`)
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const toggleActive = async (row: any) => {
    setError(null)
    try {
      await apiRequest(`/api/admin/taxonomy/${level}/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !row.is_active }),
      })
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const updateOrder = async (row: any, nextOrder: number) => {
    setError(null)
    try {
      await apiRequest(`/api/admin/taxonomy/${level}/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sortOrder: nextOrder }),
      })
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const removeEntry = async (id: string) => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/admin/taxonomy/${level}/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reassignToId: reassignById[id] || undefined }),
      })
      setSuccess('Entry removed safely.')
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="admin" title="5-Level Taxonomy Management">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">CLASSIFICATION ARCHITECTURE</div>
          <h1 className="brg-page-title">5-Level Taxonomy Tree</h1>
          <p className="brg-page-subtitle">
            Industry ({tax.industries.length}) → Category ({tax.categories.length}) → Subcategory ({tax.subcategories.length}) → Specialization ({tax.specializations.length}) → Business Type ({tax.businessTypes.length}). Safe deletion blocks removing referenced nodes without migration.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      <div className="brg-toolbar">
        {(['industries', 'categories', 'subcategories', 'specializations', 'business-types'] as Level[]).map((lvl) => (
          <button
            key={lvl}
            type="button"
            className={`brg-btn ${level === lvl ? 'brg-btn-primary' : 'brg-btn-secondary'}`}
            onClick={() => { setLevel(lvl); setParentId('') }}
          >
            {lvl.replace('-', ' ').toUpperCase()}
          </button>
        ))}
      </div>

      <form onSubmit={createEntry} className="brg-card" style={{ marginBottom: '1.25rem' }}>
        <h3 className="brg-card-title" style={{ marginBottom: '0.85rem' }}>Add {level.replace('-', ' ')} entry</h3>
        <div className="brg-form-grid">
          {level !== 'industries' && (
            <div className="brg-field">
              <label className="brg-label">Parent Node</label>
              <select className="brg-select" value={parentId || parentOptions[0]?.id || ''} onChange={(e) => setParentId(e.target.value)}>
                {parentOptions.map((p: any) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          )}
          <div className="brg-field">
            <label className="brg-label">Entry Name</label>
            <input className="brg-input" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Sort Order</label>
            <input type="number" className="brg-input" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </div>
          {(level === 'industries' || level === 'categories') && (
            <div className="brg-field">
              <label className="brg-label">Description</label>
              <input className="brg-input" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          )}
        </div>
        <button type="submit" className="brg-btn brg-btn-primary">Create Entry</button>
      </form>

      {loading ? (
        <LoadingBlock />
      ) : (
        <div className="brg-table-wrap">
          <table className="brg-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Name</th>
                <th>Slug</th>
                <th>Status</th>
                <th>Safe Delete / Reassign</th>
              </tr>
            </thead>
            <tbody>
              {activeRows.map((row: any) => (
                <tr key={row.id}>
                  <td style={{ width: 95 }}>
                    <input
                      type="number"
                      className="brg-input brg-mono"
                      style={{ minHeight: 32, width: 72 }}
                      defaultValue={row.sort_order}
                      onBlur={(e) => {
                        const val = Number(e.target.value)
                        if (val !== row.sort_order) void updateOrder(row, val)
                      }}
                    />
                  </td>
                  <td style={{ fontWeight: 700 }}>{row.name}</td>
                  <td className="brg-mono" style={{ fontSize: 12 }}>{row.slug}</td>
                  <td>
                    <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={() => void toggleActive(row)}>
                      <StatusBadge status={row.is_active ? 'active' : 'paused'} />
                    </button>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                      <select
                        className="brg-select"
                        style={{ minHeight: 30, maxWidth: 180 }}
                        value={reassignById[row.id] || ''}
                        onChange={(e) => setReassignById({ ...reassignById, [row.id]: e.target.value })}
                      >
                        <option value="">No migration target</option>
                        {activeRows
                          .filter((other: any) => other.id !== row.id)
                          .map((other: any) => (
                            <option key={other.id} value={other.id}>Migrate → {other.name}</option>
                          ))}
                      </select>
                      <button type="button" className="brg-btn brg-btn-accent brg-btn-sm" onClick={() => void removeEntry(row.id)}>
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

import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BRGCertificateUpload } from '../../components/platform/BRGCertificateUpload'
import { formatBytes } from '../../components/platform/pdfPreview'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner, LoadingBlock, StatusBadge, SuccessBanner } from '../../components/platform/UiPrimitives'
import { apiRequest, resolveApiUrl } from '../../lib/api'
import { COUNTRIES, formatDateTime } from '../../lib/format'

export default function BusinessDetailPage() {
  const { id } = useParams()
  const [data, setData] = useState<any>(null)
  const [taxonomy, setTaxonomy] = useState<any>({ industries: [], categories: [] })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [legalName, setLegalName] = useState('')
  const [website, setWebsite] = useState('')
  const [description, setDescription] = useState('')
  const [countryCode, setCountryCode] = useState('US')
  const [industryId, setIndustryId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [companySize, setCompanySize] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactPhone, setContactPhone] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const [detail, tax] = await Promise.all([
        apiRequest<any>(`/api/dashboard/businesses/${id}`),
        apiRequest<any>('/api/public/taxonomy'),
      ])
      setData(detail)
      setTaxonomy(tax)
      const b = detail.business
      setName(b.name || '')
      setLegalName(b.legal_name || '')
      setWebsite(b.website || '')
      setDescription(b.description || '')
      setCountryCode(b.country_code || 'US')
      setIndustryId(b.industry_id || '')
      setCategoryId(b.category_id || '')
      setCompanySize(b.company_size || '')
      setContactEmail(b.contact_email || '')
      setContactPhone(b.contact_phone || '')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [id])

  const handleSave = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/dashboard/businesses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          legalName,
          website,
          description,
          countryCode,
          industryId,
          categoryId: categoryId || null,
          companySize,
          contactEmail,
          contactPhone,
        }),
      })
      setSuccess('Business profile updated.')
      await load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveDocument = async (docId: string) => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/dashboard/businesses/${id}/documents/${docId}`, {
        method: 'DELETE',
      })
      setData((prev: any) =>
        prev
          ? {
              ...prev,
              documents: (prev.documents || []).filter((doc: any) => doc.id !== docId),
            }
          : prev,
      )
      setSuccess('Pending verification document removed from dossier.')
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleSubmitVerification = async () => {
    setError(null)
    setSuccess(null)
    try {
      await apiRequest(`/api/dashboard/businesses/${id}/submit-verification`, {
        method: 'POST',
        body: JSON.stringify({}),
      })
      setSuccess('Business verification submitted to compliance queue.')
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <PlatformShell mode="user" title="Business Profile & Verification">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">ENTITY PROFILE</div>
          <h1 className="brg-page-title">{data?.business?.name || 'Business Detail'}</h1>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          {data?.business && <StatusBadge status={data.business.verification_status} />}
          <Link to="/dashboard/businesses" className="brg-btn brg-btn-secondary">Back</Link>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <LoadingBlock />
      ) : data ? (
        <div className="brg-grid-2">
          <form onSubmit={handleSave} className="brg-card">
            <h3 className="brg-card-title" style={{ marginBottom: '1rem' }}>Corporate Information</h3>
            <div className="brg-field">
              <label className="brg-label">Business Name</label>
              <input className="brg-input" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="brg-field">
              <label className="brg-label">Legal Name</label>
              <input className="brg-input" value={legalName} onChange={(e) => setLegalName(e.target.value)} />
            </div>
            <div className="brg-field">
              <label className="brg-label">Website</label>
              <input type="url" className="brg-input" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>
            <div className="brg-form-grid">
              <div className="brg-field">
                <label className="brg-label">Country</label>
                <select className="brg-select" value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
                  {COUNTRIES.filter((c) => c.code !== 'GLOBAL').map((c) => (
                    <option key={c.code} value={c.code}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="brg-field">
                <label className="brg-label">Industry</label>
                <select className="brg-select" value={industryId} onChange={(e) => { setIndustryId(e.target.value); setCategoryId('') }}>
                  {taxonomy.industries.map((ind: any) => (
                    <option key={ind.id} value={ind.id}>{ind.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="brg-form-grid">
              <div className="brg-field">
                <label className="brg-label">Category</label>
                <select className="brg-select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">None</option>
                  {taxonomy.categories.filter((c: any) => c.industry_id === industryId).map((c: any) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="brg-field">
                <label className="brg-label">Company Size</label>
                <input className="brg-input" value={companySize} onChange={(e) => setCompanySize(e.target.value)} />
              </div>
            </div>
            <div className="brg-form-grid">
              <div className="brg-field">
                <label className="brg-label">Contact Email</label>
                <input type="email" className="brg-input" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
              </div>
              <div className="brg-field">
                <label className="brg-label">Contact Phone</label>
                <input className="brg-input" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
              </div>
            </div>
            <div className="brg-field">
              <label className="brg-label">Description</label>
              <textarea className="brg-textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <button type="submit" className="brg-btn brg-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile Changes'}
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
            <div className="brg-card">
              <div className="brg-card-header">
                <h3 className="brg-card-title">Brand Assets</h3>
                <span className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>
                  LOGO &amp; BANNER STUDIO
                </span>
              </div>
              <p style={{ fontSize: 13, color: 'var(--p-muted)', marginBottom: '1rem' }}>
                Upload your company logo and hero banner, preview the live rendering, and confirm <strong>Done</strong> to store each asset in your BRG brand folder.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                <div>
                  <div className="brg-label" style={{ marginBottom: '0.45rem' }}>Company Logo</div>
                  <BRGCertificateUpload
                    businessId={String(id)}
                    mode="logo"
                    businessName={data.business.name}
                    existingAssetUrl={data.business.logo_url}
                    disabled={data.business.verification_status === 'suspended'}
                    onMediaCommitted={(url) => {
                      setData((prev: any) =>
                        prev ? { ...prev, business: { ...prev.business, logo_url: url } } : prev,
                      )
                      setSuccess('Company logo preview confirmed and stored in brand folder.')
                    }}
                    onMediaRemoved={() => {
                      setData((prev: any) =>
                        prev ? { ...prev, business: { ...prev.business, logo_url: '' } } : prev,
                      )
                      setSuccess('Company logo removed from profile.')
                    }}
                  />
                </div>

                <div>
                  <div className="brg-label" style={{ marginBottom: '0.45rem' }}>Company Banner (Cover Image)</div>
                  <BRGCertificateUpload
                    businessId={String(id)}
                    mode="banner"
                    businessName={data.business.name}
                    existingAssetUrl={data.business.cover_url}
                    disabled={data.business.verification_status === 'suspended'}
                    onMediaCommitted={(url) => {
                      setData((prev: any) =>
                        prev ? { ...prev, business: { ...prev.business, cover_url: url } } : prev,
                      )
                      setSuccess('Company banner preview confirmed and stored in brand folder.')
                    }}
                    onMediaRemoved={() => {
                      setData((prev: any) =>
                        prev ? { ...prev, business: { ...prev.business, cover_url: '' } } : prev,
                      )
                      setSuccess('Company banner removed from profile.')
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="brg-card">
              <div className="brg-card-header">
                <h3 className="brg-card-title">Verification & Compliance</h3>
                <StatusBadge status={data.business.verification_status} />
              </div>
              <p style={{ fontSize: 13, color: 'var(--p-muted)', marginBottom: '1rem' }}>
                Verified status is required to participate in restricted Pay-to-Rank auctions. Upload corporate registration, licensing, or tax certificates below, then submit your dossier for admin review.
              </p>

              <BRGCertificateUpload
                businessId={String(id)}
                disabled={data.business.verification_status === 'suspended'}
                onDocumentStored={(doc) => {
                  setData((prev: any) =>
                    prev
                      ? {
                          ...prev,
                          documents: [doc, ...(prev.documents || []).filter((d: any) => d.id !== doc.id)],
                        }
                      : prev,
                  )
                  setSuccess(`Certificate "${doc.file_name}" stored in verification dossier.`)
                }}
                onDocumentRemoved={(docId) => {
                  setData((prev: any) =>
                    prev
                      ? {
                          ...prev,
                          documents: (prev.documents || []).filter((d: any) => d.id !== docId),
                        }
                      : prev,
                  )
                }}
              />

              {data.business.verification_status !== 'verified' && data.business.verification_status !== 'suspended' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--p-border)' }}>
                  <span style={{ fontSize: 12.5, color: 'var(--p-muted)' }}>
                    {data.documents.length > 0
                      ? `${data.documents.length} verification record(s) attached to dossier.`
                      : 'Attach at least one verification certificate before requesting admin compliance approval.'}
                  </span>
                  <button type="button" className="brg-btn brg-btn-primary" onClick={handleSubmitVerification}>
                    Submit for Verification
                  </button>
                </div>
              )}

              {data.documents.length > 0 && (
                <div className="brg-table-wrap" style={{ marginTop: '1rem' }}>
                  <table className="brg-table">
                    <thead>
                      <tr>
                        <th>Document</th>
                        <th>Status</th>
                        <th>Reviewer Notes</th>
                        <th>Date</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.documents.map((doc: any) => (
                        <tr key={doc.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{doc.document_type}</div>
                            <div className="brg-mono" style={{ fontSize: 11, color: 'var(--p-muted)' }}>
                              {doc.file_name} {doc.file_size ? `• ${formatBytes(doc.file_size)}` : ''}
                            </div>
                          </td>
                          <td><StatusBadge status={doc.review_status} /></td>
                          <td>{doc.review_notes || '—'}</td>
                          <td className="brg-mono" style={{ fontSize: 11 }}>{formatDateTime(doc.created_at)}</td>
                          <td>
                            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                              {doc.storage_path?.startsWith('/uploads/') && (
                                <a
                                  href={resolveApiUrl(doc.storage_path)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="brg-btn brg-btn-secondary brg-btn-sm"
                                >
                                  Open
                                </a>
                              )}
                              {doc.review_status !== 'approved' && (
                                <button
                                  type="button"
                                  className="brg-btn brg-btn-danger brg-btn-sm"
                                  onClick={() => void handleRemoveDocument(doc.id)}
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </PlatformShell>
  )
}

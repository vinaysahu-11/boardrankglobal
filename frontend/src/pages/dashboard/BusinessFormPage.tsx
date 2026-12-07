import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PlatformShell } from '../../components/platform/PlatformShell'
import { ErrorBanner } from '../../components/platform/UiPrimitives'
import { apiRequest } from '../../lib/api'
import { COUNTRIES, fileToBase64DataUrl } from '../../lib/format'

export default function BusinessFormPage() {
  const navigate = useNavigate()
  const [taxonomy, setTaxonomy] = useState<any>({
    industries: [],
    categories: [],
    subcategories: [],
    specializations: [],
    businessTypes: [],
  })
  const [name, setName] = useState('')
  const [legalName, setLegalName] = useState('')
  const [description, setDescription] = useState('')
  const [website, setWebsite] = useState('')
  const [linkedin, setLinkedin] = useState('')
  const [xUrl, setXUrl] = useState('')
  const [countryCode, setCountryCode] = useState('US')
  const [operatingLocationsText, setOperatingLocationsText] = useState('US')
  const [industryId, setIndustryId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [subcategoryId, setSubcategoryId] = useState('')
  const [specializationId, setSpecializationId] = useState('')
  const [businessTypeId, setBusinessTypeId] = useState('')
  const [companySize, setCompanySize] = useState('51-200')
  const [foundingYear, setFoundingYear] = useState('2021')
  const [contactEmail, setContactEmail] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [logoDataUrl, setLogoDataUrl] = useState('')
  const [logoFileName, setLogoFileName] = useState('')
  const [coverDataUrl, setCoverDataUrl] = useState('')
  const [coverFileName, setCoverFileName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    apiRequest<any>('/api/public/taxonomy')
      .then((t) => {
        setTaxonomy(t)
        if (t.industries.length > 0) setIndustryId(t.industries[0].id)
      })
      .catch((e) => setError(e.message))
  }, [])

  const categories = taxonomy.categories.filter((c: any) => c.industry_id === industryId)
  const subcategories = taxonomy.subcategories.filter((s: any) => s.category_id === categoryId)
  const specializations = taxonomy.specializations.filter((sp: any) => sp.subcategory_id === subcategoryId)
  const businessTypes = taxonomy.businessTypes.filter((bt: any) => bt.specialization_id === specializationId)

  const handleImagePick = async (file: File | undefined, kind: 'logo' | 'cover') => {
    if (!file) return
    const dataUrl = await fileToBase64DataUrl(file)
    if (kind === 'logo') {
      setLogoDataUrl(dataUrl)
      setLogoFileName(file.name)
    } else {
      setCoverDataUrl(dataUrl)
      setCoverFileName(file.name)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const operatingLocations = operatingLocationsText
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)

      const res = await apiRequest<{ business: { id: string } }>('/api/dashboard/businesses', {
        method: 'POST',
        body: JSON.stringify({
          name,
          legalName,
          description,
          website,
          socialLinks: { linkedin, x: xUrl },
          countryCode,
          operatingLocations,
          industryId,
          categoryId: categoryId || null,
          subcategoryId: subcategoryId || null,
          specializationId: specializationId || null,
          businessTypeId: businessTypeId || null,
          companySize,
          foundingYear,
          contactEmail,
          contactPhone,
          logoDataUrl: logoDataUrl || undefined,
          logoFileName: logoFileName || undefined,
          coverDataUrl: coverDataUrl || undefined,
          coverFileName: coverFileName || undefined,
        }),
      })
      navigate(`/dashboard/businesses/${res.business.id}`)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PlatformShell mode="user" title="Register New Business">
      <div className="brg-page-header">
        <div>
          <div className="brg-page-kicker">ENTITY REGISTRY</div>
          <h1 className="brg-page-title">Register Business Profile</h1>
          <p className="brg-page-subtitle">
            Complete your corporate details and 5-level taxonomy classification. Verification can be submitted immediately after saving.
          </p>
        </div>
        <Link to="/dashboard/businesses" className="brg-btn brg-btn-secondary">
          Back to Businesses
        </Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <form onSubmit={handleSubmit} className="brg-card">
        <div className="brg-form-grid">
          <div className="brg-field">
            <label className="brg-label">Business / Brand Name *</label>
            <input className="brg-input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Apex Quantum Dynamics" />
          </div>
          <div className="brg-field">
            <label className="brg-label">Registered Legal Name</label>
            <input className="brg-input" value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="Apex Quantum Dynamics Inc." />
          </div>
          <div className="brg-field">
            <label className="brg-label">Website URL</label>
            <input type="url" className="brg-input" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://example.com" />
          </div>
          <div className="brg-field">
            <label className="brg-label">Headquarters Country *</label>
            <select className="brg-select" value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
              {COUNTRIES.filter((c) => c.code !== 'GLOBAL').map((c) => (
                <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
              ))}
            </select>
          </div>
          <div className="brg-field brg-field-full">
            <label className="brg-label">Operating Locations (comma-separated ISO country codes)</label>
            <input className="brg-input" value={operatingLocationsText} onChange={(e) => setOperatingLocationsText(e.target.value)} placeholder="US, GB, DE, SG" />
          </div>

          <div className="brg-field">
            <label className="brg-label">Industry (Level 1) *</label>
            <select
              className="brg-select"
              required
              value={industryId}
              onChange={(e) => {
                setIndustryId(e.target.value)
                setCategoryId('')
                setSubcategoryId('')
                setSpecializationId('')
                setBusinessTypeId('')
              }}
            >
              {taxonomy.industries.map((ind: any) => (
                <option key={ind.id} value={ind.id}>{ind.name}</option>
              ))}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Category (Level 2)</label>
            <select
              className="brg-select"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value)
                setSubcategoryId('')
                setSpecializationId('')
                setBusinessTypeId('')
              }}
            >
              <option value="">Select category...</option>
              {categories.map((cat: any) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Subcategory (Level 3)</label>
            <select
              className="brg-select"
              value={subcategoryId}
              onChange={(e) => {
                setSubcategoryId(e.target.value)
                setSpecializationId('')
                setBusinessTypeId('')
              }}
            >
              <option value="">Select subcategory...</option>
              {subcategories.map((sub: any) => (
                <option key={sub.id} value={sub.id}>{sub.name}</option>
              ))}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Specialization (Level 4)</label>
            <select
              className="brg-select"
              value={specializationId}
              onChange={(e) => {
                setSpecializationId(e.target.value)
                setBusinessTypeId('')
              }}
            >
              <option value="">Select specialization...</option>
              {specializations.map((sp: any) => (
                <option key={sp.id} value={sp.id}>{sp.name}</option>
              ))}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Business Type (Level 5)</label>
            <select className="brg-select" value={businessTypeId} onChange={(e) => setBusinessTypeId(e.target.value)}>
              <option value="">Select business type...</option>
              {businessTypes.map((bt: any) => (
                <option key={bt.id} value={bt.id}>{bt.name}</option>
              ))}
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Company Size</label>
            <select className="brg-select" value={companySize} onChange={(e) => setCompanySize(e.target.value)}>
              <option value="1-10">1-10 employees</option>
              <option value="11-50">11-50 employees</option>
              <option value="51-200">51-200 employees</option>
              <option value="201-500">201-500 employees</option>
              <option value="501-1000">501-1000 employees</option>
              <option value="1000+">1000+ employees</option>
            </select>
          </div>
          <div className="brg-field">
            <label className="brg-label">Founding Year</label>
            <input type="number" className="brg-input" min={1800} max={2030} value={foundingYear} onChange={(e) => setFoundingYear(e.target.value)} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Contact Email</label>
            <input type="email" className="brg-input" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="registry@company.com" />
          </div>
          <div className="brg-field">
            <label className="brg-label">Contact Phone</label>
            <input className="brg-input" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="+1 415 555 0100" />
          </div>
          <div className="brg-field">
            <label className="brg-label">LinkedIn URL</label>
            <input type="url" className="brg-input" value={linkedin} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://linkedin.com/company/..." />
          </div>
          <div className="brg-field">
            <label className="brg-label">X / Social URL</label>
            <input type="url" className="brg-input" value={xUrl} onChange={(e) => setXUrl(e.target.value)} placeholder="https://x.com/..." />
          </div>
          <div className="brg-field">
            <label className="brg-label">Company Logo (PNG/JPG/WEBP)</label>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="brg-input" onChange={(e) => void handleImagePick(e.target.files?.[0], 'logo')} />
          </div>
          <div className="brg-field">
            <label className="brg-label">Cover Image (PNG/JPG/WEBP)</label>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="brg-input" onChange={(e) => void handleImagePick(e.target.files?.[0], 'cover')} />
          </div>
          <div className="brg-field brg-field-full">
            <label className="brg-label">Company Description</label>
            <textarea className="brg-textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe core capabilities, sovereign footprint, and market focus..." />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
          <Link to="/dashboard/businesses" className="brg-btn brg-btn-secondary">Cancel</Link>
          <button type="submit" className="brg-btn brg-btn-primary" disabled={busy}>
            {busy ? 'Saving...' : 'Create Business Profile'}
          </button>
        </div>
      </form>
    </PlatformShell>
  )
}

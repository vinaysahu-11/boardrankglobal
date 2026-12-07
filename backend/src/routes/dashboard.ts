import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import express, { Router } from 'express'
import { env } from '../config/env'
import { getDb, runTransaction } from '../db/connection'
import {
  getAccessibleBusinessIds,
  requireAuth,
  userHasBusinessPermission,
  type BusinessMemberRole,
} from '../middleware/auth'
import { createRateLimiter } from '../middleware/rateLimit'
import { getPlatformSetting, placeBidAtomic, syncAuctionLifecycle } from '../services/auctionEngine'
import {
  DOCUMENT_RECOVERY_TTL_MS,
  purgeExpiredSoftDeletedAssets,
  resolveUploadDiskPath,
  unlinkUploadIfPresent,
} from '../services/documentRecoveryService'
import { createNotification, notifyAdmins } from '../services/notificationService'
import {
  authorizeOrChargePayment,
  computeFees,
  getPaymentIntegrationStatus,
} from '../services/paymentService'
import { saveBase64Upload, saveBinaryUpload, slugify } from '../utils/crypto'

const router = Router()
router.use(requireAuth)

const bidLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'bid',
})

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ')
}

function getPagination(query: Record<string, any>) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1)
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit || '20'), 10) || 20))
  const offset = (page - 1) * limit
  return { page, limit, offset }
}

// =========================================================================
// A. DASHBOARD OVERVIEW
// =========================================================================
router.get('/overview', async (req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()
  const userId = req.authUser!.id
  const bizIds = getAccessibleBusinessIds(userId)
  const now = new Date().toISOString()

  if (bizIds.length === 0) {
    const openCampaignOpps = (
      db.prepare("SELECT COUNT(*) as c FROM sponsorships WHERE status = 'open'").get() as { c: number }
    ).c
    const liveAuctions = db
      .prepare(`
        SELECT a.*, i.name AS industry_name, c.name AS category_name,
               (SELECT COUNT(DISTINCT business_id) FROM bids WHERE auction_id = a.id) AS participants_count
        FROM auctions a
        LEFT JOIN industries i ON i.id = a.industry_id
        LEFT JOIN categories c ON c.id = a.category_id
        WHERE a.status = 'live' AND a.visibility = 'public'
        ORDER BY a.end_at ASC
        LIMIT 4
      `)
      .all()
    const recentNotifications = db
      .prepare("SELECT * FROM notifications WHERE recipient_user_id = ? AND audience = 'user' ORDER BY created_at DESC LIMIT 6")
      .all(userId)

    res.json({
      kpis: {
        totalBusinesses: 0,
        verifiedBusinesses: 0,
        activeSponsoredRankings: 0,
        activeBids: 0,
        auctionsWon: 0,
        totalAuctionSpendingCents: 0,
        openCampaignOpportunities: openCampaignOpps,
        profileImpressions: 0,
        profileClicks: 0,
      },
      spendingSeries: [],
      rankingSeries: [],
      recentTransactions: [],
      recentNotifications,
      recentAuctionActivity: liveAuctions,
      activeCampaigns: [],
      currency: 'USD',
    })
    return
  }

  const ph = placeholders(bizIds.length)

  const bizStats = db
    .prepare(`
      SELECT COUNT(*) as total,
             SUM(CASE WHEN verification_status = 'verified' THEN 1 ELSE 0 END) as verified
      FROM businesses WHERE id IN (${ph})
    `)
    .get(...bizIds) as { total: number; verified: number | null }

  const activeSponsored = db
    .prepare(`SELECT COUNT(*) as c FROM sponsored_placements WHERE business_id IN (${ph}) AND status = 'active' AND end_at > ?`)
    .get(...bizIds, now) as { c: number }

  const bidStats = db
    .prepare(`
      SELECT SUM(CASE WHEN status IN ('leading', 'outbid') THEN 1 ELSE 0 END) as active_bids,
             SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) as won_bids
      FROM bids WHERE business_id IN (${ph})
    `)
    .get(...bizIds) as { active_bids: number | null; won_bids: number | null }

  const spendingRow = db
    .prepare(`
      SELECT COALESCE(SUM(amount_cents), 0) as total_cents
      FROM payments
      WHERE business_id IN (${ph}) AND source_type = 'auction_settlement' AND status = 'succeeded'
    `)
    .get(...bizIds) as { total_cents: number }

  const openCampaignOpps = db
    .prepare("SELECT COUNT(*) as c FROM sponsorships WHERE status = 'open'")
    .get() as { c: number }

  const analyticsCounts = db
    .prepare(`
      SELECT
        SUM(CASE WHEN event_type IN ('profile_impression', 'sponsored_impression') THEN 1 ELSE 0 END) as impressions,
        SUM(CASE WHEN event_type IN ('website_click', 'sponsored_click') THEN 1 ELSE 0 END) as clicks
      FROM analytics_events WHERE business_id IN (${ph}) AND is_estimated = 0
    `)
    .get(...bizIds) as { impressions: number | null; clicks: number | null }

  const recentTransactions = db
    .prepare(`
      SELECT p.*, b.name AS business_name
      FROM payments p
      JOIN businesses b ON b.id = p.business_id
      WHERE p.business_id IN (${ph})
      ORDER BY p.created_at DESC
      LIMIT 6
    `)
    .all(...bizIds)

  const recentNotifications = db
    .prepare("SELECT * FROM notifications WHERE recipient_user_id = ? AND audience = 'user' ORDER BY created_at DESC LIMIT 6")
    .all(userId)

  const recentAuctionActivity = db
    .prepare(`
      SELECT b.id, b.amount_cents, b.currency, b.status, b.server_timestamp,
             a.id AS auction_id, a.title AS auction_title, a.end_at, a.status AS auction_status,
             biz.name AS business_name
      FROM bids b
      JOIN auctions a ON a.id = b.auction_id
      JOIN businesses biz ON biz.id = b.business_id
      WHERE b.business_id IN (${ph})
      ORDER BY b.server_timestamp DESC
      LIMIT 6
    `)
    .all(...bizIds)

  const activeCampaigns = db
    .prepare(`
      SELECT c.*, s.title AS sponsorship_title, s.location_scope, b.name AS business_name
      FROM campaigns c
      JOIN sponsorships s ON s.id = c.sponsorship_id
      JOIN businesses b ON b.id = c.business_id
      WHERE c.business_id IN (${ph}) AND c.status IN ('requested', 'approved', 'active')
      ORDER BY c.created_at DESC
      LIMIT 6
    `)
    .all(...bizIds)

  const spendingSeries = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS date, SUM(amount_cents) AS amount_cents
      FROM payments
      WHERE business_id IN (${ph}) AND status IN ('succeeded', 'authorized')
      GROUP BY substr(created_at, 1, 10)
      ORDER BY date ASC
      LIMIT 14
    `)
    .all(...bizIds)

  const rankingSeries = db
    .prepare(`
      SELECT substr(recorded_at, 1, 10) AS date,
             MIN(global_rank) AS best_global_rank,
             ROUND(AVG(score_bps) / 100.0, 2) AS avg_score
      FROM organic_rankings
      WHERE business_id IN (${ph})
      GROUP BY substr(recorded_at, 1, 10)
      ORDER BY date ASC
      LIMIT 14
    `)
    .all(...bizIds)

  res.json({
    kpis: {
      totalBusinesses: bizStats.total,
      verifiedBusinesses: bizStats.verified || 0,
      activeSponsoredRankings: activeSponsored.c,
      activeBids: bidStats.active_bids || 0,
      auctionsWon: bidStats.won_bids || 0,
      totalAuctionSpendingCents: spendingRow.total_cents || 0,
      openCampaignOpportunities: openCampaignOpps.c,
      profileImpressions: analyticsCounts.impressions || 0,
      profileClicks: analyticsCounts.clicks || 0,
    },
    spendingSeries,
    rankingSeries,
    recentTransactions,
    recentNotifications,
    recentAuctionActivity,
    activeCampaigns,
    currency: 'USD',
  })
})

// =========================================================================
// B. BUSINESS MANAGEMENT
// =========================================================================
router.get('/businesses', (req, res) => {
  const db = getDb()
  const bizIds = getAccessibleBusinessIds(req.authUser!.id)
  if (bizIds.length === 0) {
    res.json({ businesses: [], total: 0, page: 1, limit: 20 })
    return
  }

  const { page, limit, offset } = getPagination(req.query)
  const q = String(req.query.q || '').trim().toLowerCase()
  const status = String(req.query.status || '').trim()
  const ph = placeholders(bizIds.length)

  const filters: string[] = [`b.id IN (${ph})`]
  const params: any[] = [...bizIds]
  if (q) {
    filters.push('(LOWER(b.name) LIKE ? OR LOWER(b.legal_name) LIKE ?)')
    params.push(`%${q}%`, `%${q}%`)
  }
  if (status) {
    filters.push('b.verification_status = ?')
    params.push(status)
  }

  const where = filters.join(' AND ')
  const total = (db.prepare(`SELECT COUNT(*) as c FROM businesses b WHERE ${where}`).get(...params) as { c: number }).c
  const businesses = db
    .prepare(`
      SELECT b.*, i.name AS industry_name, c.name AS category_name,
             bm.role AS my_role
      FROM businesses b
      JOIN industries i ON i.id = b.industry_id
      LEFT JOIN categories c ON c.id = b.category_id
      LEFT JOIN business_members bm ON bm.business_id = b.id AND bm.user_id = ? AND bm.status = 'active'
      WHERE ${where}
      ORDER BY b.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(req.authUser!.id, ...params, limit, offset)

  res.json({ businesses, total, page, limit })
})

router.post('/businesses', (req, res) => {
  const db = getDb()
  const user = req.authUser!
  const name = String(req.body?.name || '').trim()
  const legalName = String(req.body?.legalName || name).trim()
  const description = String(req.body?.description || '').trim()
  const website = String(req.body?.website || '').trim()
  const countryCode = String(req.body?.countryCode || 'US').trim().toUpperCase().slice(0, 8)
  const industryId = String(req.body?.industryId || '').trim()
  const categoryId = req.body?.categoryId ? String(req.body.categoryId).trim() : null
  const subcategoryId = req.body?.subcategoryId ? String(req.body.subcategoryId).trim() : null
  const specializationId = req.body?.specializationId ? String(req.body.specializationId).trim() : null
  const businessTypeId = req.body?.businessTypeId ? String(req.body.businessTypeId).trim() : null
  const companySize = String(req.body?.companySize || '').trim()
  const foundingYear = req.body?.foundingYear ? Number.parseInt(String(req.body.foundingYear), 10) : null
  const contactEmail = String(req.body?.contactEmail || user.email).trim().toLowerCase()
  const contactPhone = String(req.body?.contactPhone || '').trim()
  const operatingLocations = Array.isArray(req.body?.operatingLocations)
    ? req.body.operatingLocations.map((x: unknown) => String(x).trim().toUpperCase()).filter(Boolean)
    : [countryCode]
  const socialLinks = req.body?.socialLinks && typeof req.body.socialLinks === 'object' ? req.body.socialLinks : {}

  if (name.length < 2 || !industryId || !countryCode) {
    res.status(400).json({ error: 'Business name, country, and industry are required.' })
    return
  }

  const industryExists = db.prepare('SELECT id FROM industries WHERE id = ?').get(industryId)
  if (!industryExists) {
    res.status(400).json({ error: 'Selected industry does not exist.' })
    return
  }

  let logoUrl = ''
  let coverUrl = ''
  try {
    if (req.body?.logoDataUrl) {
      logoUrl = saveBase64Upload({
        dataUrl: String(req.body.logoDataUrl),
        fileName: String(req.body.logoFileName || 'logo.png'),
        folder: 'logos',
      }).relativeUrl
    }
    if (req.body?.coverDataUrl) {
      coverUrl = saveBase64Upload({
        dataUrl: String(req.body.coverDataUrl),
        fileName: String(req.body.coverFileName || 'cover.jpg'),
        folder: 'covers',
      }).relativeUrl
    }
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Image upload failed.' })
    return
  }

  const now = new Date().toISOString()
  const businessId = crypto.randomUUID()
  const slug = `${slugify(name)}-${businessId.slice(0, 6)}`

  runTransaction((tx) => {
    tx.prepare(`
      INSERT INTO businesses (
        id, owner_user_id, name, slug, legal_name, logo_url, cover_url, description, website,
        social_links_json, country_code, operating_locations_json,
        industry_id, category_id, subcategory_id, specialization_id, business_type_id,
        company_size, founding_year, contact_email, contact_phone,
        verification_status, approved_profile, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_submitted', 0, ?, ?)
    `).run(
      businessId,
      user.id,
      name,
      slug,
      legalName,
      logoUrl,
      coverUrl,
      description,
      website,
      JSON.stringify(socialLinks),
      countryCode,
      JSON.stringify(operatingLocations),
      industryId,
      categoryId,
      subcategoryId,
      specializationId,
      businessTypeId,
      companySize,
      Number.isFinite(foundingYear) ? foundingYear : null,
      contactEmail,
      contactPhone,
      now,
      now,
    )

    tx.prepare(`
      INSERT INTO business_members (id, business_id, user_id, invited_email, role, status, invited_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'OWNER', 'active', ?, ?, ?)
    `).run(crypto.randomUUID(), businessId, user.id, user.email, user.id, now, now)

    notifyAdmins(
      {
        eventType: 'business_submitted',
        title: 'New business profile created',
        body: `${name} (${countryCode}) was registered by ${user.fullName}.`,
        entityType: 'business',
        entityId: businessId,
      },
      tx,
    )
  })

  const created = db.prepare('SELECT * FROM businesses WHERE id = ?').get(businessId)
  res.status(201).json({ business: created })
})

router.get('/businesses/:id', (req, res) => {
  const role = userHasBusinessPermission(req.authUser!.id, req.params.id, [
    'OWNER',
    'BUSINESS_ADMIN',
    'MARKETING_MANAGER',
    'FINANCE_MANAGER',
    'VIEWER',
  ])
  if (!role) {
    res.status(403).json({ error: 'You do not have access to this business.' })
    return
  }

  const db = getDb()
  purgeExpiredSoftDeletedAssets(db)
  const business = db
    .prepare(`
      SELECT b.*, i.name AS industry_name, c.name AS category_name,
             s.name AS subcategory_name, sp.name AS specialization_name, bt.name AS business_type_name
      FROM businesses b
      JOIN industries i ON i.id = b.industry_id
      LEFT JOIN categories c ON c.id = b.category_id
      LEFT JOIN subcategories s ON s.id = b.subcategory_id
      LEFT JOIN specializations sp ON sp.id = b.specialization_id
      LEFT JOIN business_types bt ON bt.id = b.business_type_id
      WHERE b.id = ?
    `)
    .get(req.params.id)

  const documents = db
    .prepare('SELECT * FROM business_documents WHERE business_id = ? AND deleted_at IS NULL ORDER BY created_at DESC')
    .all(req.params.id)

  const members = db
    .prepare(`
      SELECT bm.*, u.full_name
      FROM business_members bm
      LEFT JOIN users u ON u.id = bm.user_id
      WHERE bm.business_id = ? AND bm.status != 'removed'
      ORDER BY bm.created_at ASC
    `)
    .all(req.params.id)

  res.json({ business, documents, members, myRole: role })
})

router.patch('/businesses/:id', (req, res) => {
  const role = userHasBusinessPermission(req.authUser!.id, req.params.id, [
    'OWNER',
    'BUSINESS_ADMIN',
    'MARKETING_MANAGER',
  ])
  if (!role) {
    res.status(403).json({ error: 'You do not have permission to edit this business.' })
    return
  }

  const db = getDb()
  const existing = db.prepare('SELECT * FROM businesses WHERE id = ?').get(req.params.id) as
    | Record<string, any>
    | undefined
  if (!existing) {
    res.status(404).json({ error: 'Business not found.' })
    return
  }

  let logoUrl = existing.logo_url as string
  let coverUrl = existing.cover_url as string
  try {
    if (req.body?.logoDataUrl) {
      logoUrl = saveBase64Upload({
        dataUrl: String(req.body.logoDataUrl),
        fileName: String(req.body.logoFileName || 'logo.png'),
        folder: 'logos',
      }).relativeUrl
    }
    if (req.body?.coverDataUrl) {
      coverUrl = saveBase64Upload({
        dataUrl: String(req.body.coverDataUrl),
        fileName: String(req.body.coverFileName || 'cover.jpg'),
        folder: 'covers',
      }).relativeUrl
    }
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Image upload failed.' })
    return
  }

  const now = new Date().toISOString()
  const name = req.body?.name ? String(req.body.name).trim() : existing.name
  const legalName = req.body?.legalName !== undefined ? String(req.body.legalName).trim() : existing.legal_name
  const description = req.body?.description !== undefined ? String(req.body.description).trim() : existing.description
  const website = req.body?.website !== undefined ? String(req.body.website).trim() : existing.website
  const countryCode = req.body?.countryCode
    ? String(req.body.countryCode).trim().toUpperCase().slice(0, 8)
    : existing.country_code
  const industryId = req.body?.industryId ? String(req.body.industryId).trim() : existing.industry_id
  const categoryId = req.body?.categoryId !== undefined ? (req.body.categoryId || null) : existing.category_id
  const subcategoryId = req.body?.subcategoryId !== undefined ? (req.body.subcategoryId || null) : existing.subcategory_id
  const specializationId =
    req.body?.specializationId !== undefined ? (req.body.specializationId || null) : existing.specialization_id
  const businessTypeId =
    req.body?.businessTypeId !== undefined ? (req.body.businessTypeId || null) : existing.business_type_id
  const companySize = req.body?.companySize !== undefined ? String(req.body.companySize).trim() : existing.company_size
  const foundingYear =
    req.body?.foundingYear !== undefined
      ? Number.parseInt(String(req.body.foundingYear), 10) || null
      : existing.founding_year
  const contactEmail =
    req.body?.contactEmail !== undefined ? String(req.body.contactEmail).trim().toLowerCase() : existing.contact_email
  const contactPhone = req.body?.contactPhone !== undefined ? String(req.body.contactPhone).trim() : existing.contact_phone
  const socialLinksJson =
    req.body?.socialLinks && typeof req.body.socialLinks === 'object'
      ? JSON.stringify(req.body.socialLinks)
      : existing.social_links_json
  const operatingLocationsJson = Array.isArray(req.body?.operatingLocations)
    ? JSON.stringify(req.body.operatingLocations.map((x: unknown) => String(x).trim().toUpperCase()).filter(Boolean))
    : existing.operating_locations_json

  db.prepare(`
    UPDATE businesses SET
      name = ?, legal_name = ?, logo_url = ?, cover_url = ?, description = ?, website = ?,
      social_links_json = ?, country_code = ?, operating_locations_json = ?,
      industry_id = ?, category_id = ?, subcategory_id = ?, specialization_id = ?, business_type_id = ?,
      company_size = ?, founding_year = ?, contact_email = ?, contact_phone = ?, updated_at = ?
    WHERE id = ?
  `).run(
    name,
    legalName,
    logoUrl,
    coverUrl,
    description,
    website,
    socialLinksJson,
    countryCode,
    operatingLocationsJson,
    industryId,
    categoryId,
    subcategoryId,
    specializationId,
    businessTypeId,
    companySize,
    foundingYear,
    contactEmail,
    contactPhone,
    now,
    req.params.id,
  )

  const updated = db.prepare('SELECT * FROM businesses WHERE id = ?').get(req.params.id)
  res.json({ business: updated })
})

router.post('/businesses/:id/documents', (req, res) => {
  const role = userHasBusinessPermission(req.authUser!.id, req.params.id, ['OWNER', 'BUSINESS_ADMIN'])
  if (!role) {
    res.status(403).json({ error: 'Only Owner or Business Admin can upload verification documents.' })
    return
  }

  const documentType = String(req.body?.documentType || 'Corporate Registration Certificate').trim()
  const fileName = String(req.body?.fileName || 'document.pdf').trim()
  const dataUrl = String(req.body?.dataUrl || '')

  let saved: { relativeUrl: string; mimeType: string; fileSize: number; safeFileName: string }
  try {
    saved = saveBase64Upload({
      dataUrl,
      fileName,
      folder: 'documents',
      allowPdf: true,
    })
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Document upload failed.' })
    return
  }

  const docId = crypto.randomUUID()
  const now = new Date().toISOString()
  getDb()
    .prepare(`
      INSERT INTO business_documents (
        id, business_id, uploaded_by, document_type, file_name, mime_type, file_size, storage_path, review_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `)
    .run(docId, req.params.id, req.authUser!.id, documentType, saved.safeFileName, saved.mimeType, saved.fileSize, saved.relativeUrl, now)

  const doc = getDb().prepare('SELECT * FROM business_documents WHERE id = ?').get(docId)
  res.status(201).json({ document: doc })
})

router.post(
  '/businesses/:id/documents/upload',
  express.raw({
    type: ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'application/octet-stream'],
    limit: '10mb',
  }),
  (req, res) => {
    const businessId = String(req.params.id || '')
    const role = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN'])
    if (!role) {
      res.status(403).json({ error: 'Only Owner or Business Admin can upload verification documents.' })
      return
    }

    const db = getDb()
    const business = db.prepare('SELECT id, verification_status FROM businesses WHERE id = ?').get(businessId) as
      | { id: string; verification_status: string }
      | undefined
    if (!business) {
      res.status(404).json({ error: 'Business profile not found.' })
      return
    }
    if (business.verification_status === 'suspended') {
      res.status(403).json({ error: 'Suspended businesses cannot upload verification documents.' })
      return
    }

    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    const rawDocType = String(req.header('x-document-type') || req.query.documentType || 'Company Registration Certificate')
    const rawFileName = String(req.header('x-file-name') || req.query.fileName || 'certificate.pdf')
    let documentType = 'Company Registration Certificate'
    let fileName = 'certificate.pdf'
    try {
      documentType = decodeURIComponent(rawDocType).trim().slice(0, 120) || 'Company Registration Certificate'
      fileName = decodeURIComponent(rawFileName).trim() || 'certificate.pdf'
    } catch {
      documentType = rawDocType.trim().slice(0, 120) || 'Company Registration Certificate'
      fileName = rawFileName.trim() || 'certificate.pdf'
    }

    let saved: { relativeUrl: string; mimeType: string; fileSize: number; safeFileName: string }
    try {
      saved = saveBinaryUpload({
        buffer,
        fileName,
        declaredMime: req.header('content-type') || undefined,
        folder: 'documents',
        maxBytes: 10 * 1024 * 1024,
      })
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Certificate upload failed.' })
      return
    }

    const docId = crypto.randomUUID()
    const now = new Date().toISOString()
    db.prepare(`
      INSERT INTO business_documents (
        id, business_id, uploaded_by, document_type, file_name, mime_type, file_size, storage_path, review_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(docId, businessId, req.authUser!.id, documentType, saved.safeFileName, saved.mimeType, saved.fileSize, saved.relativeUrl, now)

    const doc = db.prepare('SELECT * FROM business_documents WHERE id = ?').get(docId)
    res.status(201).json({ document: doc })
  },
)

router.delete('/businesses/:id/documents/:docId', (req, res) => {
  const businessId = String(req.params.id || '')
  const docId = String(req.params.docId || '')
  const permanent = String(req.query.permanent || 'false').toLowerCase() === 'true'
  const role = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN'])
  if (!role) {
    res.status(403).json({ error: 'Only Owner or Business Admin can remove verification documents.' })
    return
  }

  const db = getDb()
  purgeExpiredSoftDeletedAssets(db)
  const doc = db
    .prepare('SELECT id, business_id, storage_path, review_status, deleted_at FROM business_documents WHERE id = ? AND business_id = ?')
    .get(docId, businessId) as
    | { id: string; business_id: string; storage_path: string; review_status: string; deleted_at: string | null }
    | undefined

  if (!doc) {
    res.status(404).json({ error: 'Verification document not found.' })
    return
  }
  if (doc.review_status === 'approved') {
    res.status(409).json({ error: 'Approved verification records cannot be deleted directly.' })
    return
  }

  if (permanent) {
    db.prepare('DELETE FROM business_documents WHERE id = ?').run(doc.id)
    unlinkUploadIfPresent(doc.storage_path, 'documents')
    res.json({ ok: true, permanent: true, deletedId: doc.id })
    return
  }

  const now = new Date()
  const nowIso = now.toISOString()
  const expiresAt = new Date(now.getTime() + DOCUMENT_RECOVERY_TTL_MS).toISOString()

  db.prepare(`
    UPDATE business_documents
    SET deleted_at = COALESCE(deleted_at, ?), delete_expires_at = ?
    WHERE id = ?
  `).run(nowIso, expiresAt, doc.id)

  res.json({
    ok: true,
    softDeleted: true,
    deletedId: doc.id,
    deletedAt: doc.deleted_at || nowIso,
    expiresAt,
  })
})

router.post('/businesses/:id/documents/:docId/restore', (req, res) => {
  const businessId = String(req.params.id || '')
  const docId = String(req.params.docId || '')
  const role = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN'])
  if (!role) {
    res.status(403).json({ error: 'Only Owner or Business Admin can restore verification documents.' })
    return
  }

  const db = getDb()
  purgeExpiredSoftDeletedAssets(db)

  const doc = db
    .prepare('SELECT * FROM business_documents WHERE id = ? AND business_id = ?')
    .get(docId, businessId) as Record<string, any> | undefined

  if (!doc) {
    res.status(404).json({ error: 'Deleted document recovery window expired or document was not found.' })
    return
  }

  if (doc.storage_path?.startsWith('/uploads/documents/')) {
    const diskPath = resolveUploadDiskPath(doc.storage_path, 'documents')
    if (!diskPath || !fs.existsSync(diskPath)) {
      res.status(410).json({ error: 'Original uploaded document file is no longer available on storage.' })
      return
    }
  }

  db.prepare('UPDATE business_documents SET deleted_at = NULL, delete_expires_at = NULL WHERE id = ?').run(doc.id)
  const restored = db.prepare('SELECT * FROM business_documents WHERE id = ?').get(doc.id)
  res.json({ ok: true, document: restored })
})

router.post(
  '/businesses/:id/media/:kind/upload',
  express.raw({
    type: ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/octet-stream'],
    limit: '8mb',
  }),
  (req, res) => {
    const businessId = String(req.params.id || '')
    const kind = String(req.params.kind || '').toLowerCase()
    if (kind !== 'logo' && kind !== 'cover') {
      res.status(400).json({ error: 'Media kind must be logo or cover.' })
      return
    }

    const role = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN'])
    if (!role) {
      res.status(403).json({ error: 'Only Owner or Business Admin can upload brand assets.' })
      return
    }

    const db = getDb()
    const business = db.prepare('SELECT id, verification_status FROM businesses WHERE id = ?').get(businessId) as
      | { id: string; verification_status: string }
      | undefined
    if (!business) {
      res.status(404).json({ error: 'Business profile not found.' })
      return
    }
    if (business.verification_status === 'suspended') {
      res.status(403).json({ error: 'Suspended businesses cannot modify brand media.' })
      return
    }

    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    const rawFileName = String(req.header('x-file-name') || req.query.fileName || `${kind}.png`)
    let fileName = `${kind}.png`
    try {
      fileName = decodeURIComponent(rawFileName).trim() || `${kind}.png`
    } catch {
      fileName = rawFileName.trim() || `${kind}.png`
    }

    const folder = kind === 'logo' ? 'logos' : 'covers'
    let saved: { relativeUrl: string; mimeType: string; fileSize: number; safeFileName: string }
    try {
      saved = saveBinaryUpload({
        buffer,
        fileName,
        declaredMime: req.header('content-type') || undefined,
        folder,
        allowPdf: false,
        maxBytes: 8 * 1024 * 1024,
      })
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Image upload failed.' })
      return
    }

    const applyImmediately = String(req.query.apply || 'false').toLowerCase() === 'true'
    if (applyImmediately) {
      const col = kind === 'logo' ? 'logo_url' : 'cover_url'
      db.prepare(`UPDATE businesses SET ${col} = ?, updated_at = ? WHERE id = ?`).run(
        saved.relativeUrl,
        new Date().toISOString(),
        businessId,
      )
    }

    res.status(201).json({
      media: {
        kind,
        url: saved.relativeUrl,
        file_name: saved.safeFileName,
        mime_type: saved.mimeType,
        file_size: saved.fileSize,
        committed: applyImmediately,
      },
    })
  },
)

router.post('/businesses/:id/media/:kind/commit', (req, res) => {
  const businessId = String(req.params.id || '')
  const kind = String(req.params.kind || '').toLowerCase()
  if (kind !== 'logo' && kind !== 'cover') {
    res.status(400).json({ error: 'Media kind must be logo or cover.' })
    return
  }

  const role = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN'])
  if (!role) {
    res.status(403).json({ error: 'Only Owner or Business Admin can update brand assets.' })
    return
  }

  const fileUrl = String(req.body?.fileUrl || '').trim()
  const expectedPrefix = kind === 'logo' ? '/uploads/logos/' : '/uploads/covers/'
  if (!fileUrl.startsWith(expectedPrefix) || fileUrl.includes('..')) {
    res.status(400).json({ error: 'Valid staged upload path is required.' })
    return
  }

  const folder = kind === 'logo' ? 'logos' : 'covers'
  const diskPath = path.join(env.uploadDir, folder, path.basename(fileUrl))
  if (!fs.existsSync(diskPath)) {
    res.status(404).json({ error: 'Uploaded media file was not found on server.' })
    return
  }

  const db = getDb()
  const col = kind === 'logo' ? 'logo_url' : 'cover_url'
  const prevRow = db.prepare(`SELECT ${col} AS oldUrl FROM businesses WHERE id = ?`).get(businessId) as
    | { oldUrl?: string }
    | undefined

  db.prepare(`UPDATE businesses SET ${col} = ?, updated_at = ? WHERE id = ?`).run(
    fileUrl,
    new Date().toISOString(),
    businessId,
  )

  if (prevRow?.oldUrl && prevRow.oldUrl !== fileUrl && prevRow.oldUrl.startsWith(expectedPrefix)) {
    const oldDiskPath = path.join(env.uploadDir, folder, path.basename(prevRow.oldUrl))
    try {
      if (fs.existsSync(oldDiskPath)) fs.unlinkSync(oldDiskPath)
    } catch {
      // Ignore stale asset cleanup failure.
    }
  }

  const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(businessId)
  res.json({ business, committedUrl: fileUrl })
})

router.delete('/businesses/:id/media/:kind', (req, res) => {
  const businessId = String(req.params.id || '')
  const kind = String(req.params.kind || '').toLowerCase()
  if (kind !== 'logo' && kind !== 'cover') {
    res.status(400).json({ error: 'Media kind must be logo or cover.' })
    return
  }

  const role = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN'])
  if (!role) {
    res.status(403).json({ error: 'Only Owner or Business Admin can remove brand assets.' })
    return
  }

  const stagedUrl = String(req.query.stagedUrl || '').trim()
  const folder = kind === 'logo' ? 'logos' : 'covers'
  const expectedPrefix = `/uploads/${folder}/`

  if (stagedUrl && stagedUrl.startsWith(expectedPrefix) && !stagedUrl.includes('..')) {
    const stagedDisk = path.join(env.uploadDir, folder, path.basename(stagedUrl))
    try {
      if (fs.existsSync(stagedDisk)) fs.unlinkSync(stagedDisk)
    } catch {
      // Ignore draft cleanup failure.
    }
    res.json({ ok: true })
    return
  }

  const db = getDb()
  purgeExpiredSoftDeletedAssets(db)
  const col = kind === 'logo' ? 'logo_url' : 'cover_url'
  const permanent = String(req.query.permanent || 'false').toLowerCase() === 'true'
  const existing = db.prepare(`SELECT ${col} AS url FROM businesses WHERE id = ?`).get(businessId) as
    | { url?: string }
    | undefined
  const previousDeleted = db
    .prepare('SELECT id, url FROM soft_deleted_media WHERE business_id = ? AND kind = ?')
    .get(businessId, kind) as { id: string; url: string } | undefined

  if (permanent) {
    db.prepare(`UPDATE businesses SET ${col} = '', updated_at = ? WHERE id = ?`).run(
      new Date().toISOString(),
      businessId,
    )
    db.prepare('DELETE FROM soft_deleted_media WHERE business_id = ? AND kind = ?').run(businessId, kind)
    if (existing?.url) unlinkUploadIfPresent(existing.url, folder)
    if (previousDeleted?.url && previousDeleted.url !== existing?.url) {
      unlinkUploadIfPresent(previousDeleted.url, folder)
    }
    res.json({ ok: true, permanent: true })
    return
  }

  const now = new Date()
  const nowIso = now.toISOString()
  const expiresAt = new Date(now.getTime() + DOCUMENT_RECOVERY_TTL_MS).toISOString()

  if (existing?.url) {
    if (previousDeleted?.url && previousDeleted.url !== existing.url) {
      unlinkUploadIfPresent(previousDeleted.url, folder)
    }
    db.prepare(`
      INSERT INTO soft_deleted_media (id, business_id, kind, url, deleted_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(business_id, kind) DO UPDATE SET
        url = excluded.url,
        deleted_at = excluded.deleted_at,
        expires_at = excluded.expires_at
    `).run(crypto.randomUUID(), businessId, kind, existing.url, nowIso, expiresAt)
  }

  db.prepare(`UPDATE businesses SET ${col} = '', updated_at = ? WHERE id = ?`).run(nowIso, businessId)

  res.json({ ok: true, softDeleted: true, deletedAt: nowIso, expiresAt })
})

router.post('/businesses/:id/media/:kind/restore', (req, res) => {
  const businessId = String(req.params.id || '')
  const kind = String(req.params.kind || '').toLowerCase()
  if (kind !== 'logo' && kind !== 'cover') {
    res.status(400).json({ error: 'Media kind must be logo or cover.' })
    return
  }

  const role = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN'])
  if (!role) {
    res.status(403).json({ error: 'Only Owner or Business Admin can restore brand assets.' })
    return
  }

  const db = getDb()
  purgeExpiredSoftDeletedAssets(db)

  const entry = db
    .prepare('SELECT id, url FROM soft_deleted_media WHERE business_id = ? AND kind = ?')
    .get(businessId, kind) as { id: string; url: string } | undefined

  if (!entry) {
    res.status(404).json({ error: 'Deleted brand asset recovery window expired or record was not found.' })
    return
  }

  const folder = kind === 'logo' ? 'logos' : 'covers'
  if (entry.url.startsWith(`/uploads/${folder}/`)) {
    const diskPath = resolveUploadDiskPath(entry.url, folder)
    if (!diskPath || !fs.existsSync(diskPath)) {
      res.status(410).json({ error: 'Original uploaded brand asset is no longer available on storage.' })
      return
    }
  }

  const col = kind === 'logo' ? 'logo_url' : 'cover_url'
  db.prepare(`UPDATE businesses SET ${col} = ?, updated_at = ? WHERE id = ?`).run(
    entry.url,
    new Date().toISOString(),
    businessId,
  )
  db.prepare('DELETE FROM soft_deleted_media WHERE id = ?').run(entry.id)

  const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(businessId)
  res.json({ ok: true, committedUrl: entry.url, business })
})

router.post('/businesses/:id/submit-verification', (req, res) => {
  const role = userHasBusinessPermission(req.authUser!.id, req.params.id, ['OWNER', 'BUSINESS_ADMIN'])
  if (!role) {
    res.status(403).json({ error: 'Only Owner or Business Admin can submit verification.' })
    return
  }

  const db = getDb()
  const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(req.params.id) as
    | Record<string, any>
    | undefined
  if (!business) {
    res.status(404).json({ error: 'Business not found.' })
    return
  }
  if (business.verification_status === 'suspended') {
    res.status(403).json({ error: 'Suspended businesses cannot resubmit verification directly.' })
    return
  }

  const now = new Date().toISOString()
  runTransaction((tx) => {
    tx.prepare("UPDATE businesses SET verification_status = 'pending', updated_at = ? WHERE id = ?").run(
      now,
      req.params.id,
    )
    notifyAdmins(
      {
        eventType: 'verification_pending',
        title: 'Verification pending review',
        body: `${business.name} (${business.country_code}) submitted corporate verification for review.`,
        entityType: 'business',
        entityId: business.id,
      },
      tx,
    )
  })

  res.json({ business: db.prepare('SELECT * FROM businesses WHERE id = ?').get(req.params.id) })
})

// =========================================================================
// C. MY RANKINGS
// =========================================================================
router.get('/rankings', async (req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()
  const bizIds = getAccessibleBusinessIds(req.authUser!.id)
  if (bizIds.length === 0) {
    res.json({ organicRankings: [], sponsoredPlacements: [], rankingHistory: [] })
    return
  }
  const ph = placeholders(bizIds.length)

  const organicRankings = db
    .prepare(`
      SELECT o.*, b.name AS business_name, b.country_code, i.name AS industry_name, c.name AS category_name
      FROM organic_rankings o
      JOIN businesses b ON b.id = o.business_id
      JOIN industries i ON i.id = o.industry_id
      LEFT JOIN categories c ON c.id = o.category_id
      WHERE o.business_id IN (${ph})
      ORDER BY o.recorded_at DESC
    `)
    .all(...bizIds)

  const sponsoredPlacements = db
    .prepare(`
      SELECT sp.*, b.name AS business_name, i.name AS industry_name, c.name AS category_name
      FROM sponsored_placements sp
      JOIN businesses b ON b.id = sp.business_id
      LEFT JOIN industries i ON i.id = sp.industry_id
      LEFT JOIN categories c ON c.id = sp.category_id
      WHERE sp.business_id IN (${ph})
      ORDER BY sp.created_at DESC
    `)
    .all(...bizIds)

  res.json({
    organicRankings,
    sponsoredPlacements,
    rankingHistory: organicRankings,
  })
})

// =========================================================================
// D. PAY-TO-RANK AUCTION MARKETPLACE & BIDDING
// =========================================================================
router.get('/auctions', async (req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()
  const { page, limit, offset } = getPagination(req.query)
  const q = String(req.query.q || '').trim().toLowerCase()
  const status = String(req.query.status || '').trim()
  const industryId = String(req.query.industryId || '').trim()
  const country = String(req.query.country || '').trim().toUpperCase()

  const filters: string[] = ["a.visibility != 'hidden'"]
  const params: any[] = []
  if (q) {
    filters.push('(LOWER(a.title) LIKE ? OR LOWER(a.placement_label) LIKE ?)')
    params.push(`%${q}%`, `%${q}%`)
  }
  if (status) {
    filters.push('a.status = ?')
    params.push(status)
  }
  if (industryId) {
    filters.push('a.industry_id = ?')
    params.push(industryId)
  }
  if (country) {
    filters.push('a.country_code = ?')
    params.push(country)
  }

  const where = filters.join(' AND ')
  const total = (db.prepare(`SELECT COUNT(*) as c FROM auctions a WHERE ${where}`).get(...params) as { c: number }).c

  const auctions = db
    .prepare(`
      SELECT a.*,
             i.name AS industry_name,
             c.name AS category_name,
             wb.name AS winner_business_name,
             (SELECT COUNT(DISTINCT business_id) FROM bids WHERE auction_id = a.id) AS participants_count,
             (SELECT COUNT(*) FROM bids WHERE auction_id = a.id) AS total_bids_count
      FROM auctions a
      LEFT JOIN industries i ON i.id = a.industry_id
      LEFT JOIN categories c ON c.id = a.category_id
      LEFT JOIN businesses wb ON wb.id = a.winner_business_id
      WHERE ${where}
      ORDER BY CASE a.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, a.end_at ASC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as Array<Record<string, any>>

  const enriched = auctions.map((a) => ({
    ...a,
    min_next_bid_cents:
      Number(a.current_highest_bid_cents) > 0
        ? Number(a.current_highest_bid_cents) + Number(a.min_increment_cents)
        : Number(a.starting_bid_cents),
  }))

  res.json({ auctions: enriched, total, page, limit, serverTime: new Date().toISOString() })
})

router.get('/auctions/:id', async (req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()
  const auction = db
    .prepare(`
      SELECT a.*, i.name AS industry_name, c.name AS category_name, wb.name AS winner_business_name,
             (SELECT COUNT(DISTINCT business_id) FROM bids WHERE auction_id = a.id) AS participants_count
      FROM auctions a
      LEFT JOIN industries i ON i.id = a.industry_id
      LEFT JOIN categories c ON c.id = a.category_id
      LEFT JOIN businesses wb ON wb.id = a.winner_business_id
      WHERE a.id = ?
    `)
    .get(req.params.id) as Record<string, any> | undefined

  if (!auction) {
    res.status(404).json({ error: 'Auction not found.' })
    return
  }

  const bidHistory = db
    .prepare(`
      SELECT b.id, b.business_id, b.amount_cents, b.currency, b.status, b.validity,
             b.payment_authorization_status, b.server_timestamp, biz.name AS business_name, biz.country_code
      FROM bids b
      JOIN businesses biz ON biz.id = b.business_id
      WHERE b.auction_id = ?
      ORDER BY b.amount_cents DESC, b.server_timestamp ASC
      LIMIT 50
    `)
    .all(req.params.id)

  const result = db.prepare('SELECT * FROM auction_results WHERE auction_id = ?').get(req.params.id)
  const globalRequireVerified = getPlatformSetting<boolean>('auction_require_verified', true, db)

  const myBusinesses = getAccessibleBusinessIds(req.authUser!.id)
  let eligibleBusinesses: any[] = []
  if (myBusinesses.length > 0) {
    const ph = placeholders(myBusinesses.length)
    eligibleBusinesses = db
      .prepare(`SELECT id, name, country_code, verification_status FROM businesses WHERE id IN (${ph})`)
      .all(...myBusinesses)
  }

  res.json({
    auction: {
      ...auction,
      require_verified: Boolean(auction.require_verified) && globalRequireVerified,
      min_next_bid_cents:
        Number(auction.current_highest_bid_cents) > 0
          ? Number(auction.current_highest_bid_cents) + Number(auction.min_increment_cents)
          : Number(auction.starting_bid_cents),
    },
    bidHistory,
    result,
    eligibleBusinesses,
    serverTime: new Date().toISOString(),
  })
})

router.post('/auctions/:id/bids', bidLimiter, async (req, res) => {
  const businessId = String(req.body?.businessId || '').trim()
  const amountCents = Number(req.body?.amountCents)
  const idempotencyKey = String(req.body?.idempotencyKey || crypto.randomUUID()).trim()
  const paymentMethodId = req.body?.paymentMethodId ? String(req.body.paymentMethodId).trim() : undefined

  if (!businessId) {
    res.status(400).json({ error: 'businessId is required.' })
    return
  }

  const role = userHasBusinessPermission(req.authUser!.id, businessId, [
    'OWNER',
    'BUSINESS_ADMIN',
    'MARKETING_MANAGER',
  ])
  if (!role) {
    res.status(403).json({ error: 'You do not have bidding permission for this business.' })
    return
  }

  try {
    const outcome = await placeBidAtomic({
      auctionId: String(req.params.id),
      businessId,
      userId: req.authUser!.id,
      amountCents,
      idempotencyKey,
      paymentMethodId,
    })
    res.status(outcome.duplicate ? 200 : 201).json(outcome)
  } catch (err: any) {
    res.status(err.statusCode || 400).json({ error: err.message || 'Unable to submit bid.' })
  }
})

// =========================================================================
// E. MY BIDS
// =========================================================================
router.get('/bids', async (req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()
  const bizIds = getAccessibleBusinessIds(req.authUser!.id)
  if (bizIds.length === 0) {
    res.json({ bids: [], total: 0, page: 1, limit: 20 })
    return
  }
  const ph = placeholders(bizIds.length)
  const { page, limit, offset } = getPagination(req.query)
  const status = String(req.query.status || '').trim()

  const filters = [`b.business_id IN (${ph})`]
  const params: any[] = [...bizIds]
  if (status) {
    filters.push('b.status = ?')
    params.push(status)
  }

  const where = filters.join(' AND ')
  const total = (db.prepare(`SELECT COUNT(*) as c FROM bids b WHERE ${where}`).get(...params) as { c: number }).c
  const bids = db
    .prepare(`
      SELECT b.*, a.title AS auction_name, a.current_highest_bid_cents, a.end_at AS auction_end_date,
             a.status AS auction_status, a.currency AS auction_currency, biz.name AS business_name
      FROM bids b
      JOIN auctions a ON a.id = b.auction_id
      JOIN businesses biz ON biz.id = b.business_id
      WHERE ${where}
      ORDER BY b.server_timestamp DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset)

  res.json({ bids, total, page, limit })
})

// =========================================================================
// F. SPONSORSHIPS & CAMPAIGNS
// =========================================================================
router.get('/sponsorships', (req, res) => {
  const db = getDb()
  const scope = String(req.query.scope || '').trim()
  const filters = ["s.status != 'closed'"]
  const params: any[] = []
  if (scope) {
    filters.push('s.location_scope = ?')
    params.push(scope)
  }
  const sponsorships = db
    .prepare(`
      SELECT s.*, i.name AS industry_name, c.name AS category_name,
             (SELECT COUNT(*) FROM campaigns cm WHERE cm.sponsorship_id = s.id AND cm.status IN ('approved', 'active')) AS occupied_slots
      FROM sponsorships s
      LEFT JOIN industries i ON i.id = s.industry_id
      LEFT JOIN categories c ON c.id = s.category_id
      WHERE ${filters.join(' AND ')}
      ORDER BY s.created_at DESC
    `)
    .all(...params)

  res.json({ sponsorships })
})

router.get('/campaigns', (req, res) => {
  const db = getDb()
  const bizIds = getAccessibleBusinessIds(req.authUser!.id)
  if (bizIds.length === 0) {
    res.json({ campaigns: [] })
    return
  }
  const ph = placeholders(bizIds.length)
  const campaigns = db
    .prepare(`
      SELECT c.*, s.title AS sponsorship_title, s.location_scope, s.duration_days, b.name AS business_name
      FROM campaigns c
      JOIN sponsorships s ON s.id = c.sponsorship_id
      JOIN businesses b ON b.id = c.business_id
      WHERE c.business_id IN (${ph})
      ORDER BY c.created_at DESC
    `)
    .all(...bizIds)

  res.json({ campaigns })
})

router.post('/campaigns', (req, res) => {
  const sponsorshipId = String(req.body?.sponsorshipId || '').trim()
  const businessId = String(req.body?.businessId || '').trim()
  const title = String(req.body?.title || '').trim()

  if (!sponsorshipId || !businessId) {
    res.status(400).json({ error: 'sponsorshipId and businessId are required.' })
    return
  }

  const role = userHasBusinessPermission(req.authUser!.id, businessId, [
    'OWNER',
    'BUSINESS_ADMIN',
    'MARKETING_MANAGER',
  ])
  if (!role) {
    res.status(403).json({ error: 'You do not have permission to request campaigns for this business.' })
    return
  }

  const db = getDb()
  const sponsorship = db.prepare('SELECT * FROM sponsorships WHERE id = ?').get(sponsorshipId) as
    | Record<string, any>
    | undefined
  if (!sponsorship || sponsorship.status !== 'open') {
    res.status(404).json({ error: 'Sponsorship package is not open for requests.' })
    return
  }

  const business = db.prepare('SELECT id, name, verification_status FROM businesses WHERE id = ?').get(businessId) as
    | Record<string, any>
    | undefined
  if (!business || business.verification_status === 'suspended') {
    res.status(403).json({ error: 'Business is ineligible to request sponsorships.' })
    return
  }

  const campaignId = crypto.randomUUID()
  const now = new Date().toISOString()

  runTransaction((tx) => {
    tx.prepare(`
      INSERT INTO campaigns (
        id, sponsorship_id, business_id, requested_by_user_id, title, status,
        budget_cents, currency, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'requested', ?, ?, ?, ?)
    `).run(
      campaignId,
      sponsorshipId,
      businessId,
      req.authUser!.id,
      title || `${business.name} — ${sponsorship.title}`,
      sponsorship.price_cents,
      sponsorship.currency,
      now,
      now,
    )

    notifyAdmins(
      {
        eventType: 'sponsorship_requested',
        title: 'New sponsorship request',
        body: `${business.name} requested sponsorship "${sponsorship.title}".`,
        entityType: 'campaign',
        entityId: campaignId,
      },
      tx,
    )
  })

  res.status(201).json({ campaign: db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId) })
})

// =========================================================================
// G. PAYMENTS, PAYMENT METHODS, REFUNDS & INVOICES
// =========================================================================
router.get('/payments', (req, res) => {
  const db = getDb()
  const bizIds = getAccessibleBusinessIds(req.authUser!.id)
  const paymentMethods = db
    .prepare('SELECT * FROM payment_methods WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
    .all(req.authUser!.id)

  if (bizIds.length === 0) {
    res.json({
      payments: [],
      refunds: [],
      paymentMethods,
      integration: getPaymentIntegrationStatus(),
    })
    return
  }

  const ph = placeholders(bizIds.length)
  const payments = db
    .prepare(`
      SELECT p.*, b.name AS business_name
      FROM payments p
      JOIN businesses b ON b.id = p.business_id
      WHERE p.business_id IN (${ph})
      ORDER BY p.created_at DESC
    `)
    .all(...bizIds)

  const refunds = db
    .prepare(`
      SELECT r.*, p.source_type, p.amount_cents AS payment_amount_cents, b.name AS business_name
      FROM refunds r
      JOIN payments p ON p.id = r.payment_id
      JOIN businesses b ON b.id = p.business_id
      WHERE p.business_id IN (${ph})
      ORDER BY r.created_at DESC
    `)
    .all(...bizIds)

  res.json({
    payments,
    refunds,
    paymentMethods,
    integration: getPaymentIntegrationStatus(),
  })
})

router.post('/payment-methods', (req, res) => {
  const brand = String(req.body?.brand || 'Visa').trim()
  const last4 = String(req.body?.last4 || '').replace(/\D/g, '').slice(-4)
  const expMonth = Number.parseInt(String(req.body?.expMonth || '12'), 10)
  const expYear = Number.parseInt(String(req.body?.expYear || '2029'), 10)
  const businessId = req.body?.businessId ? String(req.body.businessId).trim() : null

  if (last4.length !== 4 || expMonth < 1 || expMonth > 12 || expYear < 2025) {
    res.status(400).json({ error: 'Valid card last4 digits and future expiration date are required.' })
    return
  }

  if (businessId) {
    const role = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN', 'FINANCE_MANAGER'])
    if (!role) {
      res.status(403).json({ error: 'Insufficient permission for this business.' })
      return
    }
  }

  const db = getDb()
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const { activeProvider } = getPaymentIntegrationStatus()

  runTransaction((tx) => {
    tx.prepare('UPDATE payment_methods SET is_default = 0 WHERE user_id = ?').run(req.authUser!.id)
    tx.prepare(`
      INSERT INTO payment_methods (
        id, user_id, business_id, provider, brand, last4, exp_month, exp_year, provider_method_id, is_default, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      id,
      req.authUser!.id,
      businessId,
      activeProvider,
      brand,
      last4,
      expMonth,
      expYear,
      `${activeProvider}_pm_${crypto.randomUUID().slice(0, 12)}`,
      now,
    )
  })

  res.status(201).json({ paymentMethod: db.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id) })
})

router.delete('/payment-methods/:id', (req, res) => {
  const db = getDb()
  const deleted = db
    .prepare('DELETE FROM payment_methods WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.authUser!.id)
  if (deleted.changes === 0) {
    res.status(404).json({ error: 'Payment method not found.' })
    return
  }
  res.json({ ok: true })
})

router.post('/refunds', (req, res) => {
  const paymentId = String(req.body?.paymentId || '').trim()
  const reason = String(req.body?.reason || '').trim()

  if (!paymentId || reason.length < 5) {
    res.status(400).json({ error: 'paymentId and a refund reason (min 5 chars) are required.' })
    return
  }

  const db = getDb()
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId) as
    | Record<string, any>
    | undefined
  if (!payment) {
    res.status(404).json({ error: 'Payment not found.' })
    return
  }

  const role = userHasBusinessPermission(req.authUser!.id, payment.business_id, ['OWNER', 'BUSINESS_ADMIN', 'FINANCE_MANAGER'])
  if (!role) {
    res.status(403).json({ error: 'You cannot request a refund for this payment.' })
    return
  }
  if (payment.status !== 'succeeded') {
    res.status(400).json({ error: 'Only settled succeeded payments can be refunded.' })
    return
  }

  const existingRefund = db
    .prepare("SELECT id FROM refunds WHERE payment_id = ? AND status IN ('requested', 'approved', 'processed')")
    .get(paymentId)
  if (existingRefund) {
    res.status(409).json({ error: 'A refund request already exists for this payment.' })
    return
  }

  const refundId = crypto.randomUUID()
  const now = new Date().toISOString()
  runTransaction((tx) => {
    tx.prepare(`
      INSERT INTO refunds (id, payment_id, requested_by_user_id, amount_cents, currency, reason, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'requested', ?)
    `).run(refundId, paymentId, req.authUser!.id, payment.amount_cents, payment.currency, reason, now)

    notifyAdmins(
      {
        eventType: 'refund_requested',
        title: 'New refund request submitted',
        body: `Refund requested for ${(Number(payment.amount_cents) / 100).toFixed(2)} ${payment.currency}: ${reason}`,
        entityType: 'refund',
        entityId: refundId,
      },
      tx,
    )
  })

  res.status(201).json({ refund: db.prepare('SELECT * FROM refunds WHERE id = ?').get(refundId) })
})

router.get('/invoices', (req, res) => {
  const db = getDb()
  const bizIds = getAccessibleBusinessIds(req.authUser!.id)
  if (bizIds.length === 0) {
    res.json({ invoices: [] })
    return
  }
  const ph = placeholders(bizIds.length)
  const invoices = db
    .prepare(`
      SELECT inv.*, b.name AS business_name, b.legal_name, b.country_code, p.provider, p.payment_method_last4
      FROM invoices inv
      JOIN businesses b ON b.id = inv.business_id
      JOIN payments p ON p.id = inv.payment_id
      WHERE inv.business_id IN (${ph})
      ORDER BY inv.issued_at DESC
    `)
    .all(...bizIds)

  res.json({ invoices })
})

router.get('/invoices/:id/download', (req, res) => {
  const db = getDb()
  const inv = db
    .prepare(`
      SELECT inv.*, b.name AS business_name, b.legal_name, b.country_code, b.contact_email
      FROM invoices inv
      JOIN businesses b ON b.id = inv.business_id
      WHERE inv.id = ?
    `)
    .get(req.params.id) as Record<string, any> | undefined

  if (!inv) {
    res.status(404).json({ error: 'Invoice not found.' })
    return
  }
  const role = userHasBusinessPermission(req.authUser!.id, inv.business_id, [
    'OWNER',
    'BUSINESS_ADMIN',
    'FINANCE_MANAGER',
    'VIEWER',
  ])
  if (!role) {
    res.status(403).json({ error: 'Unauthorized invoice download.' })
    return
  }

  let items: Array<{ description: string; amountCents: number }> = []
  try {
    items = JSON.parse(inv.line_items_json || '[]')
  } catch {
    items = []
  }

  const linesHtml = items
    .map(
      (item) =>
        `<tr><td style="padding:10px;border-bottom:1px solid #DAD9D2">${item.description}</td><td style="padding:10px;border-bottom:1px solid #DAD9D2;text-align:right">${(Number(item.amountCents) / 100).toFixed(2)} ${inv.currency}</td></tr>`,
    )
    .join('')

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>${inv.invoice_number}</title></head>
<body style="font-family:Manrope,Arial,sans-serif;background:#F7F6F2;color:#20211F;padding:40px;">
  <div style="max-width:720px;margin:0 auto;background:#fff;border:1px solid #DAD9D2;padding:32px;">
    <h1 style="margin:0 0 8px;font-size:24px;letter-spacing:0.06em;">BOARDRANK GLOBAL — TAX INVOICE</h1>
    <p style="margin:0 0 24px;color:#62645F;">Invoice #: <strong>${inv.invoice_number}</strong> • Status: <strong>${String(inv.status).toUpperCase()}</strong> • Issued: ${String(inv.issued_at).slice(0, 10)}</p>
    <p style="margin:0 0 20px;">Billed To: <strong>${inv.legal_name || inv.business_name}</strong> (${inv.country_code}) • ${inv.contact_email || ''}</p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
      <thead><tr style="background:#EFEEE9;"><th style="text-align:left;padding:10px;">Description</th><th style="text-align:right;padding:10px;">Amount</th></tr></thead>
      <tbody>${linesHtml}</tbody>
    </table>
    <p style="text-align:right;font-size:18px;margin:0;">Total Paid: <strong>${(Number(inv.total_cents) / 100).toFixed(2)} ${inv.currency}</strong></p>
  </div>
</body></html>`

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${inv.invoice_number}.html"`)
  res.send(html)
})

// =========================================================================
// H. ANALYTICS (Measured vs Estimated clearly separated)
// =========================================================================
router.get('/analytics', (req, res) => {
  const db = getDb()
  const bizIds = getAccessibleBusinessIds(req.authUser!.id)
  if (bizIds.length === 0) {
    res.json({
      measuredTotals: {
        profileImpressions: 0,
        profileVisits: 0,
        websiteClicks: 0,
        sponsoredImpressions: 0,
        sponsoredClicks: 0,
      },
      byCountry: [],
      byIndustry: [],
      timeline: [],
      campaignMetrics: [],
      estimatedBenchmarks: null,
    })
    return
  }

  const ph = placeholders(bizIds.length)
  const selectedBusinessId = req.query.businessId ? String(req.query.businessId) : ''
  const targetIds = selectedBusinessId && bizIds.includes(selectedBusinessId) ? [selectedBusinessId] : bizIds
  const tPh = placeholders(targetIds.length)

  const totals = db
    .prepare(`
      SELECT
        SUM(CASE WHEN event_type = 'profile_impression' THEN 1 ELSE 0 END) AS profile_impressions,
        SUM(CASE WHEN event_type = 'profile_visit' THEN 1 ELSE 0 END) AS profile_visits,
        SUM(CASE WHEN event_type = 'website_click' THEN 1 ELSE 0 END) AS website_clicks,
        SUM(CASE WHEN event_type = 'sponsored_impression' THEN 1 ELSE 0 END) AS sponsored_impressions,
        SUM(CASE WHEN event_type = 'sponsored_click' THEN 1 ELSE 0 END) AS sponsored_clicks
      FROM analytics_events
      WHERE business_id IN (${tPh}) AND is_estimated = 0
    `)
    .get(...targetIds) as Record<string, number | null>

  const byCountry = db
    .prepare(`
      SELECT country_code, COUNT(*) AS events_count
      FROM analytics_events
      WHERE business_id IN (${tPh}) AND is_estimated = 0
      GROUP BY country_code
      ORDER BY events_count DESC
      LIMIT 15
    `)
    .all(...targetIds)

  const byIndustry = db
    .prepare(`
      SELECT COALESCE(i.name, 'Unclassified') AS industry_name, COUNT(*) AS events_count
      FROM analytics_events e
      LEFT JOIN industries i ON i.id = e.industry_id
      WHERE e.business_id IN (${tPh}) AND e.is_estimated = 0
      GROUP BY e.industry_id
      ORDER BY events_count DESC
    `)
    .all(...targetIds)

  const timeline = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS date,
             SUM(CASE WHEN event_type IN ('profile_impression', 'sponsored_impression') THEN 1 ELSE 0 END) AS impressions,
             SUM(CASE WHEN event_type IN ('profile_visit', 'website_click', 'sponsored_click') THEN 1 ELSE 0 END) AS engagements
      FROM analytics_events
      WHERE business_id IN (${tPh}) AND is_estimated = 0
      GROUP BY substr(created_at, 1, 10)
      ORDER BY date ASC
      LIMIT 30
    `)
    .all(...targetIds)

  const campaignMetrics = db
    .prepare(`
      SELECT c.id, c.title, c.status, c.impressions_actual, c.clicks_actual, c.start_at, c.end_at, b.name AS business_name
      FROM campaigns c
      JOIN businesses b ON b.id = c.business_id
      WHERE c.business_id IN (${ph})
      ORDER BY c.created_at DESC
    `)
    .all(...bizIds)

  const activePlacements = db
    .prepare(`SELECT COUNT(*) as c FROM sponsored_placements WHERE business_id IN (${tPh}) AND status = 'active'`)
    .get(...targetIds) as { c: number }

  res.json({
    measuredTotals: {
      profileImpressions: totals.profile_impressions || 0,
      profileVisits: totals.profile_visits || 0,
      websiteClicks: totals.website_clicks || 0,
      sponsoredImpressions: totals.sponsored_impressions || 0,
      sponsoredClicks: totals.sponsored_clicks || 0,
    },
    byCountry,
    byIndustry,
    timeline,
    campaignMetrics,
    estimatedBenchmarks: {
      isEstimated: true,
      note: 'Projected monthly reach potential calculated from active placement slots; separate from measured telemetry above.',
      projectedMonthlyImpressions: activePlacements.c > 0 ? activePlacements.c * 15000 : 1200,
    },
  })
})

// =========================================================================
// I. TEAM MANAGEMENT
// =========================================================================
router.get('/team', (req, res) => {
  const db = getDb()
  const bizIds = getAccessibleBusinessIds(req.authUser!.id)
  if (bizIds.length === 0) {
    res.json({ members: [] })
    return
  }
  const ph = placeholders(bizIds.length)
  const members = db
    .prepare(`
      SELECT bm.*, b.name AS business_name, u.full_name
      FROM business_members bm
      JOIN businesses b ON b.id = bm.business_id
      LEFT JOIN users u ON u.id = bm.user_id
      WHERE bm.business_id IN (${ph}) AND bm.status != 'removed'
      ORDER BY b.name ASC, bm.created_at ASC
    `)
    .all(...bizIds)

  res.json({ members })
})

router.post('/team/invite', (req, res) => {
  const businessId = String(req.body?.businessId || '').trim()
  const email = String(req.body?.email || '').trim().toLowerCase()
  const memberRole = String(req.body?.role || 'VIEWER').trim() as BusinessMemberRole

  const validRoles: BusinessMemberRole[] = [
    'OWNER',
    'BUSINESS_ADMIN',
    'MARKETING_MANAGER',
    'FINANCE_MANAGER',
    'VIEWER',
  ]
  if (!businessId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validRoles.includes(memberRole)) {
    res.status(400).json({ error: 'Valid businessId, email, and role are required.' })
    return
  }

  const callerRole = userHasBusinessPermission(req.authUser!.id, businessId, ['OWNER', 'BUSINESS_ADMIN'])
  if (!callerRole) {
    res.status(403).json({ error: 'Only Owner or Business Admin can invite team members.' })
    return
  }
  if (memberRole === 'OWNER' && callerRole !== 'OWNER') {
    res.status(403).json({ error: 'Only the primary Owner can assign the Owner role.' })
    return
  }

  const db = getDb()
  const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined
  const now = new Date().toISOString()
  const memberId = crypto.randomUUID()

  db.prepare(`
    INSERT INTO business_members (
      id, business_id, user_id, invited_email, role, status, invited_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(business_id, invited_email) DO UPDATE SET
      role = excluded.role,
      user_id = COALESCE(excluded.user_id, business_members.user_id),
      status = CASE WHEN excluded.user_id IS NOT NULL THEN 'active' ELSE 'invited' END,
      updated_at = excluded.updated_at
  `).run(
    memberId,
    businessId,
    existingUser?.id || null,
    email,
    memberRole,
    existingUser ? 'active' : 'invited',
    req.authUser!.id,
    now,
    now,
  )

  if (existingUser) {
    createNotification({
      recipientUserId: existingUser.id,
      eventType: 'team_invitation',
      title: 'Added to business team',
      body: `You were granted the ${memberRole} role on a BOARDRANK GLOBAL business workspace.`,
      entityType: 'business',
      entityId: businessId,
    })
  }

  res.status(201).json({ ok: true })
})

router.patch('/team/:memberId', (req, res) => {
  const newRole = String(req.body?.role || '').trim() as BusinessMemberRole
  const validRoles: BusinessMemberRole[] = ['OWNER', 'BUSINESS_ADMIN', 'MARKETING_MANAGER', 'FINANCE_MANAGER', 'VIEWER']
  if (!validRoles.includes(newRole)) {
    res.status(400).json({ error: 'Invalid team member role.' })
    return
  }

  const db = getDb()
  const member = db.prepare('SELECT * FROM business_members WHERE id = ?').get(req.params.memberId) as
    | Record<string, any>
    | undefined
  if (!member) {
    res.status(404).json({ error: 'Team member not found.' })
    return
  }

  const callerRole = userHasBusinessPermission(req.authUser!.id, member.business_id, ['OWNER', 'BUSINESS_ADMIN'])
  if (!callerRole) {
    res.status(403).json({ error: 'Only Owner or Business Admin can update roles.' })
    return
  }

  db.prepare('UPDATE business_members SET role = ?, updated_at = ? WHERE id = ?').run(
    newRole,
    new Date().toISOString(),
    req.params.memberId,
  )
  res.json({ ok: true })
})

router.delete('/team/:memberId', (req, res) => {
  const db = getDb()
  const member = db.prepare('SELECT * FROM business_members WHERE id = ?').get(req.params.memberId) as
    | Record<string, any>
    | undefined
  if (!member) {
    res.status(404).json({ error: 'Team member not found.' })
    return
  }

  const callerRole = userHasBusinessPermission(req.authUser!.id, member.business_id, ['OWNER', 'BUSINESS_ADMIN'])
  if (!callerRole) {
    res.status(403).json({ error: 'Only Owner or Business Admin can remove team members.' })
    return
  }

  const business = db.prepare('SELECT owner_user_id FROM businesses WHERE id = ?').get(member.business_id) as {
    owner_user_id: string
  }
  if (member.user_id === business.owner_user_id) {
    res.status(400).json({ error: 'Cannot remove the primary business owner.' })
    return
  }

  db.prepare("UPDATE business_members SET status = 'removed', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    req.params.memberId,
  )
  res.json({ ok: true })
})

// =========================================================================
// J. NOTIFICATIONS
// =========================================================================
router.get('/notifications', (req, res) => {
  const db = getDb()
  const notifications = db
    .prepare("SELECT * FROM notifications WHERE recipient_user_id = ? AND audience = 'user' ORDER BY created_at DESC LIMIT 100")
    .all(req.authUser!.id)
  res.json({ notifications })
})

router.post('/notifications/read', (req, res) => {
  const db = getDb()
  const notificationId = req.body?.notificationId ? String(req.body.notificationId) : null
  if (notificationId) {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_user_id = ?').run(
      notificationId,
      req.authUser!.id,
    )
  } else {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ? AND audience = 'user'").run(
      req.authUser!.id,
    )
  }
  res.json({ ok: true })
})

export default router

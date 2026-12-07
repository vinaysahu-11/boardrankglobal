import crypto from 'node:crypto'
import { Router } from 'express'
import { getDb, runTransaction } from '../db/connection'
import {
  requireAdmin,
  requireAdminRoles,
  type PlatformRole,
} from '../middleware/auth'
import { recordAuditLog } from '../services/auditService'
import { settleEndedAuction, syncAuctionLifecycle } from '../services/auctionEngine'
import { purgeExpiredSoftDeletedAssets } from '../services/documentRecoveryService'
import { createNotification } from '../services/notificationService'
import {
  authorizeOrChargePayment,
  computeFees,
  getPaymentIntegrationStatus,
  refundCapturedPayment,
} from '../services/paymentService'
import { slugify } from '../utils/crypto'

const router = Router()
router.use(requireAdmin)

function getPagination(query: Record<string, any>) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1)
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit || '25'), 10) || 25))
  return { page, limit, offset: (page - 1) * limit }
}

function actorRoleString(req: Express.Request & { authUser?: any }): string {
  return (req.authUser?.roles || []).join(',')
}

// =========================================================================
// A. ADMIN OVERVIEW
// =========================================================================
router.get('/overview', async (_req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c
  const bizStats = db
    .prepare(`
      SELECT COUNT(*) as total,
             SUM(CASE WHEN verification_status = 'verified' THEN 1 ELSE 0 END) as verified,
             SUM(CASE WHEN verification_status = 'pending' THEN 1 ELSE 0 END) as pending_verifications
      FROM businesses
    `)
    .get() as { total: number; verified: number | null; pending_verifications: number | null }

  const auctionStats = db
    .prepare(`
      SELECT SUM(CASE WHEN status IN ('live', 'scheduled', 'paused') THEN 1 ELSE 0 END) as active_auctions,
             SUM(CASE WHEN status IN ('ended', 'settled') THEN 1 ELSE 0 END) as completed_auctions
      FROM auctions
    `)
    .get() as { active_auctions: number | null; completed_auctions: number | null }

  const activeBidsCount = (
    db.prepare("SELECT COUNT(*) as c FROM bids WHERE status IN ('leading', 'outbid', 'payment_pending')").get() as {
      c: number
    }
  ).c

  // Strictly separated financial metrics (in integer cents)
  const auctionGmvRow = db
    .prepare(`
      SELECT COALESCE(SUM(winning_amount_cents), 0) AS gmv_cents,
             COALESCE(SUM(platform_fee_cents), 0) AS fee_cents
      FROM auction_results
      WHERE settlement_status = 'settled'
    `)
    .get() as { gmv_cents: number; fee_cents: number }

  const paymentSummary = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN source_type = 'auction_settlement' AND status = 'succeeded' THEN platform_commission_cents ELSE 0 END), 0) AS auction_commission_cents,
        COALESCE(SUM(CASE WHEN source_type = 'sponsorship' AND status = 'succeeded' THEN amount_cents ELSE 0 END), 0) AS sponsorship_revenue_cents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN processing_fee_cents ELSE 0 END), 0) AS processing_fees_cents,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_payments_count
      FROM payments
    `)
    .get() as {
      auction_commission_cents: number
      sponsorship_revenue_cents: number
      processing_fees_cents: number
      failed_payments_count: number | null
    }

  const refundsSummary = db
    .prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total_refunds_cents FROM refunds WHERE status = 'processed'")
    .get() as { total_refunds_cents: number }

  const userTrend = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS count
      FROM users GROUP BY substr(created_at, 1, 10) ORDER BY date ASC LIMIT 14
    `)
    .all()

  const businessTrend = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS count
      FROM businesses GROUP BY substr(created_at, 1, 10) ORDER BY date ASC LIMIT 14
    `)
    .all()

  const revenueSeries = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS date,
             COALESCE(SUM(CASE WHEN source_type = 'auction_settlement' AND status = 'succeeded' THEN amount_cents ELSE 0 END), 0) AS auction_gmv_cents,
             COALESCE(SUM(CASE WHEN source_type = 'auction_settlement' AND status = 'succeeded' THEN platform_commission_cents ELSE 0 END), 0) AS commission_cents,
             COALESCE(SUM(CASE WHEN source_type = 'sponsorship' AND status = 'succeeded' THEN amount_cents ELSE 0 END), 0) AS sponsorship_cents
      FROM payments
      GROUP BY substr(created_at, 1, 10)
      ORDER BY date ASC
      LIMIT 14
    `)
    .all()

  const byCountry = db
    .prepare('SELECT country_code, COUNT(*) AS count FROM businesses GROUP BY country_code ORDER BY count DESC LIMIT 12')
    .all()

  const byIndustry = db
    .prepare(`
      SELECT i.name AS industry_name, COUNT(*) AS count
      FROM businesses b JOIN industries i ON i.id = b.industry_id
      GROUP BY b.industry_id ORDER BY count DESC LIMIT 12
    `)
    .all()

  const recentActivity = db
    .prepare(`
      SELECT al.*, u.email AS actor_email
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.actor_user_id
      ORDER BY al.created_at DESC
      LIMIT 10
    `)
    .all()

  const adminNotifications = db
    .prepare("SELECT * FROM notifications WHERE audience = 'admin' ORDER BY created_at DESC LIMIT 8")
    .all()

  const commissionEarnedCents = Math.max(auctionGmvRow.fee_cents || 0, paymentSummary.auction_commission_cents || 0)
  const sponsorshipRevenueCents = paymentSummary.sponsorship_revenue_cents || 0
  const totalRefundsCents = refundsSummary.total_refunds_cents || 0
  const processingFeesCents = paymentSummary.processing_fees_cents || 0

  res.json({
    kpis: {
      totalUsers: userCount,
      totalBusinesses: bizStats.total,
      verifiedBusinesses: bizStats.verified || 0,
      pendingVerifications: bizStats.pending_verifications || 0,
      activeAuctions: auctionStats.active_auctions || 0,
      completedAuctions: auctionStats.completed_auctions || 0,
      activeBids: activeBidsCount,
      auctionGmvCents: auctionGmvRow.gmv_cents || 0,
      platformCommissionRevenueCents: commissionEarnedCents,
      sponsorshipRevenueCents,
      netPlatformRevenueCents: commissionEarnedCents + sponsorshipRevenueCents - totalRefundsCents - processingFeesCents,
      totalRefundsCents,
      processingFeesCents,
      failedPaymentsCount: paymentSummary.failed_payments_count || 0,
    },
    charts: {
      userTrend,
      businessTrend,
      revenueSeries,
      byCountry,
      byIndustry,
    },
    recentActivity,
    adminNotifications,
  })
})

// =========================================================================
// B. USER MANAGEMENT
// =========================================================================
router.get('/users', requireAdminRoles('SUPER_ADMIN', 'SUPPORT_ADMIN', 'BUSINESS_MODERATOR'), (req, res) => {
  const db = getDb()
  const { page, limit, offset } = getPagination(req.query)
  const q = String(req.query.q || '').trim().toLowerCase()
  const country = String(req.query.country || '').trim().toUpperCase()
  const status = String(req.query.status || '').trim()

  const filters: string[] = ['1=1']
  const params: any[] = []
  if (q) {
    filters.push('(LOWER(u.email) LIKE ? OR LOWER(u.full_name) LIKE ?)')
    params.push(`%${q}%`, `%${q}%`)
  }
  if (country) {
    filters.push('u.country_code = ?')
    params.push(country)
  }
  if (status) {
    filters.push('u.status = ?')
    params.push(status)
  }

  const where = filters.join(' AND ')
  const total = (db.prepare(`SELECT COUNT(*) as c FROM users u WHERE ${where}`).get(...params) as { c: number }).c
  const users = db
    .prepare(`
      SELECT u.id, u.email, u.full_name, u.country_code, u.status, u.email_verified, u.last_login_at, u.created_at,
             GROUP_CONCAT(ur.role) AS roles_csv,
             (SELECT COUNT(*) FROM businesses b WHERE b.owner_user_id = u.id) AS business_count
      FROM users u
      LEFT JOIN user_roles ur ON ur.user_id = u.id
      WHERE ${where}
      GROUP BY u.id
      ORDER BY u.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset)

  res.json({ users, total, page, limit })
})

router.get('/users/:id', requireAdminRoles('SUPER_ADMIN', 'SUPPORT_ADMIN', 'BUSINESS_MODERATOR'), (req, res) => {
  const db = getDb()
  const user = db
    .prepare('SELECT id, email, full_name, country_code, status, email_verified, last_login_at, created_at FROM users WHERE id = ?')
    .get(String(req.params.id))
  if (!user) {
    res.status(404).json({ error: 'User not found.' })
    return
  }
  const roles = db.prepare('SELECT role FROM user_roles WHERE user_id = ?').all(String(req.params.id))
  const businesses = db.prepare('SELECT id, name, country_code, verification_status FROM businesses WHERE owner_user_id = ?').all(String(req.params.id))
  const activity = db
    .prepare('SELECT * FROM audit_logs WHERE entity_id = ? OR actor_user_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(String(req.params.id), String(req.params.id))
  res.json({ user, roles, businesses, activity })
})

router.patch('/users/:id/status', requireAdminRoles('SUPER_ADMIN', 'SUPPORT_ADMIN', 'BUSINESS_MODERATOR'), (req, res) => {
  const status = String(req.body?.status || '').trim()
  const reason = String(req.body?.reason || '').trim()
  if (!['active', 'suspended', 'blocked'].includes(status)) {
    res.status(400).json({ error: 'Invalid status value.' })
    return
  }
  if (String(req.params.id) === req.authUser!.id && status !== 'active') {
    res.status(400).json({ error: 'You cannot suspend or block your own active admin account.' })
    return
  }

  const db = getDb()
  const existing = db.prepare('SELECT id, status FROM users WHERE id = ?').get(String(req.params.id)) as
    | { id: string; status: string }
    | undefined
  if (!existing) {
    res.status(404).json({ error: 'User not found.' })
    return
  }

  const now = new Date().toISOString()
  runTransaction((tx) => {
    tx.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(status, now, String(req.params.id))
    if (status !== 'active') {
      tx.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, String(req.params.id))
    }
    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: `USER_STATUS_${status.toUpperCase()}`,
        entityType: 'user',
        entityId: String(req.params.id),
        previousValue: { status: existing.status },
        newValue: { status },
        reason,
        ipAddress: req.ip || null,
      },
      tx,
    )
  })

  res.json({ ok: true })
})

// =========================================================================
// C & D. BUSINESS MANAGEMENT & VERIFICATION QUEUE
// =========================================================================
router.get('/businesses', requireAdminRoles('SUPER_ADMIN', 'BUSINESS_MODERATOR', 'SUPPORT_ADMIN'), (req, res) => {
  const db = getDb()
  const { page, limit, offset } = getPagination(req.query)
  const q = String(req.query.q || '').trim().toLowerCase()
  const status = String(req.query.status || '').trim()
  const country = String(req.query.country || '').trim().toUpperCase()

  const filters: string[] = ['1=1']
  const params: any[] = []
  if (q) {
    filters.push('(LOWER(b.name) LIKE ? OR LOWER(b.legal_name) LIKE ?)')
    params.push(`%${q}%`, `%${q}%`)
  }
  if (status) {
    filters.push('b.verification_status = ?')
    params.push(status)
  }
  if (country) {
    filters.push('b.country_code = ?')
    params.push(country)
  }

  const where = filters.join(' AND ')
  const total = (db.prepare(`SELECT COUNT(*) as c FROM businesses b WHERE ${where}`).get(...params) as { c: number }).c
  const businesses = db
    .prepare(`
      SELECT b.*, i.name AS industry_name, c.name AS category_name, u.email AS owner_email, u.full_name AS owner_name
      FROM businesses b
      JOIN industries i ON i.id = b.industry_id
      LEFT JOIN categories c ON c.id = b.category_id
      JOIN users u ON u.id = b.owner_user_id
      WHERE ${where}
      ORDER BY b.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset)

  res.json({ businesses, total, page, limit })
})

router.patch('/businesses/:id', requireAdminRoles('SUPER_ADMIN', 'BUSINESS_MODERATOR'), (req, res) => {
  const db = getDb()
  const existing = db.prepare('SELECT * FROM businesses WHERE id = ?').get(String(req.params.id)) as
    | Record<string, any>
    | undefined
  if (!existing) {
    res.status(404).json({ error: 'Business not found.' })
    return
  }

  const now = new Date().toISOString()
  const reason = String(req.body?.reason || 'Admin business record update').trim()
  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name
  const legalName = req.body?.legalName !== undefined ? String(req.body.legalName).trim() : existing.legal_name
  const website = req.body?.website !== undefined ? String(req.body.website).trim() : existing.website
  const countryCode = req.body?.countryCode !== undefined ? String(req.body.countryCode).trim().toUpperCase() : existing.country_code
  const approvedProfile =
    req.body?.approvedProfile !== undefined ? (req.body.approvedProfile ? 1 : 0) : existing.approved_profile
  const verificationStatus =
    req.body?.verificationStatus !== undefined ? String(req.body.verificationStatus) : existing.verification_status

  runTransaction((tx) => {
    tx.prepare(`
      UPDATE businesses
      SET name = ?, legal_name = ?, website = ?, country_code = ?, approved_profile = ?, verification_status = ?, updated_at = ?
      WHERE id = ?
    `).run(name, legalName, website, countryCode, approvedProfile, verificationStatus, now, String(req.params.id))

    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: 'BUSINESS_ADMIN_UPDATED',
        entityType: 'business',
        entityId: String(req.params.id),
        previousValue: {
          name: existing.name,
          legalName: existing.legal_name,
          website: existing.website,
          verificationStatus: existing.verification_status,
          approvedProfile: existing.approved_profile,
        },
        newValue: { name, legalName, website, verificationStatus, approvedProfile },
        reason,
        ipAddress: req.ip || null,
      },
      tx,
    )
  })

  res.json({ business: db.prepare('SELECT * FROM businesses WHERE id = ?').get(String(req.params.id)) })
})

router.get('/verifications', requireAdminRoles('SUPER_ADMIN', 'BUSINESS_MODERATOR'), (req, res) => {
  const db = getDb()
  purgeExpiredSoftDeletedAssets(db)
  const status = String(req.query.status || '').trim()
  const filter = status ? 'WHERE b.verification_status = ?' : ''
  const params = status ? [status] : []

  const queue = db
    .prepare(`
      SELECT b.id AS business_id, b.name AS business_name, b.legal_name, b.country_code,
             b.verification_status, b.updated_at AS submission_date,
             u.email AS owner_email, u.full_name AS owner_name,
             i.name AS industry_name
      FROM businesses b
      JOIN users u ON u.id = b.owner_user_id
      JOIN industries i ON i.id = b.industry_id
      ${filter}
      ORDER BY CASE b.verification_status WHEN 'pending' THEN 0 WHEN 'not_submitted' THEN 1 ELSE 2 END, b.updated_at DESC
    `)
    .all(...params)

  const documents = db
    .prepare(`
      SELECT d.*, ru.full_name AS reviewer_name
      FROM business_documents d
      LEFT JOIN users ru ON ru.id = d.reviewer_user_id
      WHERE d.deleted_at IS NULL
      ORDER BY d.created_at DESC
    `)
    .all()

  const history = db
    .prepare(`
      SELECT al.*, u.email AS actor_email
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.actor_user_id
      WHERE al.entity_type = 'business' AND al.action LIKE 'VERIFICATION_%'
      ORDER BY al.created_at DESC
      LIMIT 50
    `)
    .all()

  res.json({ queue, documents, history })
})

router.post('/verifications/:businessId/decision', requireAdminRoles('SUPER_ADMIN', 'BUSINESS_MODERATOR'), (req, res) => {
  const decision = String(req.body?.decision || '').trim()
  const notes = String(req.body?.notes || '').trim()

  const map: Record<string, { bizStatus: string; docStatus: string; approved: number; action: string; notifType: string }> = {
    approve: { bizStatus: 'verified', docStatus: 'approved', approved: 1, action: 'VERIFICATION_APPROVED', notifType: 'verification_approved' },
    reject: { bizStatus: 'rejected', docStatus: 'rejected', approved: 0, action: 'VERIFICATION_REJECTED', notifType: 'verification_rejected' },
    request_info: { bizStatus: 'not_submitted', docStatus: 'info_requested', approved: 0, action: 'VERIFICATION_INFO_REQUESTED', notifType: 'verification_rejected' },
    suspend: { bizStatus: 'suspended', docStatus: 'rejected', approved: 0, action: 'VERIFICATION_SUSPENDED', notifType: 'verification_rejected' },
  }

  const rule = map[decision]
  if (!rule) {
    res.status(400).json({ error: 'Decision must be approve, reject, request_info, or suspend.' })
    return
  }

  const db = getDb()
  const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(String(req.params.businessId)) as
    | Record<string, any>
    | undefined
  if (!business) {
    res.status(404).json({ error: 'Business not found.' })
    return
  }

  const now = new Date().toISOString()
  runTransaction((tx) => {
    tx.prepare(`
      UPDATE businesses
      SET verification_status = ?, approved_profile = ?, updated_at = ?
      WHERE id = ?
    `).run(rule.bizStatus, rule.approved, now, String(req.params.businessId))

    tx.prepare(`
      UPDATE business_documents
      SET review_status = ?, reviewer_user_id = ?, review_notes = ?, reviewed_at = ?
      WHERE business_id = ? AND deleted_at IS NULL AND review_status IN ('pending', 'info_requested')
    `).run(rule.docStatus, req.authUser!.id, notes, now, String(req.params.businessId))

    createNotification(
      {
        recipientUserId: business.owner_user_id,
        eventType: rule.notifType,
        title: `Verification ${rule.bizStatus}: ${business.name}`,
        body: notes || `Your business verification status is now ${rule.bizStatus}.`,
        entityType: 'business',
        entityId: business.id,
      },
      tx,
    )

    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: rule.action,
        entityType: 'business',
        entityId: business.id,
        previousValue: { verificationStatus: business.verification_status },
        newValue: { verificationStatus: rule.bizStatus },
        reason: notes,
        ipAddress: req.ip || null,
      },
      tx,
    )
  })

  res.json({ business: db.prepare('SELECT * FROM businesses WHERE id = ?').get(String(req.params.businessId)) })
})

// =========================================================================
// E. 5-LEVEL TAXONOMY MANAGEMENT (Industry -> Category -> Subcategory -> Specialization -> BusinessType)
// =========================================================================
router.get('/taxonomy', requireAdminRoles('SUPER_ADMIN', 'CONTENT_MANAGER', 'AUCTION_MANAGER'), (_req, res) => {
  const db = getDb()
  res.json({
    industries: db.prepare('SELECT * FROM industries ORDER BY sort_order ASC, name ASC').all(),
    categories: db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, name ASC').all(),
    subcategories: db.prepare('SELECT * FROM subcategories ORDER BY sort_order ASC, name ASC').all(),
    specializations: db.prepare('SELECT * FROM specializations ORDER BY sort_order ASC, name ASC').all(),
    businessTypes: db.prepare('SELECT * FROM business_types ORDER BY sort_order ASC, name ASC').all(),
  })
})

router.post('/taxonomy/:level', requireAdminRoles('SUPER_ADMIN', 'CONTENT_MANAGER'), (req, res) => {
  const level = String(req.params.level)
  const name = String(req.body?.name || '').trim()
  const parentId = req.body?.parentId ? String(req.body.parentId).trim() : null
  const description = String(req.body?.description || '').trim()
  const sortOrder = Number.parseInt(String(req.body?.sortOrder || '99'), 10) || 99

  if (!name) {
    res.status(400).json({ error: 'Name is required.' })
    return
  }

  const db = getDb()
  const now = new Date().toISOString()
  const id = `${level.slice(0, 3)}_${crypto.randomUUID().slice(0, 10)}`
  const slug = slugify(name)

  try {
    if (level === 'industries') {
      db.prepare(`
        INSERT INTO industries (id, slug, name, description, sort_order, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, slug, name, description, sortOrder, now, now)
    } else if (level === 'categories') {
      if (!parentId) throw new Error('parentId (industryId) is required.')
      db.prepare(`
        INSERT INTO categories (id, industry_id, slug, name, description, sort_order, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, parentId, slug, name, description, sortOrder, now, now)
    } else if (level === 'subcategories') {
      if (!parentId) throw new Error('parentId (categoryId) is required.')
      db.prepare(`
        INSERT INTO subcategories (id, category_id, slug, name, sort_order, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, parentId, slug, name, sortOrder, now, now)
    } else if (level === 'specializations') {
      if (!parentId) throw new Error('parentId (subcategoryId) is required.')
      db.prepare(`
        INSERT INTO specializations (id, subcategory_id, slug, name, sort_order, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, parentId, slug, name, sortOrder, now, now)
    } else if (level === 'business-types') {
      if (!parentId) throw new Error('parentId (specializationId) is required.')
      db.prepare(`
        INSERT INTO business_types (id, specialization_id, slug, name, sort_order, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, parentId, slug, name, sortOrder, now, now)
    } else {
      res.status(400).json({ error: 'Unknown taxonomy level.' })
      return
    }
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Unable to create taxonomy entry.' })
    return
  }

  recordAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: actorRoleString(req),
    action: 'TAXONOMY_CREATED',
    entityType: level,
    entityId: id,
    newValue: { name, parentId, sortOrder },
    ipAddress: req.ip || null,
  })
  res.status(201).json({ id })
})

router.patch('/taxonomy/:level/:id', requireAdminRoles('SUPER_ADMIN', 'CONTENT_MANAGER'), (req, res) => {
  const tableMap: Record<string, string> = {
    industries: 'industries',
    categories: 'categories',
    subcategories: 'subcategories',
    specializations: 'specializations',
    'business-types': 'business_types',
  }
  const table = tableMap[String(req.params.level)]
  if (!table) {
    res.status(400).json({ error: 'Invalid taxonomy level.' })
    return
  }

  const db = getDb()
  const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(String(req.params.id)) as
    | Record<string, any>
    | undefined
  if (!existing) {
    res.status(404).json({ error: 'Entry not found.' })
    return
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name
  const sortOrder =
    req.body?.sortOrder !== undefined ? Number.parseInt(String(req.body.sortOrder), 10) : existing.sort_order
  const isActive =
    req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active
  const now = new Date().toISOString()

  if (table === 'industries' || table === 'categories') {
    const description = req.body?.description !== undefined ? String(req.body.description) : existing.description
    db.prepare(`UPDATE ${table} SET name = ?, description = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?`).run(
      name,
      description,
      sortOrder,
      isActive,
      now,
      String(req.params.id),
    )
  } else {
    db.prepare(`UPDATE ${table} SET name = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?`).run(
      name,
      sortOrder,
      isActive,
      now,
      String(req.params.id),
    )
  }

  recordAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: actorRoleString(req),
    action: 'TAXONOMY_UPDATED',
    entityType: String(req.params.level),
    entityId: String(req.params.id),
    previousValue: { name: existing.name, isActive: existing.is_active, sortOrder: existing.sort_order },
    newValue: { name, isActive, sortOrder },
    ipAddress: req.ip || null,
  })
  res.json({ ok: true })
})

router.delete('/taxonomy/:level/:id', requireAdminRoles('SUPER_ADMIN', 'CONTENT_MANAGER'), (req, res) => {
  const db = getDb()
  const level = String(req.params.level)
  const id = String(req.params.id)
  const reassignToId = req.body?.reassignToId ? String(req.body.reassignToId).trim() : null

  const colMap: Record<string, { table: string; bizCol: string; childTable?: string; childFk?: string }> = {
    industries: { table: 'industries', bizCol: 'industry_id', childTable: 'categories', childFk: 'industry_id' },
    categories: { table: 'categories', bizCol: 'category_id', childTable: 'subcategories', childFk: 'category_id' },
    subcategories: { table: 'subcategories', bizCol: 'subcategory_id', childTable: 'specializations', childFk: 'subcategory_id' },
    specializations: { table: 'specializations', bizCol: 'specialization_id', childTable: 'business_types', childFk: 'specialization_id' },
    'business-types': { table: 'business_types', bizCol: 'business_type_id' },
  }

  const cfg = colMap[level]
  if (!cfg) {
    res.status(400).json({ error: 'Invalid taxonomy level.' })
    return
  }

  const bizRefs = (db.prepare(`SELECT COUNT(*) as c FROM businesses WHERE ${cfg.bizCol} = ?`).get(id) as { c: number }).c
  const childRefs = cfg.childTable
    ? (db.prepare(`SELECT COUNT(*) as c FROM ${cfg.childTable} WHERE ${cfg.childFk} = ?`).get(id) as { c: number }).c
    : 0
  const auctionRefs =
    level === 'industries' || level === 'categories'
      ? (db.prepare(`SELECT COUNT(*) as c FROM auctions WHERE ${cfg.bizCol} = ?`).get(id) as { c: number }).c
      : 0

  const totalRefs = bizRefs + childRefs + auctionRefs
  if (totalRefs > 0 && !reassignToId) {
    res.status(409).json({
      error: `Cannot delete ${level} entry while actively used (${bizRefs} businesses, ${childRefs} child nodes, ${auctionRefs} auctions). Provide reassignToId or deactivate instead.`,
    })
    return
  }

  if (reassignToId && reassignToId === id) {
    res.status(400).json({ error: 'reassignToId must be different from the deleted entry.' })
    return
  }

  runTransaction((tx) => {
    if (reassignToId) {
      tx.prepare(`UPDATE businesses SET ${cfg.bizCol} = ? WHERE ${cfg.bizCol} = ?`).run(reassignToId, id)
      if (cfg.childTable && cfg.childFk) {
        tx.prepare(`UPDATE ${cfg.childTable} SET ${cfg.childFk} = ? WHERE ${cfg.childFk} = ?`).run(reassignToId, id)
      }
      if (level === 'industries' || level === 'categories') {
        tx.prepare(`UPDATE auctions SET ${cfg.bizCol} = ? WHERE ${cfg.bizCol} = ?`).run(reassignToId, id)
      }
    }
    tx.prepare(`DELETE FROM ${cfg.table} WHERE id = ?`).run(id)
    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: 'TAXONOMY_DELETED',
        entityType: level,
        entityId: id,
        newValue: { reassignToId },
        ipAddress: req.ip || null,
      },
      tx,
    )
  })

  res.json({ ok: true })
})

// =========================================================================
// F. AUCTION MANAGEMENT
// =========================================================================
router.get('/auctions', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER', 'FINANCE_ADMIN'), async (_req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()
  const auctions = db
    .prepare(`
      SELECT a.*, i.name AS industry_name, c.name AS category_name, wb.name AS winner_business_name,
             ar.settlement_status, ar.platform_fee_cents,
             (SELECT COUNT(DISTINCT business_id) FROM bids WHERE auction_id = a.id) AS participants_count,
             (SELECT COUNT(*) FROM bids WHERE auction_id = a.id) AS bids_count
      FROM auctions a
      LEFT JOIN industries i ON i.id = a.industry_id
      LEFT JOIN categories c ON c.id = a.category_id
      LEFT JOIN businesses wb ON wb.id = a.winner_business_id
      LEFT JOIN auction_results ar ON ar.auction_id = a.id
      ORDER BY a.created_at DESC
    `)
    .all()
  res.json({ auctions })
})

router.post('/auctions', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER'), (req, res) => {
  const title = String(req.body?.title || '').trim()
  const description = String(req.body?.description || '').trim()
  const industryId = req.body?.industryId ? String(req.body.industryId).trim() : null
  const categoryId = req.body?.categoryId ? String(req.body.categoryId).trim() : null
  const countryCode = String(req.body?.countryCode || 'GLOBAL').trim().toUpperCase()
  const placementType = String(req.body?.placementType || 'industry').trim()
  const placementLabel = String(req.body?.placementLabel || title).trim()
  const placementDurationDays = Math.max(1, Number.parseInt(String(req.body?.placementDurationDays || '30'), 10) || 30)
  const startAt = String(req.body?.startAt || new Date().toISOString())
  const endAt = String(req.body?.endAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString())
  const startingBidCents = Number(req.body?.startingBidCents)
  const minIncrementCents = Number(req.body?.minIncrementCents)
  const currency = String(req.body?.currency || 'USD').trim().toUpperCase()
  const requireVerified = req.body?.requireVerified === false ? 0 : 1
  const eligibilityRules = String(req.body?.eligibilityRules || '').trim()
  const auctionRules = String(req.body?.auctionRules || '').trim()
  const paymentPolicy = String(req.body?.paymentPolicy || '').trim()
  const visibility = String(req.body?.visibility || 'public').trim()
  const initialStatus = String(req.body?.status || 'scheduled').trim()

  if (!title || !Number.isInteger(startingBidCents) || startingBidCents <= 0 || !Number.isInteger(minIncrementCents) || minIncrementCents <= 0) {
    res.status(400).json({ error: 'Title, positive integer startingBidCents, and minIncrementCents are required.' })
    return
  }
  if (endAt <= startAt) {
    res.status(400).json({ error: 'Auction end date must be after start date.' })
    return
  }

  const now = new Date().toISOString()
  const status = initialStatus === 'live' && startAt <= now ? 'live' : initialStatus === 'draft' ? 'draft' : 'scheduled'
  const id = crypto.randomUUID()
  const slug = `${slugify(title)}-${id.slice(0, 6)}`

  const db = getDb()
  runTransaction((tx) => {
    tx.prepare(`
      INSERT INTO auctions (
        id, title, slug, description, industry_id, category_id, country_code,
        placement_type, placement_label, placement_duration_days,
        start_at, end_at, starting_bid_cents, min_increment_cents, current_highest_bid_cents,
        currency, require_verified, eligibility_rules, auction_rules, payment_policy,
        visibility, status, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      title,
      slug,
      description,
      industryId,
      categoryId,
      countryCode,
      placementType,
      placementLabel,
      placementDurationDays,
      startAt,
      endAt,
      startingBidCents,
      minIncrementCents,
      currency,
      requireVerified,
      eligibilityRules,
      auctionRules,
      paymentPolicy,
      visibility,
      status,
      req.authUser!.id,
      now,
      now,
    )

    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: 'AUCTION_CREATED',
        entityType: 'auction',
        entityId: id,
        newValue: { title, status, startingBidCents, minIncrementCents, currency },
        ipAddress: req.ip || null,
      },
      tx,
    )
  })

  res.status(201).json({ auction: db.prepare('SELECT * FROM auctions WHERE id = ?').get(id) })
})

router.patch('/auctions/:id', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER'), (req, res) => {
  const db = getDb()
  const existing = db.prepare('SELECT * FROM auctions WHERE id = ?').get(String(req.params.id)) as
    | Record<string, any>
    | undefined
  if (!existing) {
    res.status(404).json({ error: 'Auction not found.' })
    return
  }

  const now = new Date().toISOString()
  const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title
  const description = req.body?.description !== undefined ? String(req.body.description) : existing.description
  const endAt = req.body?.endAt !== undefined ? String(req.body.endAt) : existing.end_at
  const visibility = req.body?.visibility !== undefined ? String(req.body.visibility) : existing.visibility
  const reason = String(req.body?.reason || 'Admin auction edit').trim()

  runTransaction((tx) => {
    tx.prepare('UPDATE auctions SET title = ?, description = ?, end_at = ?, visibility = ?, updated_at = ? WHERE id = ?').run(
      title,
      description,
      endAt,
      visibility,
      now,
      String(req.params.id),
    )
    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: 'AUCTION_MODIFIED',
        entityType: 'auction',
        entityId: String(req.params.id),
        previousValue: { title: existing.title, endAt: existing.end_at, visibility: existing.visibility },
        newValue: { title, endAt, visibility },
        reason,
        ipAddress: req.ip || null,
      },
      tx,
    )
  })

  res.json({ auction: db.prepare('SELECT * FROM auctions WHERE id = ?').get(String(req.params.id)) })
})

router.post('/auctions/:id/action', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER'), async (req, res) => {
  const action = String(req.body?.action || '').trim()
  const reason = String(req.body?.reason || '').trim()
  const db = getDb()
  const auction = db.prepare('SELECT * FROM auctions WHERE id = ?').get(String(req.params.id)) as
    | Record<string, any>
    | undefined
  if (!auction) {
    res.status(404).json({ error: 'Auction not found.' })
    return
  }

  const now = new Date().toISOString()
  if (action === 'publish' || action === 'resume') {
    const nextStatus = auction.start_at <= now ? 'live' : 'scheduled'
    runTransaction((tx) => {
      tx.prepare('UPDATE auctions SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, auction.id)
      recordAuditLog(
        {
          actorUserId: req.authUser!.id,
          actorRole: actorRoleString(req),
          action: `AUCTION_${action.toUpperCase()}`,
          entityType: 'auction',
          entityId: auction.id,
          previousValue: { status: auction.status },
          newValue: { status: nextStatus },
          reason,
          ipAddress: req.ip || null,
        },
        tx,
      )
    })
    res.json({ auction: db.prepare('SELECT * FROM auctions WHERE id = ?').get(auction.id) })
    return
  }

  if (action === 'pause') {
    runTransaction((tx) => {
      tx.prepare("UPDATE auctions SET status = 'paused', updated_at = ? WHERE id = ?").run(now, auction.id)
      recordAuditLog(
        {
          actorUserId: req.authUser!.id,
          actorRole: actorRoleString(req),
          action: 'AUCTION_PAUSED',
          entityType: 'auction',
          entityId: auction.id,
          previousValue: { status: auction.status },
          newValue: { status: 'paused' },
          reason,
          ipAddress: req.ip || null,
        },
        tx,
      )
    })
    res.json({ auction: db.prepare('SELECT * FROM auctions WHERE id = ?').get(auction.id) })
    return
  }

  if (action === 'cancel') {
    runTransaction((tx) => {
      tx.prepare("UPDATE auctions SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, auction.id)
      tx.prepare("UPDATE bids SET status = 'cancelled', payment_authorization_status = 'released' WHERE auction_id = ?").run(
        auction.id,
      )
      tx.prepare("UPDATE payments SET status = 'cancelled', updated_at = ? WHERE source_type = 'auction_hold' AND source_id = ?").run(
        now,
        auction.id,
      )
      recordAuditLog(
        {
          actorUserId: req.authUser!.id,
          actorRole: actorRoleString(req),
          action: 'AUCTION_CANCELLED',
          entityType: 'auction',
          entityId: auction.id,
          previousValue: { status: auction.status },
          newValue: { status: 'cancelled' },
          reason,
          ipAddress: req.ip || null,
        },
        tx,
      )
    })
    res.json({ auction: db.prepare('SELECT * FROM auctions WHERE id = ?').get(auction.id) })
    return
  }

  if (action === 'close' || action === 'confirm_winner') {
    const outcome = await settleEndedAuction(auction.id, req.authUser!.id, reason || `Admin ${action}`)
    res.json({ outcome, auction: db.prepare('SELECT * FROM auctions WHERE id = ?').get(auction.id) })
    return
  }

  if (action === 'resolve_dispute') {
    runTransaction((tx) => {
      tx.prepare(`
        UPDATE auction_results SET dispute_notes = ?, confirmed_by_admin_id = ?, updated_at = ?
        WHERE auction_id = ?
      `).run(reason || 'Dispute resolved by admin', req.authUser!.id, now, auction.id)
      recordAuditLog(
        {
          actorUserId: req.authUser!.id,
          actorRole: actorRoleString(req),
          action: 'AUCTION_DISPUTE_RESOLVED',
          entityType: 'auction',
          entityId: auction.id,
          reason,
          ipAddress: req.ip || null,
        },
        tx,
      )
    })
    res.json({ ok: true })
    return
  }

  res.status(400).json({ error: 'Unsupported auction action.' })
})

// =========================================================================
// G. BID MANAGEMENT
// =========================================================================
router.get('/bids', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER', 'FINANCE_ADMIN'), (req, res) => {
  const db = getDb()
  const { page, limit, offset } = getPagination(req.query)
  const auctionId = String(req.query.auctionId || '').trim()
  const filter = auctionId ? 'WHERE b.auction_id = ?' : ''
  const params = auctionId ? [auctionId] : []

  const total = (db.prepare(`SELECT COUNT(*) as c FROM bids b ${filter}`).get(...params) as { c: number }).c
  const bids = db
    .prepare(`
      SELECT b.*, a.title AS auction_title, biz.name AS business_name, u.email AS submitter_email
      FROM bids b
      JOIN auctions a ON a.id = b.auction_id
      JOIN businesses biz ON biz.id = b.business_id
      JOIN users u ON u.id = b.submitted_by_user_id
      ${filter}
      ORDER BY b.server_timestamp DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset)

  res.json({ bids, total, page, limit })
})

router.post('/bids/:id/flag', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER'), (req, res) => {
  const validity = String(req.body?.validity || 'flagged').trim()
  const reason = String(req.body?.reason || '').trim()
  if (!['valid', 'flagged', 'invalidated'].includes(validity)) {
    res.status(400).json({ error: 'Validity must be valid, flagged, or invalidated.' })
    return
  }

  const db = getDb()
  const existing = db.prepare('SELECT * FROM bids WHERE id = ?').get(String(req.params.id)) as
    | Record<string, any>
    | undefined
  if (!existing) {
    res.status(404).json({ error: 'Bid not found.' })
    return
  }

  // Note: Historical bid amount_cents and server_timestamp remain immutable.
  runTransaction((tx) => {
    tx.prepare('UPDATE bids SET validity = ?, flag_reason = ? WHERE id = ?').run(validity, reason, String(req.params.id))
    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: 'BID_VALIDITY_REVIEWED',
        entityType: 'bid',
        entityId: String(req.params.id),
        previousValue: { validity: existing.validity },
        newValue: { validity },
        reason,
        ipAddress: req.ip || null,
      },
      tx,
    )
  })

  res.json({ ok: true })
})

// =========================================================================
// H. RANKING MANAGEMENT
// =========================================================================
router.get('/rankings', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER'), async (_req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()
  const organicRankings = db
    .prepare(`
      SELECT o.*, b.name AS business_name, b.verification_status, i.name AS industry_name, c.name AS category_name
      FROM organic_rankings o
      JOIN businesses b ON b.id = o.business_id
      JOIN industries i ON i.id = o.industry_id
      LEFT JOIN categories c ON c.id = o.category_id
      ORDER BY o.global_rank ASC
    `)
    .all()

  const sponsoredPlacements = db
    .prepare(`
      SELECT sp.*, b.name AS business_name, i.name AS industry_name, c.name AS category_name
      FROM sponsored_placements sp
      JOIN businesses b ON b.id = sp.business_id
      LEFT JOIN industries i ON i.id = sp.industry_id
      LEFT JOIN categories c ON c.id = sp.category_id
      ORDER BY sp.created_at DESC
    `)
    .all()

  res.json({ organicRankings, sponsoredPlacements })
})

router.patch('/rankings/organic/:id', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER'), (req, res) => {
  const eligibilityStatus = String(req.body?.eligibilityStatus || 'eligible').trim()
  const disputeNotes = String(req.body?.disputeNotes || '').trim()
  if (!['eligible', 'excluded', 'disputed'].includes(eligibilityStatus)) {
    res.status(400).json({ error: 'Invalid eligibilityStatus.' })
    return
  }

  const db = getDb()
  db.prepare('UPDATE organic_rankings SET eligibility_status = ?, dispute_notes = ? WHERE id = ?').run(
    eligibilityStatus,
    disputeNotes,
    String(req.params.id),
  )
  recordAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: actorRoleString(req),
    action: 'ORGANIC_RANKING_UPDATED',
    entityType: 'organic_ranking',
    entityId: String(req.params.id),
    newValue: { eligibilityStatus },
    reason: disputeNotes,
    ipAddress: req.ip || null,
  })
  res.json({ ok: true })
})

router.patch('/rankings/sponsored/:id', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER'), (req, res) => {
  const status = String(req.body?.status || '').trim()
  const endAt = req.body?.endAt ? String(req.body.endAt) : undefined
  if (status && !['scheduled', 'active', 'expired', 'removed'].includes(status)) {
    res.status(400).json({ error: 'Invalid sponsored placement status.' })
    return
  }

  const db = getDb()
  const existing = db.prepare('SELECT * FROM sponsored_placements WHERE id = ?').get(String(req.params.id)) as
    | Record<string, any>
    | undefined
  if (!existing) {
    res.status(404).json({ error: 'Sponsored placement not found.' })
    return
  }

  db.prepare('UPDATE sponsored_placements SET status = ?, end_at = ? WHERE id = ?').run(
    status || existing.status,
    endAt || existing.end_at,
    String(req.params.id),
  )
  recordAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: actorRoleString(req),
    action: 'SPONSORED_PLACEMENT_UPDATED',
    entityType: 'sponsored_placement',
    entityId: String(req.params.id),
    previousValue: { status: existing.status, endAt: existing.end_at },
    newValue: { status: status || existing.status, endAt: endAt || existing.end_at },
    ipAddress: req.ip || null,
  })
  res.json({ ok: true })
})

// =========================================================================
// I. SPONSORSHIP INVENTORY & CAMPAIGN APPROVALS
// =========================================================================
router.get('/sponsorships', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER', 'FINANCE_ADMIN'), (_req, res) => {
  const db = getDb()
  const sponsorships = db
    .prepare(`
      SELECT s.*, i.name AS industry_name, c.name AS category_name
      FROM sponsorships s
      LEFT JOIN industries i ON i.id = s.industry_id
      LEFT JOIN categories c ON c.id = s.category_id
      ORDER BY s.created_at DESC
    `)
    .all()
  const campaigns = db
    .prepare(`
      SELECT cm.*, s.title AS sponsorship_title, s.location_scope, s.duration_days, b.name AS business_name, u.email AS requester_email
      FROM campaigns cm
      JOIN sponsorships s ON s.id = cm.sponsorship_id
      JOIN businesses b ON b.id = cm.business_id
      JOIN users u ON u.id = cm.requested_by_user_id
      ORDER BY cm.created_at DESC
    `)
    .all()
  res.json({ sponsorships, campaigns })
})

router.post('/sponsorships', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER'), (req, res) => {
  const title = String(req.body?.title || '').trim()
  const locationScope = String(req.body?.locationScope || 'homepage').trim()
  const industryId = req.body?.industryId ? String(req.body.industryId) : null
  const categoryId = req.body?.categoryId ? String(req.body.categoryId) : null
  const countryCode = String(req.body?.countryCode || 'GLOBAL').trim().toUpperCase()
  const durationDays = Math.max(1, Number.parseInt(String(req.body?.durationDays || '30'), 10) || 30)
  const priceCents = Number(req.body?.priceCents)
  const currency = String(req.body?.currency || 'USD').trim().toUpperCase()
  const totalSlots = Math.max(1, Number.parseInt(String(req.body?.totalSlots || '1'), 10) || 1)
  const description = String(req.body?.description || '').trim()

  if (!title || !Number.isInteger(priceCents) || priceCents <= 0) {
    res.status(400).json({ error: 'Title and positive integer priceCents are required.' })
    return
  }

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  getDb()
    .prepare(`
      INSERT INTO sponsorships (
        id, title, location_scope, industry_id, category_id, country_code,
        duration_days, price_cents, currency, total_slots, status, description, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)
    `)
    .run(id, title, locationScope, industryId, categoryId, countryCode, durationDays, priceCents, currency, totalSlots, description, req.authUser!.id, now, now)

  res.status(201).json({ sponsorship: getDb().prepare('SELECT * FROM sponsorships WHERE id = ?').get(id) })
})

router.post('/campaigns/:id/decision', requireAdminRoles('SUPER_ADMIN', 'AUCTION_MANAGER', 'FINANCE_ADMIN'), async (req, res) => {
  const decision = String(req.body?.decision || '').trim()
  const notes = String(req.body?.notes || '').trim()
  const db = getDb()
  const campaign = db
    .prepare(`
      SELECT cm.*, s.location_scope, s.industry_id, s.category_id, s.country_code, s.duration_days, s.title AS sponsorship_title
      FROM campaigns cm
      JOIN sponsorships s ON s.id = cm.sponsorship_id
      WHERE cm.id = ?
    `)
    .get(String(req.params.id)) as Record<string, any> | undefined

  if (!campaign) {
    res.status(404).json({ error: 'Campaign request not found.' })
    return
  }

  const now = new Date().toISOString()
  if (decision === 'reject') {
    runTransaction((tx) => {
      tx.prepare("UPDATE campaigns SET status = 'rejected', admin_notes = ?, reviewed_by = ?, updated_at = ? WHERE id = ?").run(
        notes,
        req.authUser!.id,
        now,
        campaign.id,
      )
      createNotification(
        {
          recipientUserId: campaign.requested_by_user_id,
          eventType: 'sponsorship_rejected',
          title: `Sponsorship declined: ${campaign.sponsorship_title}`,
          body: notes || 'Your sponsorship campaign request was declined.',
          entityType: 'campaign',
          entityId: campaign.id,
        },
        tx,
      )
    })
    res.json({ ok: true })
    return
  }

  if (decision === 'approve') {
    // Require a payment method and charge sponsorship invoice before activating placement
    const pm = db
      .prepare('SELECT * FROM payment_methods WHERE user_id = ? ORDER BY is_default DESC, created_at DESC LIMIT 1')
      .get(campaign.requested_by_user_id) as Record<string, any> | undefined

    if (!pm) {
      res.status(402).json({ error: 'Requester has no payment method on file to settle sponsorship.' })
      return
    }

    const charge = await authorizeOrChargePayment(
      {
        amountCents: Number(campaign.budget_cents),
        currency: campaign.currency,
        paymentMethodId: pm.provider_method_id,
        cardLast4: pm.last4,
        cardBrand: pm.brand,
        description: `BRG Sponsorship: ${campaign.sponsorship_title}`,
      },
      true,
    )

    if (!charge.ok) {
      db.prepare(`
        INSERT INTO payments (
          id, user_id, business_id, source_type, source_id, provider, provider_payment_id,
          amount_cents, processing_fee_cents, platform_commission_cents, currency, status,
          payment_method_brand, payment_method_last4, failure_reason, created_at, updated_at
        ) VALUES (?, ?, ?, 'sponsorship', ?, ?, ?, ?, 0, 0, ?, 'failed', ?, ?, ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        campaign.requested_by_user_id,
        campaign.business_id,
        campaign.id,
        charge.provider,
        charge.providerPaymentId,
        campaign.budget_cents,
        campaign.currency,
        pm.brand,
        pm.last4,
        charge.failureReason,
        now,
        now,
      )
      res.status(402).json({ error: charge.failureReason || 'Sponsorship charge failed.' })
      return
    }

    const { processingFeeCents } = computeFees(Number(campaign.budget_cents), 0)
    const endAt = new Date(Date.now() + Number(campaign.duration_days || 30) * 24 * 60 * 60 * 1000).toISOString()

    runTransaction((tx) => {
      tx.prepare(`
        UPDATE campaigns
        SET status = 'active', start_at = ?, end_at = ?, admin_notes = ?, reviewed_by = ?, updated_at = ?
        WHERE id = ?
      `).run(now, endAt, notes, req.authUser!.id, now, campaign.id)

      const paymentId = crypto.randomUUID()
      tx.prepare(`
        INSERT INTO payments (
          id, user_id, business_id, source_type, source_id, provider, provider_payment_id,
          amount_cents, processing_fee_cents, platform_commission_cents, currency, status,
          payment_method_brand, payment_method_last4, metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'sponsorship', ?, ?, ?, ?, ?, ?, ?, 'succeeded', ?, ?, ?, ?, ?)
      `).run(
        paymentId,
        campaign.requested_by_user_id,
        campaign.business_id,
        campaign.id,
        charge.provider,
        charge.providerPaymentId,
        campaign.budget_cents,
        processingFeeCents,
        campaign.budget_cents,
        campaign.currency,
        pm.brand,
        pm.last4,
        JSON.stringify({ campaignTitle: campaign.title }),
        now,
        now,
      )

      const invNum = `BRG-INV-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`
      tx.prepare(`
        INSERT INTO invoices (
          id, invoice_number, payment_id, business_id, user_id,
          subtotal_cents, tax_cents, total_cents, currency, status, line_items_json, issued_at, paid_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'paid', ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        invNum,
        paymentId,
        campaign.business_id,
        campaign.requested_by_user_id,
        campaign.budget_cents,
        campaign.budget_cents,
        campaign.currency,
        JSON.stringify([{ description: `Sponsorship Campaign: ${campaign.title}`, amountCents: campaign.budget_cents }]),
        now,
        now,
      )

      tx.prepare(`
        INSERT INTO sponsored_placements (
          id, business_id, auction_id, campaign_id, placement_scope,
          industry_id, category_id, country_code, label, start_at, end_at, status, created_at
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'Sponsored', ?, ?, 'active', ?)
      `).run(
        crypto.randomUUID(),
        campaign.business_id,
        campaign.id,
        campaign.location_scope,
        campaign.industry_id,
        campaign.category_id,
        campaign.country_code,
        now,
        endAt,
        now,
      )

      createNotification(
        {
          recipientUserId: campaign.requested_by_user_id,
          eventType: 'sponsored_placement_activated',
          title: `Sponsorship active: ${campaign.title}`,
          body: 'Payment succeeded and your Sponsored campaign is now live.',
          entityType: 'campaign',
          entityId: campaign.id,
        },
        tx,
      )

      recordAuditLog(
        {
          actorUserId: req.authUser!.id,
          actorRole: actorRoleString(req),
          action: 'SPONSORSHIP_CAMPAIGN_APPROVED',
          entityType: 'campaign',
          entityId: campaign.id,
          newValue: { status: 'active', paymentId },
          reason: notes,
          ipAddress: req.ip || null,
        },
        tx,
      )
    })

    res.json({ ok: true })
    return
  }

  res.status(400).json({ error: 'Decision must be approve or reject.' })
})

// =========================================================================
// J. FINANCE, REFUNDS & REPORTS
// =========================================================================
router.get('/finance', requireAdminRoles('SUPER_ADMIN', 'FINANCE_ADMIN'), (req, res) => {
  const db = getDb()
  const status = String(req.query.status || '').trim()
  const q = String(req.query.q || '').trim().toLowerCase()

  const filters: string[] = ['1=1']
  const params: any[] = []
  if (status) {
    filters.push('p.status = ?')
    params.push(status)
  }
  if (q) {
    filters.push('(LOWER(b.name) LIKE ? OR LOWER(p.provider_payment_id) LIKE ?)')
    params.push(`%${q}%`, `%${q}%`)
  }

  const payments = db
    .prepare(`
      SELECT p.id, p.user_id, p.business_id, p.source_type, p.source_id, p.provider,
             p.provider_payment_id, p.amount_cents, p.processing_fee_cents,
             p.platform_commission_cents, p.currency, p.status,
             p.payment_method_brand, p.payment_method_last4, p.failure_reason, p.created_at,
             b.name AS business_name, u.email AS user_email
      FROM payments p
      JOIN businesses b ON b.id = p.business_id
      JOIN users u ON u.id = p.user_id
      WHERE ${filters.join(' AND ')}
      ORDER BY p.created_at DESC
      LIMIT 100
    `)
    .all(...params)

  const summary = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN source_type = 'auction_settlement' AND status = 'succeeded' THEN amount_cents ELSE 0 END), 0) AS auction_gmv_cents,
        COALESCE(SUM(CASE WHEN source_type = 'auction_settlement' AND status = 'succeeded' THEN platform_commission_cents ELSE 0 END), 0) AS commission_income_cents,
        COALESCE(SUM(CASE WHEN source_type = 'sponsorship' AND status = 'succeeded' THEN amount_cents ELSE 0 END), 0) AS sponsorship_income_cents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN processing_fee_cents ELSE 0 END), 0) AS processing_fees_cents,
        COALESCE(SUM(CASE WHEN status = 'authorized' THEN amount_cents ELSE 0 END), 0) AS pending_settlements_cents,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_payments_count
      FROM payments
    `)
    .get()

  const refundsTotal = db
    .prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total_refunds_cents FROM refunds WHERE status = 'processed'")
    .get()

  res.json({ payments, summary: { ...(summary as object), ...(refundsTotal as object) }, integration: getPaymentIntegrationStatus() })
})

router.get('/refunds', requireAdminRoles('SUPER_ADMIN', 'FINANCE_ADMIN'), (_req, res) => {
  const db = getDb()
  const refunds = db
    .prepare(`
      SELECT r.*, p.source_type, p.provider, p.provider_payment_id, b.name AS business_name, u.email AS requester_email
      FROM refunds r
      JOIN payments p ON p.id = r.payment_id
      JOIN businesses b ON b.id = p.business_id
      LEFT JOIN users u ON u.id = r.requested_by_user_id
      ORDER BY r.created_at DESC
    `)
    .all()
  res.json({ refunds })
})

router.post('/refunds/:id/decision', requireAdminRoles('SUPER_ADMIN', 'FINANCE_ADMIN'), async (req, res) => {
  const decision = String(req.body?.decision || '').trim()
  const db = getDb()
  const refund = db
    .prepare(`
      SELECT r.*, p.provider, p.provider_payment_id, p.business_id, p.user_id, p.source_type, p.source_id
      FROM refunds r JOIN payments p ON p.id = r.payment_id
      WHERE r.id = ?
    `)
    .get(String(req.params.id)) as Record<string, any> | undefined

  if (!refund || refund.status !== 'requested') {
    res.status(404).json({ error: 'Pending refund request not found.' })
    return
  }

  const now = new Date().toISOString()
  if (decision === 'reject') {
    runTransaction((tx) => {
      tx.prepare("UPDATE refunds SET status = 'rejected', processed_by_admin_id = ?, processed_at = ? WHERE id = ?").run(
        req.authUser!.id,
        now,
        refund.id,
      )
      recordAuditLog(
        {
          actorUserId: req.authUser!.id,
          actorRole: actorRoleString(req),
          action: 'REFUND_REJECTED',
          entityType: 'refund',
          entityId: refund.id,
          ipAddress: req.ip || null,
        },
        tx,
      )
    })
    res.json({ ok: true })
    return
  }

  if (decision === 'approve_and_process') {
    const gw = await refundCapturedPayment(refund.provider_payment_id, refund.provider, Number(refund.amount_cents))
    if (!gw.ok) {
      res.status(502).json({ error: gw.failureReason || 'Payment provider refund failed.' })
      return
    }

    runTransaction((tx) => {
      tx.prepare("UPDATE refunds SET status = 'processed', processed_by_admin_id = ?, processed_at = ? WHERE id = ?").run(
        req.authUser!.id,
        now,
        refund.id,
      )
      tx.prepare("UPDATE payments SET status = 'refunded', updated_at = ? WHERE id = ?").run(now, refund.payment_id)
      tx.prepare("UPDATE invoices SET status = 'refunded' WHERE payment_id = ?").run(refund.payment_id)
      if (refund.source_type === 'sponsorship' && refund.source_id) {
        tx.prepare("UPDATE campaigns SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, refund.source_id)
        tx.prepare("UPDATE sponsored_placements SET status = 'removed' WHERE campaign_id = ?").run(refund.source_id)
      } else if (refund.source_type === 'auction_settlement' && refund.source_id) {
        tx.prepare("UPDATE auction_results SET settlement_status = 'cancelled', updated_at = ? WHERE auction_id = ?").run(
          now,
          refund.source_id,
        )
        tx.prepare("UPDATE sponsored_placements SET status = 'removed' WHERE auction_id = ? AND business_id = ?").run(
          refund.source_id,
          refund.business_id,
        )
      }
      if (refund.requested_by_user_id) {
        createNotification(
          {
            recipientUserId: refund.requested_by_user_id,
            eventType: 'refund_processed',
            title: 'Refund processed',
            body: `Your refund of ${(Number(refund.amount_cents) / 100).toFixed(2)} ${refund.currency} has been processed.`,
            entityType: 'refund',
            entityId: refund.id,
          },
          tx,
        )
      }
      recordAuditLog(
        {
          actorUserId: req.authUser!.id,
          actorRole: actorRoleString(req),
          action: 'REFUND_PROCESSED',
          entityType: 'refund',
          entityId: refund.id,
          newValue: { amountCents: refund.amount_cents, providerRefundId: gw.providerRefundId },
          ipAddress: req.ip || null,
        },
        tx,
      )
    })
    res.json({ ok: true })
    return
  }

  res.status(400).json({ error: 'Decision must be approve_and_process or reject.' })
})

router.get('/reports/export', requireAdminRoles('SUPER_ADMIN', 'FINANCE_ADMIN'), (_req, res) => {
  const db = getDb()
  const rows = db
    .prepare(`
      SELECT p.id, p.created_at, p.source_type, p.status, p.amount_cents,
             p.platform_commission_cents, p.processing_fee_cents, p.currency, b.name AS business_name
      FROM payments p
      JOIN businesses b ON b.id = p.business_id
      ORDER BY p.created_at DESC
    `)
    .all() as Array<Record<string, any>>

  const header = 'payment_id,created_at,source_type,status,amount_cents,platform_commission_cents,processing_fee_cents,currency,business_name'
  const lines = rows.map((r) =>
    [
      r.id,
      r.created_at,
      r.source_type,
      r.status,
      r.amount_cents,
      r.platform_commission_cents,
      r.processing_fee_cents,
      r.currency,
      `"${String(r.business_name).replace(/"/g, '""')}"`,
    ].join(','),
  )
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="brg-finance-report.csv"')
  res.send([header, ...lines].join('\n'))
})

// =========================================================================
// K. CONTENT MANAGEMENT
// =========================================================================
router.get('/content', requireAdminRoles('SUPER_ADMIN', 'CONTENT_MANAGER'), (_req, res) => {
  const blocks = getDb().prepare('SELECT * FROM content_blocks ORDER BY block_type ASC, sort_order ASC').all()
  res.json({ blocks })
})

router.post('/content', requireAdminRoles('SUPER_ADMIN', 'CONTENT_MANAGER'), (req, res) => {
  const blockType = String(req.body?.blockType || 'announcement').trim()
  const title = String(req.body?.title || '').trim()
  const subtitle = String(req.body?.subtitle || '').trim()
  const targetRef = String(req.body?.targetRef || '').trim()
  const sortOrder = Number.parseInt(String(req.body?.sortOrder || '1'), 10) || 1
  if (!title) {
    res.status(400).json({ error: 'Title is required.' })
    return
  }

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  getDb()
    .prepare(`
      INSERT INTO content_blocks (
        id, block_type, title, subtitle, target_ref, sort_order, is_active, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `)
    .run(id, blockType, title, subtitle, targetRef, sortOrder, req.authUser!.id, now, now)

  res.status(201).json({ block: getDb().prepare('SELECT * FROM content_blocks WHERE id = ?').get(id) })
})

router.patch('/content/:id', requireAdminRoles('SUPER_ADMIN', 'CONTENT_MANAGER'), (req, res) => {
  const db = getDb()
  const existing = db.prepare('SELECT * FROM content_blocks WHERE id = ?').get(String(req.params.id)) as
    | Record<string, any>
    | undefined
  if (!existing) {
    res.status(404).json({ error: 'Content block not found.' })
    return
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title
  const subtitle = req.body?.subtitle !== undefined ? String(req.body.subtitle) : existing.subtitle
  const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active
  db.prepare('UPDATE content_blocks SET title = ?, subtitle = ?, is_active = ?, updated_by = ?, updated_at = ? WHERE id = ?').run(
    title,
    subtitle,
    isActive,
    req.authUser!.id,
    new Date().toISOString(),
    String(req.params.id),
  )
  res.json({ ok: true })
})

router.delete('/content/:id', requireAdminRoles('SUPER_ADMIN', 'CONTENT_MANAGER'), (req, res) => {
  getDb().prepare('DELETE FROM content_blocks WHERE id = ?').run(String(req.params.id))
  res.json({ ok: true })
})

// =========================================================================
// L. ADMIN ROLES & PERMISSIONS
// =========================================================================
router.get('/roles', requireAdminRoles('SUPER_ADMIN'), (_req, res) => {
  const db = getDb()
  const assignments = db
    .prepare(`
      SELECT ur.id, ur.user_id, ur.role, ur.created_at, u.email, u.full_name, u.status
      FROM user_roles ur
      JOIN users u ON u.id = ur.user_id
      ORDER BY u.email ASC
    `)
    .all()
  res.json({ assignments })
})

router.post('/roles/assign', requireAdminRoles('SUPER_ADMIN'), (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const role = String(req.body?.role || '').trim() as PlatformRole
  const validAdminRoles: PlatformRole[] = [
    'USER',
    'SUPER_ADMIN',
    'FINANCE_ADMIN',
    'BUSINESS_MODERATOR',
    'AUCTION_MANAGER',
    'CONTENT_MANAGER',
    'SUPPORT_ADMIN',
  ]
  if (!email || !validAdminRoles.includes(role)) {
    res.status(400).json({ error: 'Valid user email and platform role are required.' })
    return
  }

  const db = getDb()
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined
  if (!user) {
    res.status(404).json({ error: 'User account not found for that email.' })
    return
  }

  const now = new Date().toISOString()
  runTransaction((tx) => {
    tx.prepare(`
      INSERT OR IGNORE INTO user_roles (id, user_id, role, assigned_by, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), user.id, role, req.authUser!.id, now)

    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: 'ROLE_ASSIGNED',
        entityType: 'user',
        entityId: user.id,
        newValue: { email, role },
        ipAddress: req.ip || null,
      },
      tx,
    )
  })
  res.status(201).json({ ok: true })
})

router.delete('/roles/revoke', requireAdminRoles('SUPER_ADMIN'), (req, res) => {
  const userId = String(req.body?.userId || '').trim()
  const role = String(req.body?.role || '').trim()
  if (!userId || !role) {
    res.status(400).json({ error: 'userId and role are required.' })
    return
  }
  if (userId === req.authUser!.id && role === 'SUPER_ADMIN') {
    res.status(400).json({ error: 'Cannot revoke your own SUPER_ADMIN role.' })
    return
  }

  runTransaction((tx) => {
    tx.prepare('DELETE FROM user_roles WHERE user_id = ? AND role = ?').run(userId, role)
    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: 'ROLE_REVOKED',
        entityType: 'user',
        entityId: userId,
        previousValue: { role },
        ipAddress: req.ip || null,
      },
      tx,
    )
  })
  res.json({ ok: true })
})

// =========================================================================
// M. AUDIT LOGS & PLATFORM SETTINGS
// =========================================================================
router.get('/audit-logs', requireAdminRoles('SUPER_ADMIN', 'FINANCE_ADMIN', 'BUSINESS_MODERATOR'), (req, res) => {
  const db = getDb()
  const { page, limit, offset } = getPagination(req.query)
  const action = String(req.query.action || '').trim()
  const filter = action ? 'WHERE al.action LIKE ?' : ''
  const params = action ? [`%${action}%`] : []

  const total = (db.prepare(`SELECT COUNT(*) as c FROM audit_logs al ${filter}`).get(...params) as { c: number }).c
  const logs = db
    .prepare(`
      SELECT al.*, u.email AS actor_email, u.full_name AS actor_name
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.actor_user_id
      ${filter}
      ORDER BY al.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset)

  res.json({ logs, total, page, limit })
})

router.get('/settings', requireAdminRoles('SUPER_ADMIN'), (_req, res) => {
  const rows = getDb().prepare('SELECT * FROM platform_settings ORDER BY key ASC').all() as Array<{
    key: string
    value_json: string
    updated_at: string
  }>
  const settings: Record<string, unknown> = {}
  for (const r of rows) {
    try {
      settings[r.key] = JSON.parse(r.value_json)
    } catch {
      settings[r.key] = r.value_json
    }
  }
  res.json({ settings, paymentIntegration: getPaymentIntegrationStatus() })
})

router.patch('/settings', requireAdminRoles('SUPER_ADMIN'), (req, res) => {
  const updates = req.body?.settings
  if (!updates || typeof updates !== 'object') {
    res.status(400).json({ error: 'settings object is required.' })
    return
  }

  const db = getDb()
  const now = new Date().toISOString()
  runTransaction((tx) => {
    for (const [key, val] of Object.entries(updates)) {
      tx.prepare(`
        INSERT INTO platform_settings (key, value_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at
      `).run(key, JSON.stringify(val), req.authUser!.id, now)
    }

    recordAuditLog(
      {
        actorUserId: req.authUser!.id,
        actorRole: actorRoleString(req),
        action: 'PLATFORM_SETTINGS_UPDATED',
        entityType: 'platform_settings',
        entityId: 'global',
        newValue: updates,
        ipAddress: req.ip || null,
      },
      tx,
    )
  })
  res.json({ ok: true })
})

export default router

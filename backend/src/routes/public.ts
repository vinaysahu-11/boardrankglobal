import crypto from 'node:crypto'
import { Router } from 'express'
import { getDb } from '../db/connection'
import { syncAuctionLifecycle } from '../services/auctionEngine'

const router = Router()

router.get('/taxonomy', (_req, res) => {
  const db = getDb()
  const industries = db
    .prepare('SELECT * FROM industries WHERE is_active = 1 ORDER BY sort_order ASC, name ASC')
    .all()
  const categories = db
    .prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC')
    .all()
  const subcategories = db
    .prepare('SELECT * FROM subcategories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC')
    .all()
  const specializations = db
    .prepare('SELECT * FROM specializations WHERE is_active = 1 ORDER BY sort_order ASC, name ASC')
    .all()
  const businessTypes = db
    .prepare('SELECT * FROM business_types WHERE is_active = 1 ORDER BY sort_order ASC, name ASC')
    .all()

  res.json({
    industries,
    categories,
    subcategories,
    specializations,
    businessTypes,
  })
})

router.get('/rankings', async (_req, res) => {
  await syncAuctionLifecycle()
  const db = getDb()
  const now = new Date().toISOString()

  const organicRankings = db
    .prepare(`
      SELECT o.*, b.name AS business_name, b.slug AS business_slug, b.country_code,
             b.verification_status, i.name AS industry_name, c.name AS category_name
      FROM organic_rankings o
      JOIN businesses b ON b.id = o.business_id
      JOIN industries i ON i.id = o.industry_id
      LEFT JOIN categories c ON c.id = o.category_id
      WHERE o.eligibility_status = 'eligible'
      ORDER BY o.global_rank ASC
      LIMIT 100
    `)
    .all()

  const sponsoredPlacements = db
    .prepare(`
      SELECT sp.*, b.name AS business_name, b.slug AS business_slug, b.website,
             b.country_code AS business_country, i.name AS industry_name, c.name AS category_name
      FROM sponsored_placements sp
      JOIN businesses b ON b.id = sp.business_id
      LEFT JOIN industries i ON i.id = sp.industry_id
      LEFT JOIN categories c ON c.id = sp.category_id
      WHERE sp.status = 'active' AND sp.end_at > ?
      ORDER BY sp.start_at DESC
    `)
    .all(now)

  res.json({
    organicRankings,
    sponsoredPlacements,
  })
})

router.get('/content', (_req, res) => {
  const db = getDb()
  const blocks = db
    .prepare('SELECT * FROM content_blocks WHERE is_active = 1 ORDER BY block_type ASC, sort_order ASC')
    .all()
  res.json({ blocks })
})

router.post('/analytics/track', (req, res) => {
  const businessId = String(req.body?.businessId || '').trim()
  const eventType = String(req.body?.eventType || '').trim()
  const countryCode = String(req.body?.countryCode || 'US').trim().toUpperCase().slice(0, 8)
  const sourceSurface = String(req.body?.sourceSurface || 'directory').trim().slice(0, 40)

  const allowedTypes = new Set([
    'profile_impression',
    'profile_visit',
    'website_click',
    'sponsored_impression',
    'sponsored_click',
  ])
  if (!businessId || !allowedTypes.has(eventType)) {
    res.status(400).json({ error: 'Valid businessId and eventType are required.' })
    return
  }

  const db = getDb()
  const business = db.prepare('SELECT id, industry_id FROM businesses WHERE id = ?').get(businessId) as
    | { id: string; industry_id: string }
    | undefined
  if (!business) {
    res.status(404).json({ error: 'Business not found.' })
    return
  }

  db.prepare(`
    INSERT INTO analytics_events (id, business_id, event_type, country_code, industry_id, source_surface, is_estimated, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    crypto.randomUUID(),
    businessId,
    eventType,
    countryCode,
    business.industry_id,
    sourceSurface,
    new Date().toISOString(),
  )

  res.status(201).json({ ok: true })
})

export default router

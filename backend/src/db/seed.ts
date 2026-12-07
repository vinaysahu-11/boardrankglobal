import crypto from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { env } from '../config/env'
import { TAXONOMY_SEED } from './taxonomySeedData'
import { hashPassword, slugify } from '../utils/crypto'

export function seedInitialAdmin(
  db: DatabaseSync,
  email: string,
  password: string,
  fullName = 'BRG Super Administrator',
): { created: boolean; userId: string } {
  const now = new Date().toISOString()
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase()) as
    | { id: string }
    | undefined

  if (existing) {
    const hasRole = db
      .prepare("SELECT id FROM user_roles WHERE user_id = ? AND role = 'SUPER_ADMIN'")
      .get(existing.id)
    if (!hasRole) {
      db.prepare(`
        INSERT INTO user_roles (id, user_id, role, assigned_by, created_at)
        VALUES (?, ?, 'SUPER_ADMIN', ?, ?)
      `).run(crypto.randomUUID(), existing.id, existing.id, now)
    }
    return { created: false, userId: existing.id }
  }

  const userId = crypto.randomUUID()
  const passwordHash = hashPassword(password)
  db.prepare(`
    INSERT INTO users (id, email, password_hash, full_name, country_code, status, email_verified, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'US', 'active', 1, ?, ?)
  `).run(userId, email.toLowerCase(), passwordHash, fullName, now, now)

  db.prepare(`
    INSERT INTO user_roles (id, user_id, role, assigned_by, created_at)
    VALUES (?, ?, 'SUPER_ADMIN', ?, ?)
  `).run(crypto.randomUUID(), userId, userId, now)

  return { created: true, userId }
}

export function seedDatabase(db: DatabaseSync): void {
  const now = new Date().toISOString()

  // Seed initial Super Admin only when explicitly supplied via environment variables.
  if (env.adminSeedEmail && env.adminSeedPassword) {
    seedInitialAdmin(db, env.adminSeedEmail, env.adminSeedPassword)
  }

  // Always ensure default platform settings exist.
  const defaultSettings: Array<[string, unknown]> = [
    ['auction_require_verified', true],
    ['platform_commission_bps', 1200],
    ['default_currency', 'USD'],
    ['allow_unverified_draft_bids', false],
    ['platform_name', 'BOARDRANK GLOBAL'],
  ]
  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO platform_settings (key, value_json, updated_by, updated_at)
    VALUES (?, ?, NULL, ?)
  `)
  for (const [key, val] of defaultSettings) {
    insertSetting.run(key, JSON.stringify(val), now)
  }

  // Seed 22-industry 5-level taxonomy if industries table is empty.
  const industryCount = db.prepare('SELECT COUNT(*) as count FROM industries').get() as { count: number }
  if (industryCount.count > 0) return

  const ids = {
    industries: new Map<string, string>(),
    categories: new Map<string, string>(),
    subcategories: new Map<string, string>(),
    specializations: new Map<string, string>(),
    businessTypes: new Map<string, string>(),
  }

  TAXONOMY_SEED.forEach((ind, indIdx) => {
    const indId = `ind_${ind.slug}`
    ids.industries.set(ind.slug, indId)
    db.prepare(`
      INSERT INTO industries (id, slug, name, description, sort_order, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run(indId, ind.slug, ind.name, ind.description, indIdx + 1, now, now)

    ind.categories.forEach((cat, catIdx) => {
      const catSlug = slugify(cat.name)
      const catId = `cat_${ind.slug}_${catSlug}`
      ids.categories.set(`${ind.slug}:${catSlug}`, catId)
      db.prepare(`
        INSERT INTO categories (id, industry_id, slug, name, description, sort_order, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(catId, indId, catSlug, cat.name, cat.description || '', catIdx + 1, now, now)

      cat.subcategories.forEach((sub, subIdx) => {
        const subSlug = slugify(sub.name)
        const subId = `sub_${ind.slug}_${catSlug}_${subSlug}`
        ids.subcategories.set(`${ind.slug}:${catSlug}:${subSlug}`, subId)
        db.prepare(`
          INSERT INTO subcategories (id, category_id, slug, name, sort_order, is_active, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 1, ?, ?)
        `).run(subId, catId, subSlug, sub.name, subIdx + 1, now, now)

        sub.specializations.forEach((spec, specIdx) => {
          const specSlug = slugify(spec.name)
          const specId = `spec_${ind.slug}_${catSlug}_${subSlug}_${specSlug}`
          ids.specializations.set(`${ind.slug}:${catSlug}:${subSlug}:${specSlug}`, specId)
          db.prepare(`
            INSERT INTO specializations (id, subcategory_id, slug, name, sort_order, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
          `).run(specId, subId, specSlug, spec.name, specIdx + 1, now, now)

          spec.businessTypes.forEach((btName, btIdx) => {
            const btSlug = slugify(btName)
            const btId = `bt_${specId}_${btSlug}`
            ids.businessTypes.set(`${specId}:${btSlug}`, btId)
            db.prepare(`
              INSERT INTO business_types (id, specialization_id, slug, name, sort_order, is_active, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            `).run(btId, specId, btSlug, btName, btIdx + 1, now, now)
          })
        })
      })
    })
  })

  if (!env.seedDemoData) return

  // Seed development-preview business owner accounts (non-admin USER role only, unguessable random passwords).
  const demoOwnerId = 'usr_demo_enterprise_owner'
  const secondOwnerId = 'usr_demo_nordic_owner'
  const modUserId = 'usr_demo_system_actor'
  const randomHash = () => hashPassword(crypto.randomBytes(24).toString('hex'))

  const insertUser = db.prepare(`
    INSERT INTO users (id, email, password_hash, full_name, country_code, status, email_verified, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'active', 1, ?, ?)
  `)
  insertUser.run(demoOwnerId, 'demo-enterprise@boardrankglobal.example', randomHash(), 'Elena Vance', 'US', now, now)
  insertUser.run(secondOwnerId, 'nordic-ops@boardrankglobal.example', randomHash(), 'Henrik Lindqvist', 'CH', now, now)
  insertUser.run(modUserId, 'registry-system@boardrankglobal.example', randomHash(), 'BRG Registry System', 'US', now, now)

  const insertRole = db.prepare(`
    INSERT INTO user_roles (id, user_id, role, assigned_by, created_at)
    VALUES (?, ?, 'USER', ?, ?)
  `)
  insertRole.run(crypto.randomUUID(), demoOwnerId, demoOwnerId, now)
  insertRole.run(crypto.randomUUID(), secondOwnerId, secondOwnerId, now)
  insertRole.run(crypto.randomUUID(), modUserId, modUserId, now)

  // Seed 4 showcase businesses (two verified, one pending verification, one not_submitted)
  const techInd = 'ind_technology'
  const techCat = ids.categories.get('technology:robotics-automation') || 'cat_technology_robotics-automation'
  const healthInd = 'ind_healthcare'
  const healthCat = ids.categories.get('healthcare:biotechnology-gene-therapies') || 'cat_healthcare_biotechnology-gene-therapies'
  const finInd = 'ind_finance'
  const finCat = ids.categories.get('finance:fintech-payments-infrastructure') || 'cat_finance_fintech-payments-infrastructure'
  const softInd = 'ind_software'
  const softCat = ids.categories.get('software:enterprise-cloud-infrastructure') || 'cat_software_enterprise-cloud-infrastructure'

  const biz1 = 'biz_apex_robotics'
  const biz2 = 'biz_sovereign_health'
  const biz3 = 'biz_emirates_fintech'
  const biz4 = 'biz_aetherion_cloud'

  const insertBiz = db.prepare(`
    INSERT INTO businesses (
      id, owner_user_id, name, slug, legal_name, logo_url, cover_url, description,
      website, social_links_json, country_code, operating_locations_json,
      industry_id, category_id, company_size, founding_year,
      contact_email, contact_phone, verification_status, approved_profile, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  insertBiz.run(
    biz1,
    demoOwnerId,
    'Apex Robotics',
    'apex-robotics',
    'Apex Robotics Inc.',
    'Autonomous humanoid robotics platform for high-precision manufacturing and logistics compute.',
    'https://apexrobotics.example.com',
    JSON.stringify({ linkedin: 'https://linkedin.com/company/apex-robotics', x: 'https://x.com/apexrobotics' }),
    'US',
    JSON.stringify(['US', 'DE', 'JP', 'SG']),
    techInd,
    techCat,
    '501-1000',
    2021,
    'registry@apexrobotics.example.com',
    '+1-415-555-0148',
    'verified',
    1,
    now,
    now,
  )

  insertBiz.run(
    biz2,
    secondOwnerId,
    'Sovereign Health Labs',
    'sovereign-health-labs',
    'Sovereign Health AG',
    'AI-directed cellular programming and personalized gene-editing therapeutics for age-related therapeutics.',
    'https://sovereignhealth.example.com',
    JSON.stringify({ linkedin: 'https://linkedin.com/company/sovereign-health' }),
    'CH',
    JSON.stringify(['CH', 'GB', 'US']),
    healthInd,
    healthCat,
    '201-500',
    2019,
    'compliance@sovereignhealth.example.com',
    '+41-44-555-0192',
    'verified',
    1,
    now,
    now,
  )

  insertBiz.run(
    biz3,
    demoOwnerId,
    'Emirates FinTech Gateway',
    'emirates-fintech-gateway',
    'Emirates FinTech Gateway Ltd.',
    'Regulated institutional settlement rails and liquidity routing across Middle Eastern and Asian financial hubs.',
    'https://emiratesfintech.example.com',
    JSON.stringify({ linkedin: 'https://linkedin.com/company/efg' }),
    'AE',
    JSON.stringify(['AE', 'SG', 'GB']),
    finInd,
    finCat,
    '201-500',
    2022,
    'ops@emiratesfintech.example.com',
    '+971-4-555-0188',
    'pending',
    0,
    now,
    now,
  )

  insertBiz.run(
    biz4,
    secondOwnerId,
    'Aetherion Cloud Systems',
    'aetherion-cloud-systems',
    'Aetherion Cloud GmbH',
    'Zero-trust distributed cloud compute clusters engineered for stringent European data sovereignty compliance.',
    'https://aetherion.example.com',
    JSON.stringify({}),
    'DE',
    JSON.stringify(['DE', 'FR', 'NL']),
    softInd,
    softCat,
    '51-200',
    2023,
    'hello@aetherion.example.com',
    '+49-69-555-0133',
    'verified',
    1,
    now,
    now,
  )

  // Business team memberships for owners
  const insertMember = db.prepare(`
    INSERT INTO business_members (id, business_id, user_id, invited_email, role, status, invited_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'OWNER', 'active', ?, ?, ?)
  `)
  insertMember.run(crypto.randomUUID(), biz1, demoOwnerId, 'demo-enterprise@boardrankglobal.example', demoOwnerId, now, now)
  insertMember.run(crypto.randomUUID(), biz3, demoOwnerId, 'demo-enterprise@boardrankglobal.example', demoOwnerId, now, now)
  insertMember.run(crypto.randomUUID(), biz2, secondOwnerId, 'nordic-ops@boardrankglobal.example', secondOwnerId, now, now)
  insertMember.run(crypto.randomUUID(), biz4, secondOwnerId, 'nordic-ops@boardrankglobal.example', secondOwnerId, now, now)

  // Pending verification document for biz3 so admin verification queue is immediately testable
  db.prepare(`
    INSERT INTO business_documents (
      id, business_id, uploaded_by, document_type, file_name, mime_type, file_size, storage_path, review_status, created_at
    ) VALUES (?, ?, ?, 'Certificate of Incorporation', 'efg-difc-incorporation-preview.pdf', 'application/pdf', 42810, 'demo-placeholder', 'pending', ?)
  `).run(crypto.randomUUID(), biz3, demoOwnerId, now)

  // Separate Organic Rankings
  const insertOrganic = db.prepare(`
    INSERT INTO organic_rankings (
      id, business_id, industry_id, category_id, country_code,
      global_rank, industry_rank, country_rank, category_rank,
      score_bps, velocity_bps, eligibility_status, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'eligible', ?)
  `)
  insertOrganic.run(crypto.randomUUID(), biz1, techInd, techCat, 'US', 4, 2, 2, 1, 9640, 1420, now)
  insertOrganic.run(crypto.randomUUID(), biz2, healthInd, healthCat, 'CH', 3, 1, 1, 1, 9610, 2250, now)
  insertOrganic.run(crypto.randomUUID(), biz4, softInd, softCat, 'DE', 6, 2, 1, 2, 9390, -140, now)

  // Live & Scheduled Auctions
  const in3Days = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
  const in6Days = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString()
  const in10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString()
  const pastStart = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  const insertAuction = db.prepare(`
    INSERT INTO auctions (
      id, title, slug, description, industry_id, category_id, country_code,
      placement_type, placement_label, placement_duration_days,
      start_at, end_at, starting_bid_cents, min_increment_cents, current_highest_bid_cents,
      currency, require_verified, eligibility_rules, auction_rules, payment_policy,
      visibility, status, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?, 'public', ?, ?, ?, ?)
  `)

  const auc1 = 'auc_tech_global_slot_1'
  const auc2 = 'auc_health_europe_slot_1'
  const auc3 = 'auc_fintech_global_slot_1'

  insertAuction.run(
    auc1,
    'Q1 Global Technology Spotlight — #1 Sponsored Slot',
    'q1-global-technology-spotlight-1',
    'Prime global sponsored placement on the BOARDRANK GLOBAL Technology leaderboard and hero discovery globe with transparent Sponsored disclosure.',
    techInd,
    techCat,
    'GLOBAL',
    'industry',
    'Sponsored #1 — Global Technology Leaderboard',
    30,
    pastStart,
    in3Days,
    250000,
    10000,
    275000,
    1,
    'Verified BRG business profile in good standing.',
    'Highest valid bid at server close wins. Bids must meet minimum increment. No artificial ceiling.',
    'Payment authorization hold required per bid. Winner captured on settlement; non-winning holds released.',
    'live',
    modUserId,
    now,
    now,
  )

  insertAuction.run(
    auc2,
    'Switzerland Healthcare & Biotech Featured Placement',
    'switzerland-healthcare-biotech-featured',
    'Featured sponsored ranking placement across Switzerland Healthcare & Biotechnology category index for 45 days.',
    healthInd,
    healthCat,
    'CH',
    'country',
    'Sponsored Featured — Switzerland Healthcare',
    45,
    pastStart,
    in6Days,
    150000,
    5000,
    0,
    1,
    'Verified BRG business profile required.',
    'Standard ascending-bid English auction with server-authoritative close.',
    'Authorization captured on settlement. Refund policy applies if placement cannot be fulfilled.',
    'live',
    modUserId,
    now,
    now,
  )

  insertAuction.run(
    auc3,
    'Global FinTech & Payments — Upcoming Category Banner',
    'global-fintech-payments-category-banner',
    'Upcoming 30-day sponsored category leadership slot for FinTech & Payments Infrastructure.',
    finInd,
    finCat,
    'GLOBAL',
    'category',
    'Sponsored Leader — FinTech & Payments Infrastructure',
    30,
    in3Days,
    in10Days,
    200000,
    10000,
    0,
    1,
    'Verified BRG business profile required.',
    'Scheduled auction opens automatically at start timestamp.',
    'Authorization required on bid submission.',
    'scheduled',
    modUserId,
    now,
    now,
  )

  // Initial sample bid on auc1 by biz2 so marketplace shows realistic live bid state
  const sampleBidId = 'bid_sample_seed_1'
  db.prepare(`
    INSERT INTO bids (
      id, auction_id, business_id, submitted_by_user_id, idempotency_key,
      amount_cents, currency, payment_authorization_status, payment_intent_id,
      validity, status, server_timestamp, created_at
    ) VALUES (?, ?, ?, ?, 'seed-initial-bid', 275000, 'USD', 'authorized', 'sbx_pi_seed_hold_01', 'valid', 'leading', ?, ?)
  `).run(sampleBidId, auc1, biz2, secondOwnerId, pastStart, pastStart)
  db.prepare('UPDATE auctions SET winning_bid_id = ?, winner_business_id = ? WHERE id = ?').run(sampleBidId, biz2, auc1)

  // Sponsorship Inventory
  const insertSponsorship = db.prepare(`
    INSERT INTO sponsorships (
      id, title, location_scope, industry_id, category_id, country_code,
      duration_days, price_cents, currency, total_slots, status, description, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?, 'open', ?, ?, ?, ?)
  `)
  insertSponsorship.run(
    'sp_homepage_hero',
    'Homepage Global Editorial Spotlight',
    'homepage',
    null,
    null,
    'GLOBAL',
    30,
    450000,
    3,
    'High-visibility sponsored showcase on the main BOARDRANK GLOBAL discovery surface with clear Sponsored label.',
    modUserId,
    now,
    now,
  )
  insertSponsorship.run(
    'sp_industry_tech',
    'Technology Sector Executive Index Sponsor',
    'industry',
    techInd,
    null,
    'GLOBAL',
    30,
    280000,
    4,
    'Dedicated sector sponsorship header and featured profile placement inside Technology.',
    modUserId,
    now,
    now,
  )
  insertSponsorship.run(
    'sp_country_us',
    'United States Sovereign Market Spotlight',
    'country',
    null,
    null,
    'US',
    30,
    240000,
    5,
    'Country-targeted sponsored placement across United States rankings and market filters.',
    modUserId,
    now,
    now,
  )
  insertSponsorship.run(
    'sp_category_ai',
    'Artificial Intelligence Category Showcase',
    'category',
    techInd,
    ids.categories.get('technology:artificial-intelligence') || techCat,
    'GLOBAL',
    30,
    190000,
    3,
    'Targeted category showcase across AI & Foundation Models listings.',
    modUserId,
    now,
    now,
  )

  // Active Sponsored Placement (clearly separate from organic_rankings)
  db.prepare(`
    INSERT INTO sponsored_placements (
      id, business_id, auction_id, campaign_id, placement_scope,
      industry_id, category_id, country_code, label, start_at, end_at, status, created_at
    ) VALUES (?, ?, NULL, NULL, 'global', ?, ?, 'US', 'Sponsored', ?, ?, 'active', ?)
  `).run(crypto.randomUUID(), biz1, techInd, techCat, pastStart, in10Days, now)

  // Public Content Blocks
  const insertBlock = db.prepare(`
    INSERT INTO content_blocks (
      id, block_type, title, subtitle, target_ref, sort_order, is_active, metadata_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `)
  insertBlock.run(
    crypto.randomUUID(),
    'announcement',
    'Q1 Global Ranking Cycle & Auction Window Open',
    'Verified enterprises may now submit bids for Q1 sponsored placements across 22 global industries.',
    '/dashboard/auctions',
    1,
    JSON.stringify({ badge: 'AUCTION WINDOW', surface: 'global' }),
    now,
    now,
  )
  insertBlock.run(
    crypto.randomUUID(),
    'featured_business',
    'Apex Robotics',
    'Autonomous humanoid robotics platform — Verified US Enterprise',
    biz1,
    1,
    JSON.stringify({ country: 'US', industry: 'Technology' }),
    now,
    now,
  )
}

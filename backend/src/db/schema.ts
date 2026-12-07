import type { DatabaseSync } from 'node:sqlite'

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      country_code TEXT NOT NULL DEFAULT 'US',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'blocked')),
      email_verified INTEGER NOT NULL DEFAULT 0,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN (
        'USER',
        'SUPER_ADMIN',
        'FINANCE_ADMIN',
        'BUSINESS_MODERATOR',
        'AUCTION_MANAGER',
        'CONTENT_MANAGER',
        'SUPPORT_ADMIN'
      )),
      assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, role)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS industries (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      industry_id TEXT NOT NULL REFERENCES industries(id) ON DELETE RESTRICT,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (industry_id, slug)
    );

    CREATE TABLE IF NOT EXISTS subcategories (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (category_id, slug)
    );

    CREATE TABLE IF NOT EXISTS specializations (
      id TEXT PRIMARY KEY,
      subcategory_id TEXT NOT NULL REFERENCES subcategories(id) ON DELETE RESTRICT,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (subcategory_id, slug)
    );

    CREATE TABLE IF NOT EXISTS business_types (
      id TEXT PRIMARY KEY,
      specialization_id TEXT NOT NULL REFERENCES specializations(id) ON DELETE RESTRICT,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (specialization_id, slug)
    );

    CREATE TABLE IF NOT EXISTS businesses (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      legal_name TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      social_links_json TEXT NOT NULL DEFAULT '{}',
      country_code TEXT NOT NULL,
      operating_locations_json TEXT NOT NULL DEFAULT '[]',
      industry_id TEXT NOT NULL REFERENCES industries(id) ON DELETE RESTRICT,
      category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
      subcategory_id TEXT REFERENCES subcategories(id) ON DELETE RESTRICT,
      specialization_id TEXT REFERENCES specializations(id) ON DELETE RESTRICT,
      business_type_id TEXT REFERENCES business_types(id) ON DELETE RESTRICT,
      company_size TEXT NOT NULL DEFAULT '',
      founding_year INTEGER,
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'not_submitted' CHECK (
        verification_status IN ('not_submitted', 'pending', 'verified', 'rejected', 'suspended')
      ),
      approved_profile INTEGER NOT NULL DEFAULT 0,
      reported_count INTEGER NOT NULL DEFAULT 0,
      report_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS business_members (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      invited_email TEXT NOT NULL COLLATE NOCASE,
      role TEXT NOT NULL CHECK (
        role IN ('OWNER', 'BUSINESS_ADMIN', 'MARKETING_MANAGER', 'FINANCE_MANAGER', 'VIEWER')
      ),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'removed')),
      invited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (business_id, invited_email)
    );

    CREATE TABLE IF NOT EXISTS business_documents (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      review_status TEXT NOT NULL DEFAULT 'pending' CHECK (
        review_status IN ('pending', 'approved', 'rejected', 'info_requested')
      ),
      reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      review_notes TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT,
      deleted_at TEXT DEFAULT NULL,
      delete_expires_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS soft_deleted_media (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('logo', 'cover')),
      url TEXT NOT NULL,
      deleted_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      UNIQUE (business_id, kind)
    );

    CREATE TABLE IF NOT EXISTS auctions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      industry_id TEXT REFERENCES industries(id) ON DELETE RESTRICT,
      category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
      country_code TEXT NOT NULL DEFAULT 'GLOBAL',
      placement_type TEXT NOT NULL CHECK (
        placement_type IN ('global', 'industry', 'country', 'category', 'homepage')
      ),
      placement_label TEXT NOT NULL,
      placement_duration_days INTEGER NOT NULL DEFAULT 30,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      starting_bid_cents INTEGER NOT NULL CHECK (starting_bid_cents > 0),
      min_increment_cents INTEGER NOT NULL CHECK (min_increment_cents > 0),
      current_highest_bid_cents INTEGER NOT NULL DEFAULT 0,
      winning_bid_id TEXT,
      winner_business_id TEXT REFERENCES businesses(id) ON DELETE SET NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      require_verified INTEGER NOT NULL DEFAULT 1,
      eligibility_rules TEXT NOT NULL DEFAULT '',
      auction_rules TEXT NOT NULL DEFAULT '',
      payment_policy TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'invite_only', 'hidden')),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (
        status IN ('draft', 'scheduled', 'live', 'paused', 'ended', 'settled', 'cancelled')
      ),
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auction_participants (
      id TEXT PRIMARY KEY,
      auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      registered_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'eligible' CHECK (status IN ('eligible', 'blocked', 'disqualified')),
      created_at TEXT NOT NULL,
      UNIQUE (auction_id, business_id)
    );

    CREATE TABLE IF NOT EXISTS bids (
      id TEXT PRIMARY KEY,
      auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      submitted_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      idempotency_key TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_authorization_status TEXT NOT NULL CHECK (
        payment_authorization_status IN ('pending', 'authorized', 'captured', 'released', 'failed')
      ),
      payment_intent_id TEXT,
      validity TEXT NOT NULL DEFAULT 'valid' CHECK (validity IN ('valid', 'flagged', 'invalidated')),
      status TEXT NOT NULL CHECK (
        status IN ('leading', 'outbid', 'won', 'lost', 'cancelled', 'payment_pending')
      ),
      flag_reason TEXT NOT NULL DEFAULT '',
      server_timestamp TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (auction_id, business_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS auction_results (
      id TEXT PRIMARY KEY,
      auction_id TEXT NOT NULL UNIQUE REFERENCES auctions(id) ON DELETE CASCADE,
      winning_bid_id TEXT REFERENCES bids(id) ON DELETE SET NULL,
      winning_business_id TEXT REFERENCES businesses(id) ON DELETE SET NULL,
      winning_amount_cents INTEGER NOT NULL DEFAULT 0,
      platform_fee_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      settlement_status TEXT NOT NULL CHECK (
        settlement_status IN ('no_bids', 'pending_payment', 'settled', 'failed', 'disputed', 'cancelled')
      ),
      confirmed_by_admin_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      confirmed_at TEXT,
      dispute_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sponsorships (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      location_scope TEXT NOT NULL CHECK (location_scope IN ('homepage', 'industry', 'country', 'category')),
      industry_id TEXT REFERENCES industries(id) ON DELETE SET NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      country_code TEXT NOT NULL DEFAULT 'GLOBAL',
      duration_days INTEGER NOT NULL DEFAULT 30,
      price_cents INTEGER NOT NULL CHECK (price_cents > 0),
      currency TEXT NOT NULL DEFAULT 'USD',
      total_slots INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paused', 'closed')),
      description TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      sponsorship_id TEXT NOT NULL REFERENCES sponsorships(id) ON DELETE CASCADE,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      requested_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'requested' CHECK (
        status IN ('requested', 'approved', 'rejected', 'active', 'completed', 'cancelled')
      ),
      start_at TEXT,
      end_at TEXT,
      budget_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      admin_notes TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      impressions_actual INTEGER NOT NULL DEFAULT 0,
      clicks_actual INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sponsored_placements (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      auction_id TEXT REFERENCES auctions(id) ON DELETE SET NULL,
      campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
      placement_scope TEXT NOT NULL CHECK (
        placement_scope IN ('global', 'industry', 'country', 'category', 'homepage')
      ),
      industry_id TEXT REFERENCES industries(id) ON DELETE SET NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      country_code TEXT NOT NULL DEFAULT 'GLOBAL',
      label TEXT NOT NULL DEFAULT 'Sponsored',
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('scheduled', 'active', 'expired', 'removed')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS organic_rankings (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      industry_id TEXT NOT NULL REFERENCES industries(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      country_code TEXT NOT NULL,
      global_rank INTEGER NOT NULL,
      industry_rank INTEGER NOT NULL,
      country_rank INTEGER NOT NULL,
      category_rank INTEGER NOT NULL,
      score_bps INTEGER NOT NULL,
      velocity_bps INTEGER NOT NULL DEFAULT 0,
      eligibility_status TEXT NOT NULL DEFAULT 'eligible' CHECK (eligibility_status IN ('eligible', 'excluded', 'disputed')),
      dispute_notes TEXT NOT NULL DEFAULT '',
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_id TEXT REFERENCES businesses(id) ON DELETE CASCADE,
      provider TEXT NOT NULL DEFAULT 'sandbox',
      brand TEXT NOT NULL,
      last4 TEXT NOT NULL,
      exp_month INTEGER NOT NULL,
      exp_year INTEGER NOT NULL,
      provider_method_id TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      source_type TEXT NOT NULL CHECK (source_type IN ('auction_hold', 'auction_settlement', 'sponsorship')),
      source_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_payment_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
      processing_fee_cents INTEGER NOT NULL DEFAULT 0,
      platform_commission_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      status TEXT NOT NULL CHECK (
        status IN ('requires_payment_method', 'authorized', 'succeeded', 'failed', 'refunded', 'cancelled')
      ),
      payment_method_brand TEXT NOT NULL DEFAULT '',
      payment_method_last4 TEXT NOT NULL DEFAULT '',
      failure_reason TEXT NOT NULL DEFAULT '',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      processed_by_admin_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      currency TEXT NOT NULL DEFAULT 'USD',
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'requested' CHECK (
        status IN ('requested', 'approved', 'processed', 'rejected')
      ),
      created_at TEXT NOT NULL,
      processed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subtotal_cents INTEGER NOT NULL,
      tax_cents INTEGER NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      status TEXT NOT NULL CHECK (status IN ('draft', 'issued', 'paid', 'void', 'refunded')),
      line_items_json TEXT NOT NULL DEFAULT '[]',
      issued_at TEXT NOT NULL,
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      audience TEXT NOT NULL DEFAULT 'user' CHECK (audience IN ('user', 'admin')),
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      entity_type TEXT NOT NULL DEFAULT '',
      entity_id TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      email_status TEXT NOT NULL DEFAULT 'pending_adapter' CHECK (
        email_status IN ('pending_adapter', 'queued', 'sent', 'not_applicable')
      ),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL CHECK (
        event_type IN ('profile_impression', 'profile_visit', 'website_click', 'sponsored_impression', 'sponsored_click')
      ),
      country_code TEXT NOT NULL DEFAULT 'US',
      industry_id TEXT REFERENCES industries(id) ON DELETE SET NULL,
      source_surface TEXT NOT NULL DEFAULT 'directory',
      is_estimated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      previous_value_json TEXT,
      new_value_json TEXT,
      reason TEXT NOT NULL DEFAULT '',
      ip_address TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_blocks (
      id TEXT PRIMARY KEY,
      block_type TEXT NOT NULL CHECK (
        block_type IN (
          'featured_business',
          'banner',
          'featured_industry',
          'featured_category',
          'announcement',
          'editorial',
          'promotional_placement'
        )
      ),
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      target_ref TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_businesses_owner ON businesses(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_businesses_industry ON businesses(industry_id);
    CREATE INDEX IF NOT EXISTS idx_businesses_verification ON businesses(verification_status);
    CREATE INDEX IF NOT EXISTS idx_auctions_status_end ON auctions(status, end_at);
    CREATE INDEX IF NOT EXISTS idx_bids_auction_amount ON bids(auction_id, amount_cents DESC);
    CREATE INDEX IF NOT EXISTS idx_bids_business ON bids(business_id);
    CREATE INDEX IF NOT EXISTS idx_sponsored_active ON sponsored_placements(status, end_at);
    CREATE INDEX IF NOT EXISTS idx_organic_business_time ON organic_rankings(business_id, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_business ON payments(business_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, audience, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_analytics_business ON analytics_events(business_id, event_type, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_time ON audit_logs(created_at DESC);
  `)

  // Idempotent column migration for existing SQLite databases created before soft-delete support.
  const docColumns = db.prepare('PRAGMA table_info(business_documents)').all() as Array<{ name: string }>
  const columnNames = new Set(docColumns.map((col) => col.name))
  if (!columnNames.has('deleted_at')) {
    db.exec('ALTER TABLE business_documents ADD COLUMN deleted_at TEXT DEFAULT NULL')
  }
  if (!columnNames.has('delete_expires_at')) {
    db.exec('ALTER TABLE business_documents ADD COLUMN delete_expires_at TEXT DEFAULT NULL')
  }
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_business_documents_active ON business_documents(business_id, deleted_at, created_at DESC);',
  )
}

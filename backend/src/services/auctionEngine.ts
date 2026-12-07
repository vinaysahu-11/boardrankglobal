import crypto from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { getDb, runTransaction } from '../db/connection'
import { recordAuditLog } from './auditService'
import { createNotification, notifyAdmins } from './notificationService'
import {
  authorizeOrChargePayment,
  captureAuthorizedPayment,
  computeFees,
  getPaymentIntegrationStatus,
  refundCapturedPayment,
} from './paymentService'
import { calculateBps } from '../utils/crypto'

export function getPlatformSetting<T>(key: string, fallback: T, dbOverride?: DatabaseSync): T {
  const db = dbOverride ?? getDb()
  const row = db.prepare('SELECT value_json FROM platform_settings WHERE key = ?').get(key) as
    | { value_json: string }
    | undefined
  if (!row) return fallback
  try {
    return JSON.parse(row.value_json) as T
  } catch {
    return fallback
  }
}

export async function settleEndedAuction(
  auctionId: string,
  adminUserId: string | null = null,
  reason = 'Automatic server-authoritative auction close',
): Promise<{ status: string; message: string }> {
  const db = getDb()
  const now = new Date().toISOString()

  const auction = db.prepare('SELECT * FROM auctions WHERE id = ?').get(auctionId) as
    | Record<string, any>
    | undefined
  if (!auction) throw new Error('Auction not found.')

  if (auction.status === 'settled' || auction.status === 'cancelled') {
    return { status: auction.status, message: 'Auction already finalized.' }
  }

  const highestBid = db
    .prepare(`
      SELECT b.*, u.email AS submitter_email, biz.name AS business_name
      FROM bids b
      JOIN users u ON u.id = b.submitted_by_user_id
      JOIN businesses biz ON biz.id = b.business_id
      WHERE b.auction_id = ? AND b.validity = 'valid' AND b.status IN ('leading', 'payment_pending', 'won')
      ORDER BY b.amount_cents DESC, b.server_timestamp ASC
      LIMIT 1
    `)
    .get(auctionId) as Record<string, any> | undefined

  if (!highestBid) {
    runTransaction((tx) => {
      tx.prepare("UPDATE auctions SET status = 'ended', updated_at = ? WHERE id = ?").run(now, auctionId)
      tx.prepare(`
        INSERT INTO auction_results (
          id, auction_id, winning_amount_cents, platform_fee_cents, currency, settlement_status, created_at, updated_at
        ) VALUES (?, ?, 0, 0, ?, 'no_bids', ?, ?)
        ON CONFLICT(auction_id) DO UPDATE SET settlement_status = 'no_bids', updated_at = excluded.updated_at
      `).run(crypto.randomUUID(), auctionId, auction.currency, now, now)
    })
    return { status: 'ended', message: 'Closed with no bids.' }
  }

  const commissionBps = getPlatformSetting<number>('platform_commission_bps', 1200, db)
  const { processingFeeCents, platformCommissionCents } = computeFees(
    Number(highestBid.amount_cents),
    commissionBps,
  )

  const paymentRow = highestBid.payment_intent_id
    ? (db
        .prepare('SELECT * FROM payments WHERE provider_payment_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(highestBid.payment_intent_id) as Record<string, any> | undefined)
    : undefined

  // Attempt capture of authorized payment BEFORE awarding placement
  const captureResult = await captureAuthorizedPayment(
    highestBid.payment_intent_id || `sbx_pi_${highestBid.id}`,
    paymentRow?.provider || getPaymentIntegrationStatus().activeProvider,
  )

  if (!captureResult.ok) {
    runTransaction((tx) => {
      tx.prepare("UPDATE auctions SET status = 'ended', updated_at = ? WHERE id = ?").run(now, auctionId)
      tx.prepare("UPDATE bids SET status = 'payment_pending', payment_authorization_status = 'failed' WHERE id = ?").run(
        highestBid.id,
      )
      if (paymentRow) {
        tx.prepare("UPDATE payments SET status = 'failed', failure_reason = ?, updated_at = ? WHERE id = ?").run(
          captureResult.failureReason,
          now,
          paymentRow.id,
        )
      }
      tx.prepare(`
        INSERT INTO auction_results (
          id, auction_id, winning_bid_id, winning_business_id, winning_amount_cents,
          platform_fee_cents, currency, settlement_status, dispute_notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'failed', ?, ?, ?)
        ON CONFLICT(auction_id) DO UPDATE SET
          settlement_status = 'failed',
          dispute_notes = excluded.dispute_notes,
          updated_at = excluded.updated_at
      `).run(
        crypto.randomUUID(),
        auctionId,
        highestBid.id,
        highestBid.business_id,
        highestBid.amount_cents,
        platformCommissionCents,
        auction.currency,
        captureResult.failureReason,
        now,
        now,
      )
      createNotification(
        {
          recipientUserId: highestBid.submitted_by_user_id,
          eventType: 'payment_failed',
          title: 'Auction settlement payment failed',
          body: `Settlement failed for "${auction.title}": ${captureResult.failureReason}. Sponsored placement has not been activated.`,
          entityType: 'auction',
          entityId: auctionId,
        },
        tx,
      )
      notifyAdmins(
        {
          eventType: 'payment_failure',
          title: 'Auction settlement payment failed',
          body: `Business "${highestBid.business_name}" failed capture on "${auction.title}".`,
          entityType: 'auction',
          entityId: auctionId,
        },
        tx,
      )
    })
    return { status: 'ended', message: `Winner payment failed: ${captureResult.failureReason}` }
  }

  // Payment captured cleanly — settle auction, generate invoice, release losing holds, activate placement
  const losingBids = db
    .prepare("SELECT * FROM bids WHERE auction_id = ? AND id != ? AND status IN ('outbid', 'leading')")
    .all(auctionId, highestBid.id) as Array<Record<string, any>>

  for (const loser of losingBids) {
    if (loser.payment_intent_id && loser.payment_authorization_status === 'authorized') {
      await refundCapturedPayment(loser.payment_intent_id, paymentRow?.provider || 'sandbox', Number(loser.amount_cents))
    }
  }

  const endPlacementAt = new Date(
    Date.now() + Number(auction.placement_duration_days || 30) * 24 * 60 * 60 * 1000,
  ).toISOString()

  runTransaction((tx) => {
    tx.prepare(`
      UPDATE auctions
      SET status = 'settled', winning_bid_id = ?, winner_business_id = ?, updated_at = ?
      WHERE id = ?
    `).run(highestBid.id, highestBid.business_id, now, auctionId)

    tx.prepare("UPDATE bids SET status = 'won', payment_authorization_status = 'captured' WHERE id = ?").run(
      highestBid.id,
    )

    tx.prepare(
      "UPDATE bids SET status = 'lost', payment_authorization_status = 'released' WHERE auction_id = ? AND id != ?",
    ).run(auctionId, highestBid.id)

    let settlementPaymentId = paymentRow?.id as string | undefined
    if (settlementPaymentId) {
      tx.prepare(`
        UPDATE payments
        SET source_type = 'auction_settlement',
            status = 'succeeded',
            processing_fee_cents = ?,
            platform_commission_cents = ?,
            updated_at = ?
        WHERE id = ?
      `).run(processingFeeCents, platformCommissionCents, now, settlementPaymentId)
    } else {
      settlementPaymentId = crypto.randomUUID()
      tx.prepare(`
        INSERT INTO payments (
          id, user_id, business_id, source_type, source_id, provider, provider_payment_id,
          amount_cents, processing_fee_cents, platform_commission_cents, currency, status,
          payment_method_brand, payment_method_last4, metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'auction_settlement', ?, ?, ?, ?, ?, ?, ?, 'succeeded', 'Card', '4242', ?, ?, ?)
      `).run(
        settlementPaymentId,
        highestBid.submitted_by_user_id,
        highestBid.business_id,
        auctionId,
        captureResult.provider,
        captureResult.providerPaymentId,
        highestBid.amount_cents,
        processingFeeCents,
        platformCommissionCents,
        auction.currency,
        JSON.stringify({ auctionTitle: auction.title, bidId: highestBid.id }),
        now,
        now,
      )
    }

    // Release payment holds for non-winning bidders
    tx.prepare(`
      UPDATE payments
      SET status = 'cancelled', updated_at = ?
      WHERE source_type = 'auction_hold' AND source_id = ? AND id != ? AND status = 'authorized'
    `).run(now, auctionId, settlementPaymentId)

    // Issue invoice if not already issued
    const existingInvoice = tx.prepare('SELECT id FROM invoices WHERE payment_id = ?').get(settlementPaymentId)
    if (!existingInvoice) {
      const invoiceNumber = `BRG-INV-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`
      tx.prepare(`
        INSERT INTO invoices (
          id, invoice_number, payment_id, business_id, user_id,
          subtotal_cents, tax_cents, total_cents, currency, status, line_items_json, issued_at, paid_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'paid', ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        invoiceNumber,
        settlementPaymentId,
        highestBid.business_id,
        highestBid.submitted_by_user_id,
        highestBid.amount_cents,
        highestBid.amount_cents,
        auction.currency,
        JSON.stringify([
          {
            description: `Sponsored Ranking Auction Settlement: ${auction.title}`,
            placement: auction.placement_label,
            durationDays: auction.placement_duration_days,
            amountCents: highestBid.amount_cents,
          },
        ]),
        now,
        now,
      )
    }

    tx.prepare(`
      INSERT INTO auction_results (
        id, auction_id, winning_bid_id, winning_business_id, winning_amount_cents,
        platform_fee_cents, currency, settlement_status, confirmed_by_admin_id, confirmed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'settled', ?, ?, ?, ?)
      ON CONFLICT(auction_id) DO UPDATE SET
        winning_bid_id = excluded.winning_bid_id,
        winning_business_id = excluded.winning_business_id,
        winning_amount_cents = excluded.winning_amount_cents,
        platform_fee_cents = excluded.platform_fee_cents,
        settlement_status = 'settled',
        confirmed_by_admin_id = COALESCE(excluded.confirmed_by_admin_id, auction_results.confirmed_by_admin_id),
        confirmed_at = excluded.confirmed_at,
        updated_at = excluded.updated_at
    `).run(
      crypto.randomUUID(),
      auctionId,
      highestBid.id,
      highestBid.business_id,
      highestBid.amount_cents,
      platformCommissionCents,
      auction.currency,
      adminUserId,
      now,
      now,
      now,
    )

    // Activate Sponsored Placement ONLY after settlement succeeds
    const existingPlacement = tx
      .prepare('SELECT id FROM sponsored_placements WHERE auction_id = ?')
      .get(auctionId)
    if (!existingPlacement) {
      tx.prepare(`
        INSERT INTO sponsored_placements (
          id, business_id, auction_id, campaign_id, placement_scope,
          industry_id, category_id, country_code, label, start_at, end_at, status, created_at
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'Sponsored', ?, ?, 'active', ?)
      `).run(
        crypto.randomUUID(),
        highestBid.business_id,
        auctionId,
        auction.placement_type,
        auction.industry_id,
        auction.category_id,
        auction.country_code,
        now,
        endPlacementAt,
        now,
      )
    }

    createNotification(
      {
        recipientUserId: highestBid.submitted_by_user_id,
        eventType: 'auction_won',
        title: `Auction won: ${auction.title}`,
        body: `Your winning bid of ${(highestBid.amount_cents / 100).toFixed(2)} ${auction.currency} settled and your Sponsored placement is now active.`,
        entityType: 'auction',
        entityId: auctionId,
      },
      tx,
    )
    createNotification(
      {
        recipientUserId: highestBid.submitted_by_user_id,
        eventType: 'sponsored_placement_activated',
        title: 'Sponsored placement activated',
        body: `${auction.placement_label} is active until ${endPlacementAt.slice(0, 10)}.`,
        entityType: 'business',
        entityId: highestBid.business_id,
      },
      tx,
    )

    const notifiedLosers = new Set<string>()
    for (const loser of losingBids) {
      if (notifiedLosers.has(loser.submitted_by_user_id)) continue
      notifiedLosers.add(loser.submitted_by_user_id)
      createNotification(
        {
          recipientUserId: loser.submitted_by_user_id,
          eventType: 'auction_lost',
          title: `Auction closed: ${auction.title}`,
          body: 'Another bidder won this auction. Your payment authorization hold has been released.',
          entityType: 'auction',
          entityId: auctionId,
        },
        tx,
      )
    }

    if (adminUserId) {
      recordAuditLog(
        {
          actorUserId: adminUserId,
          actorRole: 'ADMIN',
          action: 'AUCTION_SETTLED',
          entityType: 'auction',
          entityId: auctionId,
          previousValue: { status: auction.status },
          newValue: { status: 'settled', winningBidId: highestBid.id, amountCents: highestBid.amount_cents },
          reason,
        },
        tx,
      )
    }
  })

  return { status: 'settled', message: 'Auction settled and sponsored placement activated.' }
}

export async function syncAuctionLifecycle(): Promise<void> {
  const db = getDb()
  const now = new Date().toISOString()

  // Promote scheduled auctions whose start time has arrived
  db.prepare(`
    UPDATE auctions
    SET status = 'live', updated_at = ?
    WHERE status = 'scheduled' AND start_at <= ? AND end_at > ?
  `).run(now, now, now)

  // Expire outdated sponsored placements
  db.prepare(`
    UPDATE sponsored_placements
    SET status = 'expired'
    WHERE status = 'active' AND end_at <= ?
  `).run(now)

  // Close live or scheduled auctions whose end_at has passed
  const expiredAuctions = db
    .prepare("SELECT id FROM auctions WHERE status IN ('live', 'scheduled') AND end_at <= ?")
    .all(now) as Array<{ id: string }>

  for (const row of expiredAuctions) {
    await settleEndedAuction(row.id)
  }
}

export interface PlaceBidInput {
  auctionId: string
  businessId: string
  userId: string
  amountCents: number
  idempotencyKey: string
  paymentMethodId?: string
}

export async function placeBidAtomic(input: PlaceBidInput) {
  await syncAuctionLifecycle()
  const db = getDb()
  const now = new Date().toISOString()

  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw Object.assign(new Error('Bid amount must be a positive integer in minor currency units.'), { statusCode: 400 })
  }

  // Idempotency short-circuit before charging payment
  const duplicate = db
    .prepare('SELECT * FROM bids WHERE auction_id = ? AND business_id = ? AND idempotency_key = ?')
    .get(input.auctionId, input.businessId, input.idempotencyKey) as Record<string, any> | undefined
  if (duplicate) {
    return { bid: duplicate, duplicate: true }
  }

  const preAuction = db.prepare('SELECT * FROM auctions WHERE id = ?').get(input.auctionId) as
    | Record<string, any>
    | undefined
  if (!preAuction) {
    throw Object.assign(new Error('Auction not found.'), { statusCode: 404 })
  }
  if (preAuction.status !== 'live') {
    throw Object.assign(new Error(`Auction is currently ${preAuction.status} and not accepting bids.`), {
      statusCode: 409,
    })
  }
  if (preAuction.start_at > now || preAuction.end_at <= now) {
    throw Object.assign(new Error('Auction is outside its active server-authoritative bidding window.'), {
      statusCode: 409,
    })
  }

  const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(input.businessId) as
    | Record<string, any>
    | undefined
  if (!business) {
    throw Object.assign(new Error('Business not found.'), { statusCode: 404 })
  }

  const globalRequireVerified = getPlatformSetting<boolean>('auction_require_verified', true, db)
  const requiresVerification = Boolean(preAuction.require_verified) && globalRequireVerified
  if (business.verification_status === 'suspended') {
    throw Object.assign(new Error('Suspended businesses cannot participate in auctions.'), { statusCode: 403 })
  }
  if (requiresVerification && business.verification_status !== 'verified') {
    throw Object.assign(
      new Error('Business verification is required before participating in this auction.'),
      { statusCode: 403 },
    )
  }

  const minRequired =
    Number(preAuction.current_highest_bid_cents) > 0
      ? Number(preAuction.current_highest_bid_cents) + Number(preAuction.min_increment_cents)
      : Number(preAuction.starting_bid_cents)

  if (input.amountCents < minRequired) {
    throw Object.assign(
      new Error(`Bid must be at least ${(minRequired / 100).toFixed(2)} ${preAuction.currency}.`),
      { statusCode: 400 },
    )
  }

  // Resolve payment method (either selected saved method or default method for user)
  const paymentMethod = (input.paymentMethodId
    ? db
        .prepare('SELECT * FROM payment_methods WHERE id = ? AND user_id = ?')
        .get(input.paymentMethodId, input.userId)
    : db
        .prepare('SELECT * FROM payment_methods WHERE user_id = ? ORDER BY is_default DESC, created_at DESC LIMIT 1')
        .get(input.userId)) as Record<string, any> | undefined

  if (!paymentMethod) {
    throw Object.assign(
      new Error('A valid payment authorization method is required before placing a bid.'),
      { statusCode: 402 },
    )
  }

  // Authorize payment guarantee outside SQLite transaction lock
  const authResult = await authorizeOrChargePayment(
    {
      amountCents: input.amountCents,
      currency: preAuction.currency,
      paymentMethodId: paymentMethod.provider_method_id,
      cardLast4: paymentMethod.last4,
      cardBrand: paymentMethod.brand,
      description: `BRG Auction Bid Hold: ${preAuction.title}`,
      metadata: { auctionId: input.auctionId, businessId: input.businessId },
    },
    false,
  )

  if (!authResult.ok) {
    db.prepare(`
      INSERT INTO payments (
        id, user_id, business_id, source_type, source_id, provider, provider_payment_id,
        amount_cents, processing_fee_cents, platform_commission_cents, currency, status,
        payment_method_brand, payment_method_last4, failure_reason, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, 'auction_hold', ?, ?, ?, ?, 0, 0, ?, 'failed', ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      input.userId,
      input.businessId,
      input.auctionId,
      authResult.provider,
      authResult.providerPaymentId,
      input.amountCents,
      preAuction.currency,
      paymentMethod.brand,
      paymentMethod.last4,
      authResult.failureReason,
      JSON.stringify({ reason: 'bid_authorization_failed' }),
      now,
      now,
    )
    createNotification({
      recipientUserId: input.userId,
      eventType: 'payment_failed',
      title: 'Bid payment authorization failed',
      body: authResult.failureReason,
      entityType: 'auction',
      entityId: input.auctionId,
    })
    throw Object.assign(new Error(authResult.failureReason || 'Payment authorization failed.'), {
      statusCode: 402,
    })
  }

  // Execute atomic state transition inside BEGIN IMMEDIATE
  try {
    const result = runTransaction((tx) => {
      const txNow = new Date().toISOString()
      const existingDup = tx
        .prepare('SELECT * FROM bids WHERE auction_id = ? AND business_id = ? AND idempotency_key = ?')
        .get(input.auctionId, input.businessId, input.idempotencyKey) as Record<string, any> | undefined
      if (existingDup) {
        return { bid: existingDup, duplicate: true, releaseNewAuth: true }
      }

      const auction = tx.prepare('SELECT * FROM auctions WHERE id = ?').get(input.auctionId) as
        | Record<string, any>
        | undefined
      if (!auction || auction.status !== 'live' || auction.end_at <= txNow) {
        throw Object.assign(new Error('Auction closed before bid could be recorded.'), { statusCode: 409 })
      }

      const txMinRequired =
        Number(auction.current_highest_bid_cents) > 0
          ? Number(auction.current_highest_bid_cents) + Number(auction.min_increment_cents)
          : Number(auction.starting_bid_cents)
      if (input.amountCents < txMinRequired) {
        throw Object.assign(
          new Error(`Another bidder raised the minimum eligible bid to ${(txMinRequired / 100).toFixed(2)} ${auction.currency}.`),
          { statusCode: 409 },
        )
      }

      // Ensure participant record exists
      tx.prepare(`
        INSERT OR IGNORE INTO auction_participants (id, auction_id, business_id, registered_by_user_id, status, created_at)
        VALUES (?, ?, ?, ?, 'eligible', ?)
      `).run(crypto.randomUUID(), input.auctionId, input.businessId, input.userId, txNow)

      // Mark previous leading bid as outbid and notify previous leader
      const prevLeader = tx
        .prepare("SELECT * FROM bids WHERE auction_id = ? AND status = 'leading' ORDER BY amount_cents DESC LIMIT 1")
        .get(input.auctionId) as Record<string, any> | undefined

      if (prevLeader) {
        tx.prepare("UPDATE bids SET status = 'outbid' WHERE id = ?").run(prevLeader.id)
        if (prevLeader.submitted_by_user_id !== input.userId) {
          createNotification(
            {
              recipientUserId: prevLeader.submitted_by_user_id,
              eventType: 'bid_outbid',
              title: `You were outbid on ${auction.title}`,
              body: `A new leading bid of ${(input.amountCents / 100).toFixed(2)} ${auction.currency} has been placed.`,
              entityType: 'auction',
              entityId: input.auctionId,
            },
            tx,
          )
        }
      }

      const bidId = crypto.randomUUID()
      tx.prepare(`
        INSERT INTO bids (
          id, auction_id, business_id, submitted_by_user_id, idempotency_key,
          amount_cents, currency, payment_authorization_status, payment_intent_id,
          validity, status, server_timestamp, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'authorized', ?, 'valid', 'leading', ?, ?)
      `).run(
        bidId,
        input.auctionId,
        input.businessId,
        input.userId,
        input.idempotencyKey,
        input.amountCents,
        auction.currency,
        authResult.providerPaymentId,
        txNow,
        txNow,
      )

      const commissionBps = getPlatformSetting<number>('platform_commission_bps', 1200, tx)
      const expectedCommission = calculateBps(input.amountCents, commissionBps)
      tx.prepare(`
        INSERT INTO payments (
          id, user_id, business_id, source_type, source_id, provider, provider_payment_id,
          amount_cents, processing_fee_cents, platform_commission_cents, currency, status,
          payment_method_brand, payment_method_last4, metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'auction_hold', ?, ?, ?, ?, 0, ?, ?, 'authorized', ?, ?, ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        input.userId,
        input.businessId,
        input.auctionId,
        authResult.provider,
        authResult.providerPaymentId,
        input.amountCents,
        expectedCommission,
        auction.currency,
        paymentMethod.brand,
        paymentMethod.last4,
        JSON.stringify({ bidId, auctionTitle: auction.title }),
        txNow,
        txNow,
      )

      tx.prepare(`
        UPDATE auctions
        SET current_highest_bid_cents = ?, winning_bid_id = ?, winner_business_id = ?, updated_at = ?
        WHERE id = ?
      `).run(input.amountCents, bidId, input.businessId, txNow, input.auctionId)

      createNotification(
        {
          recipientUserId: input.userId,
          eventType: 'bid_submitted',
          title: `Leading bid placed on ${auction.title}`,
          body: `Your bid of ${(input.amountCents / 100).toFixed(2)} ${auction.currency} is currently leading.`,
          entityType: 'auction',
          entityId: input.auctionId,
        },
        tx,
      )

      const insertedBid = tx.prepare('SELECT * FROM bids WHERE id = ?').get(bidId) as Record<string, any>
      return { bid: insertedBid, duplicate: false, releaseNewAuth: false }
    })

    if (result.releaseNewAuth) {
      await refundCapturedPayment(authResult.providerPaymentId, authResult.provider, input.amountCents)
    }

    return { bid: result.bid, duplicate: result.duplicate }
  } catch (error) {
    // Release the payment authorization if the atomic SQLite commit rejected (e.g. concurrent outbid)
    await refundCapturedPayment(authResult.providerPaymentId, authResult.provider, input.amountCents)
    throw error
  }
}

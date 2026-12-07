import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brg-test-'))
process.env.DATABASE_PATH = path.join(tmpDir, 'test.sqlite')
process.env.UPLOAD_DIR = path.join(tmpDir, 'uploads')
process.env.SESSION_SECRET = 'integration-test-secret-key-32-chars'
process.env.ADMIN_SEED_EMAIL = 'superadmin@boardrankglobal.test'
process.env.ADMIN_SEED_PASSWORD = 'SuperSecureAdminPassword!2026'
process.env.SEED_DEMO_DATA = 'true'

import { closeDb, getDb } from '../db/connection'
import { createApp } from '../server'

let server: Server
let baseUrl = ''
let userAToken = ''
let userBToken = ''
let adminToken = ''
let contentAdminToken = ''
let businessAId = ''
let businessBId = ''
let auctionId = ''

async function api(pathname: string, options: RequestInit & { token?: string } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  const res = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers,
  })
  const text = await res.text()
  let body: any = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  return { status: res.status, body }
}

before(async () => {
  const app = createApp()
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number }
      baseUrl = `http://127.0.0.1:${addr.port}`
      resolve()
    })
  })
})

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  closeDb()
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

test('1. Health check and 22-industry 5-level taxonomy seed', async () => {
  const health = await api('/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.body.industriesCount, 22)

  const tax = await api('/api/public/taxonomy')
  assert.equal(tax.status, 200)
  assert.equal(tax.body.industries.length, 22)
  assert.ok(tax.body.categories.length > 10)
  assert.ok(tax.body.subcategories.length > 10)
  assert.ok(tax.body.specializations.length > 10)
  assert.ok(tax.body.businessTypes.length > 10)
})

test('2. Registration creates USER only, Admin login works, and RBAC blocks unauthorized routes', async () => {
  const regA = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: 'alice@enterprise.test',
      password: 'Password123!',
      fullName: 'Alice Founder',
      countryCode: 'US',
      role: 'SUPER_ADMIN', // Attempted escalation must be ignored
    }),
  })
  assert.equal(regA.status, 201)
  assert.deepEqual(regA.body.user.roles, ['USER'])
  assert.equal(regA.body.user.isAdmin, false)
  userAToken = regA.body.token

  const regB = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: 'bob@enterprise.test',
      password: 'Password123!',
      fullName: 'Bob Director',
      countryCode: 'DE',
    }),
  })
  assert.equal(regB.status, 201)
  userBToken = regB.body.token

  // Non-admin cannot access /api/admin/overview
  const blocked = await api('/api/admin/overview', { token: userAToken })
  assert.equal(blocked.status, 403)

  // Seeded Super Admin login
  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'superadmin@boardrankglobal.test',
      password: 'SuperSecureAdminPassword!2026',
    }),
  })
  assert.equal(adminLogin.status, 200)
  assert.equal(adminLogin.body.user.isAdmin, true)
  adminToken = adminLogin.body.token

  // Create a CONTENT_MANAGER user and verify fine-grained RBAC rejects /api/admin/finance
  await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: 'content@boardrankglobal.test',
      password: 'Password123!',
      fullName: 'Content Editor',
      countryCode: 'GB',
    }),
  })
  await api('/api/admin/roles/assign', {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ email: 'content@boardrankglobal.test', role: 'CONTENT_MANAGER' }),
  })
  const contentLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'content@boardrankglobal.test', password: 'Password123!' }),
  })
  contentAdminToken = contentLogin.body.token

  const contentFinance = await api('/api/admin/finance', { token: contentAdminToken })
  assert.equal(contentFinance.status, 403)
  const contentBlocks = await api('/api/admin/content', { token: contentAdminToken })
  assert.equal(contentBlocks.status, 200)
})

test('3. Business creation, cross-tenant privacy isolation, and admin verification flow', async () => {
  const createA = await api('/api/dashboard/businesses', {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({
      name: 'Alice Quantum Systems',
      legalName: 'Alice Quantum Inc.',
      countryCode: 'US',
      industryId: 'ind_technology',
      description: 'Enterprise quantum simulation vendor.',
      website: 'https://alicequantum.example.com',
    }),
  })
  assert.equal(createA.status, 201)
  businessAId = createA.body.business.id
  assert.equal(createA.body.business.verification_status, 'not_submitted')

  const createB = await api('/api/dashboard/businesses', {
    method: 'POST',
    token: userBToken,
    body: JSON.stringify({
      name: 'Bob Robotics GmbH',
      countryCode: 'DE',
      industryId: 'ind_technology',
    }),
  })
  assert.equal(createB.status, 201)
  businessBId = createB.body.business.id

  // User B must NOT access User A's private business details
  const crossAccess = await api(`/api/dashboard/businesses/${businessAId}`, { token: userBToken })
  assert.equal(crossAccess.status, 403)

  // Submit verification for Business A and verify Admin queue approves it
  const sub = await api(`/api/dashboard/businesses/${businessAId}/submit-verification`, {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({}),
  })
  assert.equal(sub.status, 200)
  assert.equal(sub.body.business.verification_status, 'pending')

  const approveA = await api(`/api/admin/verifications/${businessAId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ decision: 'approve', notes: 'Corporate registry confirmed.' }),
  })
  assert.equal(approveA.status, 200)
  assert.equal(approveA.body.business.verification_status, 'verified')

  // Also verify Business B so both can compete in auctions
  await api(`/api/dashboard/businesses/${businessBId}/submit-verification`, {
    method: 'POST',
    token: userBToken,
    body: JSON.stringify({}),
  })
  await api(`/api/admin/verifications/${businessBId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ decision: 'approve', notes: 'Verified GmbH.' }),
  })
})

test('4. Auction creation, verification gate, payment failure guard, concurrent bids, and settlement', async () => {
  // Create a third unverified business for User A to test verification enforcement
  const unverifiedBiz = await api('/api/dashboard/businesses', {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({
      name: 'Unverified Venture LLC',
      countryCode: 'US',
      industryId: 'ind_technology',
    }),
  })
  const unverifiedId = unverifiedBiz.body.business.id

  // Add valid payment method for User A and User B, plus a failing card (last4=0002)
  const pmA = await api('/api/dashboard/payment-methods', {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({ brand: 'Visa', last4: '4242', expMonth: 12, expYear: 2029 }),
  })
  assert.equal(pmA.status, 201)

  const pmFail = await api('/api/dashboard/payment-methods', {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({ brand: 'Mastercard', last4: '0002', expMonth: 12, expYear: 2029 }),
  })
  const pmFailId = pmFail.body.paymentMethod.id

  await api('/api/dashboard/payment-methods', {
    method: 'POST',
    token: userBToken,
    body: JSON.stringify({ brand: 'Visa', last4: '8888', expMonth: 10, expYear: 2030 }),
  })

  // Admin creates a live auction
  const startAt = new Date(Date.now() - 60_000).toISOString()
  const endAt = new Date(Date.now() + 3_600_000).toISOString()
  const createAuc = await api('/api/admin/auctions', {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({
      title: 'Test Tech Placement Auction',
      industryId: 'ind_technology',
      countryCode: 'GLOBAL',
      placementType: 'industry',
      placementLabel: 'Sponsored #1 — Tech Test',
      placementDurationDays: 30,
      startAt,
      endAt,
      startingBidCents: 100000,
      minIncrementCents: 10000,
      requireVerified: true,
      status: 'live',
    }),
  })
  assert.equal(createAuc.status, 201)
  auctionId = createAuc.body.auction.id

  // Unverified business is blocked
  const unverifiedAttempt = await api(`/api/dashboard/auctions/${auctionId}/bids`, {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({
      businessId: unverifiedId,
      amountCents: 100000,
      idempotencyKey: 'unverified-1',
    }),
  })
  assert.equal(unverifiedAttempt.status, 403)

  // Declined payment card does NOT place a bid
  const declinedAttempt = await api(`/api/dashboard/auctions/${auctionId}/bids`, {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({
      businessId: businessAId,
      amountCents: 100000,
      paymentMethodId: pmFailId,
      idempotencyKey: 'fail-card-1',
    }),
  })
  assert.equal(declinedAttempt.status, 402)

  // Valid bid from User A
  const bidA = await api(`/api/dashboard/auctions/${auctionId}/bids`, {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({
      businessId: businessAId,
      amountCents: 100000,
      paymentMethodId: pmA.body.paymentMethod.id,
      idempotencyKey: 'bid-a-1000',
    }),
  })
  assert.equal(bidA.status, 201)
  assert.equal(bidA.body.bid.status, 'leading')

  // Duplicate idempotency key returns existing bid instead of creating duplicate
  const dupBidA = await api(`/api/dashboard/auctions/${auctionId}/bids`, {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({
      businessId: businessAId,
      amountCents: 100000,
      paymentMethodId: pmA.body.paymentMethod.id,
      idempotencyKey: 'bid-a-1000',
    }),
  })
  assert.equal(dupBidA.status, 200)
  assert.equal(dupBidA.body.duplicate, true)

  // Concurrent equal bids from User B and User A -> only ONE wins at that amount, other gets 409 conflict
  const [c1, c2] = await Promise.all([
    api(`/api/dashboard/auctions/${auctionId}/bids`, {
      method: 'POST',
      token: userBToken,
      body: JSON.stringify({
        businessId: businessBId,
        amountCents: 110000,
        idempotencyKey: 'concurrent-b-1100',
      }),
    }),
    api(`/api/dashboard/auctions/${auctionId}/bids`, {
      method: 'POST',
      token: userAToken,
      body: JSON.stringify({
        businessId: businessAId,
        amountCents: 110000,
        paymentMethodId: pmA.body.paymentMethod.id,
        idempotencyKey: 'concurrent-a-1100',
      }),
    }),
  ])
  const statuses = [c1.status, c2.status].sort()
  assert.equal(statuses[0], 201)
  assert.ok(statuses[1] === 400 || statuses[1] === 409)

  // Close & settle auction as Admin
  const closeRes = await api(`/api/admin/auctions/${auctionId}/action`, {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ action: 'close', reason: 'Integration test settlement' }),
  })
  assert.equal(closeRes.status, 200)
  assert.equal(closeRes.body.auction.status, 'settled')

  // Sponsored placement is active, and organic_rankings remains separate
  const pubRankings = await api('/api/public/rankings')
  assert.equal(pubRankings.status, 200)
  assert.ok(pubRankings.body.sponsoredPlacements.some((sp: any) => sp.auction_id === auctionId))

  // Verify taxonomy safe deletion protection refuses deleting Technology while in use
  const delTech = await api('/api/admin/taxonomy/industries/ind_technology', {
    method: 'DELETE',
    token: adminToken,
    body: JSON.stringify({}),
  })
  assert.equal(delTech.status, 409)

  // Verify audit logs recorded admin actions
  const auditLogs = await api('/api/admin/audit-logs', { token: adminToken })
  assert.equal(auditLogs.status, 200)
  assert.ok(auditLogs.body.logs.some((l: any) => l.action === 'AUCTION_SETTLED'))
  assert.ok(auditLogs.body.logs.some((l: any) => l.action === 'VERIFICATION_APPROVED'))

  // Ensure expired sponsored placements are automatically transitioned to expired
  const db = getDb()
  db.prepare("UPDATE sponsored_placements SET end_at = ? WHERE auction_id = ?").run(
    new Date(Date.now() - 5000).toISOString(),
    auctionId,
  )
  const afterExpiry = await api('/api/public/rankings')
  assert.equal(afterExpiry.body.sponsoredPlacements.some((sp: any) => sp.auction_id === auctionId), false)
})

test('5. Sponsorship campaign workflow, invoice download, and refund revocation', async () => {
  // Admin creates a fixed-price sponsorship package
  const createPkg = await api('/api/admin/sponsorships', {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({
      title: 'US Tech Index Partner',
      locationScope: 'country',
      industryId: 'ind_technology',
      countryCode: 'US',
      durationDays: 14,
      priceCents: 150000,
      currency: 'USD',
      totalSlots: 2,
      description: 'US country-level tech directory spotlight.',
    }),
  })
  assert.equal(createPkg.status, 201)
  const sponsorshipId = createPkg.body.sponsorship.id

  // User A submits campaign request
  const reqCampaign = await api('/api/dashboard/campaigns', {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({
      sponsorshipId,
      businessId: businessAId,
      title: 'Alice Q4 US Spotlight',
    }),
  })
  assert.equal(reqCampaign.status, 201)
  const campaignId = reqCampaign.body.campaign.id

  // Approving while default card is failing (0002) returns 402 and does NOT activate placement
  const declinedCamp = await api(`/api/admin/campaigns/${campaignId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ decision: 'approve', notes: 'Should fail charge' }),
  })
  assert.equal(declinedCamp.status, 402)

  // Remove failing card so Visa 4242 is used, then approve campaign -> captures payment, generates invoice, activates placement
  const initialPays = await api('/api/dashboard/payments', { token: userAToken })
  const failPm = initialPays.body.paymentMethods.find((m: any) => m.last4 === '0002')
  assert.ok(failPm)
  const delPm = await api(`/api/dashboard/payment-methods/${failPm.id}`, {
    method: 'DELETE',
    token: userAToken,
  })
  assert.equal(delPm.status, 200)

  const approveCamp = await api(`/api/admin/campaigns/${campaignId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ decision: 'approve', notes: 'Approved for US directory' }),
  })
  assert.equal(approveCamp.status, 200)

  const paymentsA = await api('/api/dashboard/payments', { token: userAToken })
  assert.equal(paymentsA.status, 200)
  const sponPay = paymentsA.body.payments.find((p: any) => p.source_type === 'sponsorship' && p.source_id === campaignId)
  assert.ok(sponPay)
  assert.equal(sponPay.status, 'succeeded')

  const invoicesA = await api('/api/dashboard/invoices', { token: userAToken })
  assert.equal(invoicesA.status, 200)
  assert.ok(invoicesA.body.invoices.length >= 1)

  const pubBeforeRefund = await api('/api/public/rankings')
  assert.ok(pubBeforeRefund.body.sponsoredPlacements.some((sp: any) => sp.campaign_id === campaignId))

  // User A requests refund -> Admin approves & processes -> linked placement is removed
  const reqRefund = await api('/api/dashboard/refunds', {
    method: 'POST',
    token: userAToken,
    body: JSON.stringify({
      paymentId: sponPay.id,
      reason: 'Campaign rescheduled to Q1',
    }),
  })
  assert.equal(reqRefund.status, 201)
  const refundId = reqRefund.body.refund.id

  const procRefund = await api(`/api/admin/refunds/${refundId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ decision: 'approve_and_process' }),
  })
  assert.equal(procRefund.status, 200)

  const pubAfterRefund = await api('/api/public/rankings')
  assert.equal(pubAfterRefund.body.sponsoredPlacements.some((sp: any) => sp.campaign_id === campaignId), false)

  const csvRes = await fetch(`${baseUrl}/api/admin/reports/export`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  })
  assert.equal(csvRes.status, 200)
  const csvText = await csvRes.text()
  assert.ok(csvText.includes('sponsorship'))
})

test('6. Password reset revokes old sessions and user suspension blocks access', async () => {
  // User B requests reset token and resets password
  const forgotRes = await api('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email: 'bob@enterprise.test' }),
  })
  assert.equal(forgotRes.status, 200)
  const resetToken = forgotRes.body.developmentResetToken
  assert.ok(resetToken)

  const resetRes = await api('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token: resetToken, newPassword: 'NewBobPassword!2026' }),
  })
  assert.equal(resetRes.status, 200)

  // Previous session token must now be revoked
  const staleCheck = await api('/api/auth/me', { token: userBToken })
  assert.equal(staleCheck.status, 401)

  // New password signs in cleanly
  const newLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'bob@enterprise.test', password: 'NewBobPassword!2026' }),
  })
  assert.equal(newLogin.status, 200)
  const freshBobToken = newLogin.body.token
  const bobUserId = newLogin.body.user.id

  // Admin suspends Bob -> fresh session is immediately blocked
  const suspendRes = await api(`/api/admin/users/${bobUserId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: JSON.stringify({ status: 'suspended', reason: 'Compliance hold' }),
  })
  assert.equal(suspendRes.status, 200)

  const suspendedMe = await api('/api/auth/me', { token: freshBobToken })
  assert.equal(suspendedMe.status, 401)
})

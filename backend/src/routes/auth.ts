import crypto from 'node:crypto'
import { Router } from 'express'
import { env } from '../config/env'
import { getDb, runTransaction } from '../db/connection'
import {
  requireAuth,
  SESSION_COOKIE_NAME,
  type PlatformRole,
} from '../middleware/auth'
import { createRateLimiter } from '../middleware/rateLimit'
import { recordAuditLog } from '../services/auditService'
import { notifyAdmins } from '../services/notificationService'
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../utils/crypto'

const router = Router()

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  keyPrefix: 'auth',
})

function setSessionCookie(res: any, token: string): void {
  const maxAgeMs = env.sessionTtlHours * 60 * 60 * 1000
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: maxAgeMs,
    path: '/',
  })
}

function buildUserResponse(userId: string) {
  const db = getDb()
  const user = db
    .prepare('SELECT id, email, full_name, country_code, status, email_verified, last_login_at, created_at FROM users WHERE id = ?')
    .get(userId) as Record<string, any> | undefined
  if (!user) return null
  const roles = db
    .prepare('SELECT role FROM user_roles WHERE user_id = ?')
    .all(userId) as Array<{ role: PlatformRole }>

  const roleList = roles.map((r) => r.role)
  const isAdmin = roleList.some((r) => r !== 'USER')
  const unreadNotifications = db
    .prepare(
      isAdmin
        ? "SELECT COUNT(*) as c FROM notifications WHERE is_read = 0 AND (recipient_user_id = ? OR audience = 'admin')"
        : "SELECT COUNT(*) as c FROM notifications WHERE is_read = 0 AND recipient_user_id = ? AND audience = 'user'",
    )
    .get(userId) as { c: number }

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    countryCode: user.country_code,
    status: user.status,
    emailVerified: Boolean(user.email_verified),
    roles: roleList,
    isAdmin,
    unreadNotifications: unreadNotifications.c,
    lastLoginAt: user.last_login_at,
    createdAt: user.created_at,
  }
}

router.post('/register', authLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  const fullName = String(req.body?.fullName || '').trim()
  const countryCode = String(req.body?.countryCode || 'US').trim().toUpperCase().slice(0, 8) || 'US'

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' })
    return
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' })
    return
  }
  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name is required.' })
    return
  }

  const db = getDb()
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' })
    return
  }

  const now = new Date().toISOString()
  const userId = crypto.randomUUID()
  const sessionToken = generateOpaqueToken()
  const sessionExpiresAt = new Date(Date.now() + env.sessionTtlHours * 60 * 60 * 1000).toISOString()

  runTransaction((tx) => {
    tx.prepare(`
      INSERT INTO users (id, email, password_hash, full_name, country_code, status, email_verified, last_login_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', 0, ?, ?, ?)
    `).run(userId, email, hashPassword(password), fullName, countryCode, now, now, now)

    // Public registration is strictly scoped to standard business USER role.
    tx.prepare(`
      INSERT INTO user_roles (id, user_id, role, assigned_by, created_at)
      VALUES (?, ?, 'USER', ?, ?)
    `).run(crypto.randomUUID(), userId, userId, now)

    // Attach any pending business team invitations matching this email
    tx.prepare(`
      UPDATE business_members
      SET user_id = ?, status = 'active', updated_at = ?
      WHERE invited_email = ? AND status = 'invited'
    `).run(userId, now, email)

    tx.prepare(`
      INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      userId,
      hashToken(sessionToken),
      req.ip || null,
      String(req.headers['user-agent'] || '').slice(0, 200),
      sessionExpiresAt,
      now,
    )

    notifyAdmins(
      {
        eventType: 'user_registered',
        title: 'New business user registered',
        body: `${fullName} (${email}, ${countryCode}) created a BOARDRANK GLOBAL account.`,
        entityType: 'user',
        entityId: userId,
      },
      tx,
    )
  })

  setSessionCookie(res, sessionToken)
  res.status(201).json({
    token: sessionToken,
    user: buildUserResponse(userId),
  })
})

router.post('/login', authLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' })
    return
  }

  const db = getDb()
  const user = db
    .prepare('SELECT id, email, password_hash, status FROM users WHERE email = ?')
    .get(email) as { id: string; email: string; password_hash: string; status: string } | undefined

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' })
    return
  }

  if (user.status !== 'active') {
    res.status(403).json({ error: `Account is currently ${user.status}. Please contact support.` })
    return
  }

  const now = new Date().toISOString()
  const sessionToken = generateOpaqueToken()
  const sessionExpiresAt = new Date(Date.now() + env.sessionTtlHours * 60 * 60 * 1000).toISOString()

  const roles = db
    .prepare('SELECT role FROM user_roles WHERE user_id = ?')
    .all(user.id) as Array<{ role: PlatformRole }>

  runTransaction((tx) => {
    tx.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(now, now, user.id)
    tx.prepare(`
      INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      user.id,
      hashToken(sessionToken),
      req.ip || null,
      String(req.headers['user-agent'] || '').slice(0, 200),
      sessionExpiresAt,
      now,
    )

    if (roles.some((r) => r.role !== 'USER')) {
      recordAuditLog(
        {
          actorUserId: user.id,
          actorRole: roles.map((r) => r.role).join(','),
          action: 'ADMIN_LOGIN',
          entityType: 'user',
          entityId: user.id,
          ipAddress: req.ip || null,
        },
        tx,
      )
    }
  })

  setSessionCookie(res, sessionToken)
  res.json({
    token: sessionToken,
    user: buildUserResponse(user.id),
  })
})

router.post('/logout', (req, res) => {
  if (req.authUser) {
    getDb()
      .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
      .run(new Date().toISOString(), req.authUser.sessionId)
  }
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' })
  res.json({ ok: true })
})

router.get('/me', requireAuth, (req, res) => {
  const user = buildUserResponse(req.authUser!.id)
  if (!user) {
    res.status(404).json({ error: 'Account not found.' })
    return
  }
  res.json({ user })
})

router.post('/forgot-password', authLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  if (!email) {
    res.status(400).json({ error: 'Email address is required.' })
    return
  }

  const db = getDb()
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined

  let resetTokenPreview: string | undefined
  if (user) {
    const rawToken = generateOpaqueToken(24)
    const now = new Date().toISOString()
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    db.prepare(`
      INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), user.id, hashToken(rawToken), expiresAt, now)

    if (env.nodeEnv !== 'production') {
      resetTokenPreview = rawToken
    }
  }

  res.json({
    ok: true,
    message: 'If an account matches this email, password reset instructions have been generated.',
    ...(resetTokenPreview ? { developmentResetToken: resetTokenPreview } : {}),
  })
})

router.post('/reset-password', authLimiter, (req, res) => {
  const token = String(req.body?.token || '').trim()
  const newPassword = String(req.body?.newPassword || '')

  if (!token || newPassword.length < 8) {
    res.status(400).json({ error: 'Valid reset token and a new password (min 8 characters) are required.' })
    return
  }

  const db = getDb()
  const now = new Date().toISOString()
  const row = db
    .prepare('SELECT * FROM password_reset_tokens WHERE token_hash = ?')
    .get(hashToken(token)) as Record<string, any> | undefined

  if (!row || row.used_at || row.expires_at <= now) {
    res.status(400).json({ error: 'Reset token is invalid or has expired.' })
    return
  }

  runTransaction((tx) => {
    tx.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword),
      now,
      row.user_id,
    )
    tx.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(now, row.id)
    tx.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
      now,
      row.user_id,
    )
  })

  res.json({ ok: true, message: 'Password updated successfully. You may now sign in.' })
})

router.patch('/profile', requireAuth, (req, res) => {
  const fullName = String(req.body?.fullName || '').trim()
  const countryCode = String(req.body?.countryCode || '').trim().toUpperCase().slice(0, 8)

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' })
    return
  }

  const db = getDb()
  const now = new Date().toISOString()
  db.prepare('UPDATE users SET full_name = ?, country_code = ?, updated_at = ? WHERE id = ?').run(
    fullName,
    countryCode || req.authUser!.countryCode,
    now,
    req.authUser!.id,
  )

  res.json({ user: buildUserResponse(req.authUser!.id) })
})

router.post('/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '')
  const newPassword = String(req.body?.newPassword || '')

  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' })
    return
  }

  const db = getDb()
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.authUser!.id) as
    | { password_hash: string }
    | undefined
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' })
    return
  }

  const now = new Date().toISOString()
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword),
    now,
    req.authUser!.id,
  )
  res.json({ ok: true })
})

export default router

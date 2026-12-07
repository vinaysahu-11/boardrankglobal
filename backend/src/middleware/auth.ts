import type { NextFunction, Request, Response } from 'express'
import { getDb } from '../db/connection'
import { hashToken } from '../utils/crypto'

export type PlatformRole =
  | 'USER'
  | 'SUPER_ADMIN'
  | 'FINANCE_ADMIN'
  | 'BUSINESS_MODERATOR'
  | 'AUCTION_MANAGER'
  | 'CONTENT_MANAGER'
  | 'SUPPORT_ADMIN'

export const ADMIN_ROLES: PlatformRole[] = [
  'SUPER_ADMIN',
  'FINANCE_ADMIN',
  'BUSINESS_MODERATOR',
  'AUCTION_MANAGER',
  'CONTENT_MANAGER',
  'SUPPORT_ADMIN',
]

export type BusinessMemberRole =
  | 'OWNER'
  | 'BUSINESS_ADMIN'
  | 'MARKETING_MANAGER'
  | 'FINANCE_MANAGER'
  | 'VIEWER'

export interface AuthenticatedUser {
  id: string
  email: string
  fullName: string
  countryCode: string
  status: 'active' | 'suspended' | 'blocked'
  roles: PlatformRole[]
  sessionId: string
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser
    }
  }
}

export const SESSION_COOKIE_NAME = 'brg_session'

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {}
  const result: Record<string, string> = {}
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key) {
      try {
        result[key] = decodeURIComponent(val)
      } catch {
        result[key] = val
      }
    }
  }
  return result
}

export function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token) return token
  }
  const cookies = parseCookies(req.headers.cookie)
  return cookies[SESSION_COOKIE_NAME] || null
}

export function authenticateSession(req: Request, _res: Response, next: NextFunction): void {
  const token = extractSessionToken(req)
  if (!token) {
    next()
    return
  }

  const tokenHash = hashToken(token)
  const db = getDb()
  const row = db
    .prepare(`
      SELECT s.id AS session_id, s.expires_at, s.revoked_at,
             u.id, u.email, u.full_name, u.country_code, u.status
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash) as
    | {
        session_id: string
        expires_at: string
        revoked_at: string | null
        id: string
        email: string
        full_name: string
        country_code: string
        status: 'active' | 'suspended' | 'blocked'
      }
    | undefined

  if (!row || row.revoked_at || row.expires_at <= new Date().toISOString() || row.status !== 'active') {
    next()
    return
  }

  const roleRows = db
    .prepare('SELECT role FROM user_roles WHERE user_id = ?')
    .all(row.id) as Array<{ role: PlatformRole }>

  req.authUser = {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    countryCode: row.country_code,
    status: row.status,
    roles: roleRows.map((r) => r.role),
    sessionId: row.session_id,
  }
  next()
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' })
    return
  }
  next()
}

export function isAdminUser(user: AuthenticatedUser | undefined): boolean {
  if (!user) return false
  return user.roles.some((role) => ADMIN_ROLES.includes(role))
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' })
    return
  }
  if (!isAdminUser(req.authUser)) {
    res.status(403).json({ error: 'Administrator access required.' })
    return
  }
  next()
}

export function requireAdminRoles(...allowedRoles: PlatformRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' })
      return
    }
    if (req.authUser.roles.includes('SUPER_ADMIN')) {
      next()
      return
    }
    const permitted = req.authUser.roles.some((role) => allowedRoles.includes(role))
    if (!permitted) {
      res.status(403).json({ error: 'Insufficient administrative permissions for this resource.' })
      return
    }
    next()
  }
}

export function getUserBusinessRole(userId: string, businessId: string): BusinessMemberRole | null {
  const db = getDb()
  const ownerRow = db
    .prepare('SELECT owner_user_id FROM businesses WHERE id = ?')
    .get(businessId) as { owner_user_id: string } | undefined
  if (!ownerRow) return null
  if (ownerRow.owner_user_id === userId) return 'OWNER'

  const memberRow = db
    .prepare("SELECT role FROM business_members WHERE business_id = ? AND user_id = ? AND status = 'active'")
    .get(businessId, userId) as { role: BusinessMemberRole } | undefined
  return memberRow?.role || null
}

export function userHasBusinessPermission(
  userId: string,
  businessId: string,
  allowedRoles: BusinessMemberRole[],
): BusinessMemberRole | null {
  const role = getUserBusinessRole(userId, businessId)
  if (!role) return null
  if (allowedRoles.includes(role)) return role
  return null
}

export function getAccessibleBusinessIds(userId: string): string[] {
  const db = getDb()
  const rows = db
    .prepare(`
      SELECT id FROM businesses WHERE owner_user_id = ?
      UNION
      SELECT business_id AS id FROM business_members WHERE user_id = ? AND status = 'active'
    `)
    .all(userId, userId) as Array<{ id: string }>
  return rows.map((r) => r.id)
}

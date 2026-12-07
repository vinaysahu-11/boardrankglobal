import crypto from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { getDb } from '../db/connection'

export interface AuditEntryInput {
  actorUserId: string | null
  actorRole: string
  action: string
  entityType: string
  entityId: string
  previousValue?: unknown
  newValue?: unknown
  reason?: string
  ipAddress?: string | null
}

export function recordAuditLog(input: AuditEntryInput, dbOverride?: DatabaseSync): void {
  const db = dbOverride ?? getDb()
  db.prepare(`
    INSERT INTO audit_logs (
      id, actor_user_id, actor_role, action, entity_type, entity_id,
      previous_value_json, new_value_json, reason, ip_address, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    input.actorUserId,
    input.actorRole,
    input.action,
    input.entityType,
    input.entityId,
    input.previousValue !== undefined ? JSON.stringify(input.previousValue) : null,
    input.newValue !== undefined ? JSON.stringify(input.newValue) : null,
    input.reason || '',
    input.ipAddress || null,
    new Date().toISOString(),
  )
}

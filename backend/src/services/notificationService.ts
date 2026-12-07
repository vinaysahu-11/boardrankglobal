import crypto from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { getDb } from '../db/connection'

export interface NotificationInput {
  recipientUserId: string | null
  audience?: 'user' | 'admin'
  eventType: string
  title: string
  body: string
  entityType?: string
  entityId?: string
}

export function createNotification(input: NotificationInput, dbOverride?: DatabaseSync): string {
  const db = dbOverride ?? getDb()
  const id = crypto.randomUUID()
  db.prepare(`
    INSERT INTO notifications (
      id, recipient_user_id, audience, event_type, title, body,
      entity_type, entity_id, is_read, email_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending_adapter', ?)
  `).run(
    id,
    input.recipientUserId,
    input.audience ?? 'user',
    input.eventType,
    input.title,
    input.body,
    input.entityType || '',
    input.entityId || '',
    new Date().toISOString(),
  )
  return id
}

export function notifyAdmins(
  input: Omit<NotificationInput, 'recipientUserId' | 'audience'>,
  dbOverride?: DatabaseSync,
): void {
  const db = dbOverride ?? getDb()
  const admins = db.prepare(`
    SELECT DISTINCT user_id FROM user_roles
    WHERE role != 'USER'
  `).all() as Array<{ user_id: string }>

  if (admins.length === 0) {
    createNotification({ ...input, recipientUserId: null, audience: 'admin' }, db)
    return
  }

  for (const admin of admins) {
    createNotification({ ...input, recipientUserId: admin.user_id, audience: 'admin' }, db)
  }
}

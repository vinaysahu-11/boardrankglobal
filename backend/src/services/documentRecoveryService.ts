import fs from 'node:fs'
import path from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { env } from '../config/env'
import { getDb } from '../db/connection'

export const DOCUMENT_RECOVERY_TTL_MS = 15 * 60 * 1000

/**
 * Resolves a stored `/uploads/<folder>/<file>` URL to its safe on-disk path.
 * Returns null if the path is not inside the expected upload subfolder.
 */
export function resolveUploadDiskPath(storagePath: string, folder: 'documents' | 'logos' | 'covers'): string | null {
  const expectedPrefix = `/uploads/${folder}/`
  if (!storagePath || !storagePath.startsWith(expectedPrefix) || storagePath.includes('..')) {
    return null
  }
  return path.join(env.uploadDir, folder, path.basename(storagePath))
}

export function unlinkUploadIfPresent(storagePath: string, folder: 'documents' | 'logos' | 'covers'): void {
  const diskPath = resolveUploadDiskPath(storagePath, folder)
  if (!diskPath) return
  try {
    if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath)
  } catch {
    // Ignore stale cleanup failures after DB state is finalized.
  }
}

/**
 * Permanently purges soft-deleted documents and brand media whose recovery policy window has expired.
 */
export function purgeExpiredSoftDeletedAssets(db: DatabaseSync = getDb()): void {
  const nowIso = new Date().toISOString()

  const expiredDocs = db
    .prepare(`
      SELECT id, storage_path
      FROM business_documents
      WHERE deleted_at IS NOT NULL
        AND delete_expires_at IS NOT NULL
        AND delete_expires_at <= ?
    `)
    .all(nowIso) as Array<{ id: string; storage_path: string }>

  if (expiredDocs.length > 0) {
    const deleteStmt = db.prepare('DELETE FROM business_documents WHERE id = ?')
    for (const doc of expiredDocs) {
      deleteStmt.run(doc.id)
      unlinkUploadIfPresent(doc.storage_path, 'documents')
    }
  }

  const expiredMedia = db
    .prepare(`
      SELECT id, business_id, kind, url
      FROM soft_deleted_media
      WHERE expires_at <= ?
    `)
    .all(nowIso) as Array<{ id: string; business_id: string; kind: 'logo' | 'cover'; url: string }>

  if (expiredMedia.length > 0) {
    const deleteMediaStmt = db.prepare('DELETE FROM soft_deleted_media WHERE id = ?')
    for (const media of expiredMedia) {
      deleteMediaStmt.run(media.id)
      const col = media.kind === 'logo' ? 'logo_url' : 'cover_url'
      const activeBiz = db.prepare(`SELECT ${col} AS activeUrl FROM businesses WHERE id = ?`).get(media.business_id) as
        | { activeUrl?: string }
        | undefined
      if (!activeBiz || activeBiz.activeUrl !== media.url) {
        unlinkUploadIfPresent(media.url, media.kind === 'logo' ? 'logos' : 'covers')
      }
    }
  }
}

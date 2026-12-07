import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { env } from '../config/env'

let dbInstance: DatabaseSync | null = null
let activePath = env.databasePath

export function openDatabase(dbPath: string = activePath): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }
  const db = new DatabaseSync(dbPath)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `)
  return db
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = openDatabase(activePath)
  }
  return dbInstance
}

export function setDbForTesting(dbPath: string): DatabaseSync {
  if (dbInstance) {
    dbInstance.close()
    dbInstance = null
  }
  activePath = dbPath
  dbInstance = openDatabase(dbPath)
  return dbInstance
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close()
    dbInstance = null
  }
}

export function runTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn(db)
    db.exec('COMMIT')
    return result
  } catch (error) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // Ignore rollback failure if SQLite already aborted the transaction.
    }
    throw error
  }
}

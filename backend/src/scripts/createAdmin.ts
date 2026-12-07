import 'dotenv/config'
import { getDb, closeDb } from '../db/connection'
import { initializeSchema } from '../db/schema'
import { seedInitialAdmin } from '../db/seed'

const email = (process.env.ADMIN_SEED_EMAIL || process.argv[2] || '').trim().toLowerCase()
const password = process.env.ADMIN_SEED_PASSWORD || process.argv[3] || ''
const fullName = process.env.ADMIN_SEED_NAME || 'BRG Super Administrator'

if (!email || !password || password.length < 12) {
  console.error(
    'Usage: Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD (min 12 chars) in environment variables or pass <email> <password>.',
  )
  process.exit(1)
}

const db = getDb()
initializeSchema(db)
const result = seedInitialAdmin(db, email, password, fullName)
console.log(result.created ? `Created Super Admin: ${email} (${result.userId})` : `Ensured Super Admin role for: ${email} (${result.userId})`)
closeDb()

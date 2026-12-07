import 'dotenv/config'
import crypto from 'node:crypto'
import path from 'node:path'

const devEphemeralSecret = crypto.randomBytes(32).toString('hex')

export function getEnvConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development'
  const sessionSecret = process.env.SESSION_SECRET || ''
  if (!sessionSecret && nodeEnv === 'production') {
    throw new Error('SESSION_SECRET environment variable must be configured in production.')
  }

  return {
    nodeEnv,
    port: Number(process.env.PORT || 4000),
    corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    databasePath: path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/brg.sqlite'),
    uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads'),
    sessionSecret: sessionSecret || devEphemeralSecret,
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 72),
    adminSeedEmail: (process.env.ADMIN_SEED_EMAIL || '').trim().toLowerCase(),
    adminSeedPassword: process.env.ADMIN_SEED_PASSWORD || '',
    seedDemoData: process.env.SEED_DEMO_DATA !== 'false',
    paymentProvider: (process.env.PAYMENT_PROVIDER || 'sandbox').toLowerCase(),
    stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  }
}

export const env = getEnvConfig()

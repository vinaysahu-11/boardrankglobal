import cors from 'cors'
import express from 'express'
import fs from 'node:fs'
import helmet from 'helmet'
import { env } from './config/env'
import { getDb } from './db/connection'
import { initializeSchema } from './db/schema'
import { seedDatabase } from './db/seed'
import { authenticateSession } from './middleware/auth'
import { errorHandler, notFoundHandler } from './middleware/errorHandler'
import adminRouter from './routes/admin'
import authRouter from './routes/auth'
import dashboardRouter from './routes/dashboard'
import healthRouter from './routes/health'
import publicRouter from './routes/public'
import { syncAuctionLifecycle } from './services/auctionEngine'
import { purgeExpiredSoftDeletedAssets } from './services/documentRecoveryService'

export function createApp() {
  const db = getDb()
  initializeSchema(db)
  seedDatabase(db)

  fs.mkdirSync(env.uploadDir, { recursive: true })

  const app = express()

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  )
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true)
          return
        }
        callback(null, false)
      },
      credentials: true,
    }),
  )
  app.use(express.json({ limit: '8mb' }))
  app.use(authenticateSession)

  app.use(
    '/uploads',
    express.static(env.uploadDir, {
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
      },
    }),
  )

  app.use('/api', healthRouter)
  app.use('/api/auth', authRouter)
  app.use('/api/public', publicRouter)
  app.use('/api/dashboard', dashboardRouter)
  app.use('/api/admin', adminRouter)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

if (require.main === module) {
  const app = createApp()

  // Periodic server-authoritative auction close, placement & soft-deleted document expiration sweep
  const sweepTimer = setInterval(() => {
    void syncAuctionLifecycle().catch((err) => {
      console.error('Auction lifecycle sweep failed:', err)
    })
    try {
      purgeExpiredSoftDeletedAssets()
    } catch (err) {
      console.error('Soft-deleted asset sweep failed:', err)
    }
  }, 15_000)
  sweepTimer.unref()

  app.listen(env.port, () => {
    console.log(`Boardrank backend listening on http://localhost:${env.port}`)
  })
}

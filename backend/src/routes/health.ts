import { Router } from 'express'
import { getHealth } from '../controllers/healthController'
import { getDb } from '../db/connection'
import { getPaymentIntegrationStatus } from '../services/paymentService'

const router = Router()

router.get('/health', (req, res, next) => {
  try {
    const db = getDb()
    const row = db.prepare('SELECT COUNT(*) as industries FROM industries').get() as { industries: number }
    res.json({
      status: 'ok',
      service: 'boardrank-global-backend',
      database: 'sqlite',
      industriesCount: row.industries,
      payment: getPaymentIntegrationStatus(),
    })
  } catch (err) {
    if (err) {
      getHealth(req, res)
      return
    }
    next(err)
  }
})

export default router

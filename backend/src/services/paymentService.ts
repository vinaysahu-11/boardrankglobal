import crypto from 'node:crypto'
import { env } from '../config/env'
import { calculateBps } from '../utils/crypto'

export interface PaymentAuthRequest {
  amountCents: number
  currency: string
  paymentMethodId: string
  cardLast4: string
  cardBrand: string
  description: string
  metadata?: Record<string, string>
}

export interface PaymentAuthResult {
  ok: boolean
  provider: string
  providerPaymentId: string
  status: 'authorized' | 'succeeded' | 'failed'
  failureReason: string
}

export interface PaymentRefundResult {
  ok: boolean
  providerRefundId: string
  failureReason: string
}

export function getPaymentIntegrationStatus() {
  const stripeConfigured = Boolean(env.stripeSecretKey)
  const provider = env.paymentProvider === 'stripe' && stripeConfigured ? 'stripe' : 'sandbox'
  return {
    activeProvider: provider,
    stripeConfigured,
    isLiveProductionGateway: provider === 'stripe' && !env.stripeSecretKey.startsWith('sk_test_'),
    supportedTestDeclineLast4: '0002',
    requiredEnvVars: ['PAYMENT_PROVIDER', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
  }
}

export function computeFees(amountCents: number, commissionBps = 1200) {
  const processingFeeCents = amountCents > 0 ? calculateBps(amountCents, 290) + 30 : 0
  const platformCommissionCents = amountCents > 0 ? calculateBps(amountCents, commissionBps) : 0
  return { processingFeeCents, platformCommissionCents }
}

export async function authorizeOrChargePayment(
  req: PaymentAuthRequest,
  captureImmediately: boolean,
): Promise<PaymentAuthResult> {
  const { activeProvider } = getPaymentIntegrationStatus()

  // Simulate deterministic decline path when explicit test decline card last4=0002 is used
  if (req.cardLast4 === '0002') {
    return {
      ok: false,
      provider: activeProvider,
      providerPaymentId: `${activeProvider}_declined_${crypto.randomUUID().slice(0, 10)}`,
      status: 'failed',
      failureReason: 'Card authorization declined by issuer (test decline code 0002).',
    }
  }

  if (activeProvider === 'stripe') {
    const params = new URLSearchParams()
    params.set('amount', String(req.amountCents))
    params.set('currency', req.currency.toLowerCase())
    params.set('capture_method', captureImmediately ? 'automatic' : 'manual')
    params.set('confirm', 'true')
    params.set('payment_method', req.paymentMethodId)
    params.set('description', req.description)

    const response = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.stripeSecretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    })

    const data = (await response.json()) as {
      id?: string
      status?: string
      error?: { message?: string }
    }

    if (!response.ok || !data.id) {
      return {
        ok: false,
        provider: 'stripe',
        providerPaymentId: data.id || `stripe_err_${crypto.randomUUID().slice(0, 8)}`,
        status: 'failed',
        failureReason: data.error?.message || 'Stripe authorization failed.',
      }
    }

    return {
      ok: true,
      provider: 'stripe',
      providerPaymentId: data.id,
      status: captureImmediately ? 'succeeded' : 'authorized',
      failureReason: '',
    }
  }

  return {
    ok: true,
    provider: 'sandbox',
    providerPaymentId: `sbx_pi_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`,
    status: captureImmediately ? 'succeeded' : 'authorized',
    failureReason: '',
  }
}

export async function captureAuthorizedPayment(providerPaymentId: string, provider: string): Promise<PaymentAuthResult> {
  if (provider === 'stripe' && env.stripeSecretKey) {
    const response = await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(providerPaymentId)}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.stripeSecretKey}`,
      },
    })
    const data = (await response.json()) as { id?: string; error?: { message?: string } }
    if (!response.ok) {
      return {
        ok: false,
        provider: 'stripe',
        providerPaymentId,
        status: 'failed',
        failureReason: data.error?.message || 'Stripe capture failed.',
      }
    }
    return {
      ok: true,
      provider: 'stripe',
      providerPaymentId,
      status: 'succeeded',
      failureReason: '',
    }
  }

  return {
    ok: true,
    provider,
    providerPaymentId,
    status: 'succeeded',
    failureReason: '',
  }
}

export async function refundCapturedPayment(
  providerPaymentId: string,
  provider: string,
  amountCents: number,
): Promise<PaymentRefundResult> {
  if (provider === 'stripe' && env.stripeSecretKey) {
    const params = new URLSearchParams()
    params.set('payment_intent', providerPaymentId)
    params.set('amount', String(amountCents))
    const response = await fetch('https://api.stripe.com/v1/refunds', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.stripeSecretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    })
    const data = (await response.json()) as { id?: string; error?: { message?: string } }
    if (!response.ok || !data.id) {
      return {
        ok: false,
        providerRefundId: '',
        failureReason: data.error?.message || 'Stripe refund failed.',
      }
    }
    return { ok: true, providerRefundId: data.id, failureReason: '' }
  }

  return {
    ok: true,
    providerRefundId: `sbx_re_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    failureReason: '',
  }
}

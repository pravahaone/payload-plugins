import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type CollectionConfig, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config from '../../dev/standalone.config'
import { getPaymentOptions } from '../../src'
import { STRIPE_WEBHOOK_PATH, getStripeClient } from '../../src/stripe'

/**
 * The plugin in a site that is not Pravaha: no registry on the config, the
 * site's predicate and slug held, the customer field on the site's auth
 * collection, the route mounted, nothing registered with a platform that
 * is not there.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('paymentPlugin() without pravaha()', () => {
  it('boots with no registry on the config', () => {
    expect(payload.config.custom?.pravaha).toBeUndefined()
  })

  it('holds the app’s options', () => {
    const options = getPaymentOptions(payload)
    expect(options.slugMap.users).toBe('accounts')
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(options.access.reconcilePayments(asking({ id: 1 }))).toBe(true)
    expect(options.access.reconcilePayments(asking(null))).toBe(false)
    expect(getStripeClient(payload)).toBeDefined()
  })

  it('installs the inbox, and the endpoint of the ways to pay with no global', () => {
    expect(payload.collections['incoming-payments']).toBeDefined()
    expect(payload.collections['payer-pairings']).toBeDefined()
    expect(payload.globals.config.map((global) => global.slug)).not.toContain(
      'payment-instructions',
    )
    expect(payload.config.endpoints.map((endpoint) => endpoint.path)).toContain(
      '/payment-instructions',
    )
  })

  it('extends the app’s auth collection and mounts the route', () => {
    const accounts = (
      payload.collections as Record<string, { config: CollectionConfig }>
    ).accounts!.config
    expect(
      accounts.fields.some(
        (field) => fieldAffectsData(field) && field.name === 'stripeCustomerId',
      ),
    ).toBe(true)
    expect(payload.config.endpoints.map((endpoint) => endpoint.path)).toContain(
      STRIPE_WEBHOOK_PATH,
    )
  })
})

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config, { BOOKS_DOMAIN } from '../../dev/payload.config'
import { getPaymentOptions } from '../../src'
import {
  registerStripeWebhooks,
  STRIPE_WEBHOOK_PATH,
  isStripeConfigured,
  getStripeClient,
  getStripePublishableKey,
  getStripeWebhooks,
} from '../../src/stripe'

/**
 * The plugin's shape: the options it was given held on the
 * config, the platform's predicate answering its checks, the processor
 * read off the instance, the customer on the site's auth collection, and
 * the webhook route mounted for the adapter.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('paymentPlugin() in its dev app', () => {
  it('holds the options it was given, with defaults for the rest', () => {
    const options = getPaymentOptions(payload)
    expect(options.slugMap.users).toBe('users')
    // The site's permissions answer: a bookkeeper works the inbox and keeps
    // no ways to pay; a member does neither.
    const asking = (email: string) => ({
      req: { payload, user: { email } as never },
    })
    expect(options.access.reconcilePayments(asking(`a${BOOKS_DOMAIN}`))).toBe(
      true,
    )
    expect(
      options.access.managePaymentInstructions(asking(`a${BOOKS_DOMAIN}`)),
    ).toBe(false)
    expect(options.access.reconcilePayments(asking('a@example.org'))).toBe(
      false,
    )
    expect(options.processors.map(({ name }) => name)).toEqual(['stripe'])
  })

  it('reads the processor off the instance', () => {
    expect(isStripeConfigured(payload)).toBe(true)
    expect(getStripeClient(payload).webhooks).toBeDefined()
    expect(getStripePublishableKey(payload)).toBeUndefined()
  })

  it('puts the customer on the auth collection and mounts the route', () => {
    const users = payload.collections.users!.config
    expect(
      users.fields.some(
        (field) => fieldAffectsData(field) && field.name === 'stripeCustomerId',
      ),
    ).toBe(true)
    expect(payload.config.endpoints.map((endpoint) => endpoint.path)).toContain(
      STRIPE_WEBHOOK_PATH,
    )
  })

  it('keeps the registrations on the config, in any order', () => {
    const before = getStripeWebhooks(payload).length
    registerStripeWebhooks(payload.config as never, 'test', {
      'charge.refunded': () => undefined,
    })
    expect(getStripeWebhooks(payload)).toHaveLength(before + 1)
  })
})

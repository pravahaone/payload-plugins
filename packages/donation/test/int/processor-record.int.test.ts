import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getMainLocation } from '@pravahaone/payload-location'
import { getStripeWebhooks } from '@pravahaone/payload-payment/stripe'

import config from '../../dev/payload.config'

/**
 * What a recorder (staff with `manageDonations`) may change on a donation:
 * everything on one they entered, and not what the processor reported on one
 * its webhook recorded; on a recurring donation, not the processor's id.
 */

let payload: Payload
const stamp = Date.now().toString(36)

const stripe = {
  paymentIntents: {
    retrieve: async (id: string) => ({
      id,
      latest_charge: {
        created: 1_700_000_000,
        id: `ch_${id}`,
        payment_method_details: { type: 'card' },
      },
    }),
  },
}

beforeAll(async () => {
  payload = await getPayload({ config })
  if (!(await getMainLocation(payload))) {
    await payload.create({
      collection: 'locations',
      data: { name: `Main ${stamp}`, slug: `main-${stamp}` } as never,
      overrideAccess: true,
    })
  }
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a recorder and a recorded donation', () => {
  it('cannot rewrite what the card was charged', async () => {
    const paymentIntent = `pi_processor_record_${stamp}`
    const { handlers } = getStripeWebhooks(payload).find(
      (entry) => entry.owner === 'donation',
    )!
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2500,
            currency: 'usd',
            customer_details: {
              email: `processor-record-${stamp}@real.tld`,
              name: 'Rae',
            },
            metadata: { paymentType: 'donation' },
            mode: 'payment',
            payment_intent: paymentIntent,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripe as never,
    })
    const { docs } = await payload.find({
      collection: 'donations',
      depth: 0,
      overrideAccess: true,
      where: { processorReference: { equals: paymentIntent } },
    })
    expect(docs).toHaveLength(1)
    const before = docs[0] as unknown as {
      amount: number
      currency: string
      donatedAt: string
      id: string
    }
    expect(before.amount).toBe(2500)

    const recorder = await payload.create({
      collection: 'users',
      data: {
        email: `processor-record-recorder-${stamp}@example.test`,
        grants: [{ role: 'donation:recorder' }],
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })

    await payload
      .update({
        collection: 'donations',
        data: {
          amount: 900000,
          currency: 'eur',
          donatedAt: '2025-12-31T12:00:00.000Z',
        } as never,
        id: before.id,
        overrideAccess: false,
        user: { ...recorder, collection: 'users' } as never,
      })
      // A refusal is the right answer; the read below tells.
      .catch(() => undefined)

    const after = (await payload.findByID({
      collection: 'donations',
      depth: 0,
      id: before.id,
      overrideAccess: true,
    })) as unknown as typeof before
    expect
      .soft(after.amount, 'amount after the recorder wrote 900000')
      .toBe(2500)
    expect
      .soft(after.currency, 'currency after the recorder wrote eur')
      .toBe(before.currency)
    expect
      .soft(after.donatedAt, 'donatedAt after the recorder wrote 2025-12-31')
      .toBe(before.donatedAt)
  })

  it('still corrects a donation entered by hand', async () => {
    const recorder = await payload.create({
      collection: 'users',
      data: {
        email: `processor-record-hand-${stamp}@example.test`,
        grants: [{ role: 'donation:recorder' }],
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const user = { ...recorder, collection: 'users' } as never
    const entered = (await payload.create({
      collection: 'donations',
      data: {
        amount: 5000,
        currency: 'usd',
        donatedAt: '2026-03-01T12:00:00.000Z',
        email: `processor-record-check-${stamp}@real.tld`,
        method: 'check',
        name: 'Check Donor',
      } as never,
      overrideAccess: false,
      user,
    })) as unknown as { id: string }
    await payload.update({
      collection: 'donations',
      data: { amount: 4000 } as never,
      id: entered.id,
      overrideAccess: false,
      user,
    })
    const after = (await payload.findByID({
      collection: 'donations',
      depth: 0,
      id: entered.id,
      overrideAccess: true,
    })) as unknown as { amount: number }
    expect(after.amount).toBe(4000)
  })

  it('cannot point a recurring donation at another subscription', async () => {
    const recurring = (await payload.create({
      collection: 'recurring-donations',
      data: {
        amount: 2500,
        currency: 'usd',
        email: `processor-record-monthly-${stamp}@real.tld`,
        interval: 'month',
        processor: 'stripe',
        processorReference: `sub_donor_${stamp}`,
        startedAt: '2026-11-01T12:00:00.000Z',
        status: 'active',
      } as never,
      overrideAccess: true,
    })) as unknown as { id: string }
    const recorder = await payload.create({
      collection: 'users',
      data: {
        email: `processor-record-monthly-recorder-${stamp}@example.test`,
        grants: [{ role: 'donation:recorder' }],
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload
      .update({
        collection: 'recurring-donations',
        data: { processorReference: `sub_someone_else_${stamp}` } as never,
        id: recurring.id,
        overrideAccess: false,
        user: { ...recorder, collection: 'users' } as never,
      })
      // A refusal is right too; the read below tells.
      .catch(() => undefined)
    const after = (await payload.findByID({
      collection: 'recurring-donations',
      depth: 0,
      id: recurring.id,
      overrideAccess: true,
    })) as unknown as { processorReference: string }
    expect(after.processorReference).toBe(`sub_donor_${stamp}`)
  })
})

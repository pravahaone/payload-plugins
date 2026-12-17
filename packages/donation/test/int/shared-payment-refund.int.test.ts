import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getMainLocation } from '@pravahaone/payload-location'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import { getPaymentOptions } from '@pravahaone/payload-payment'
import { getStripeWebhooks } from '@pravahaone/payload-payment/stripe'

import config from '../../dev/payload.config'

/**
 * A booking's Stripe page carried a 10.00 donation beside a 40.00 booking,
 * and the whole 50.00 was refunded before the donation was recorded. The
 * donation, recorded first and alone of the payment's records, is recorded
 * refunded and gets no receipt: a whole refund leaves nothing of any part.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const sinkDir = mkdtempSync(join(tmpdir(), 'shared-payment-refund-'))
const mails = () =>
  readdirSync(sinkDir).map(
    (file) =>
      JSON.parse(readFileSync(join(sinkDir, file), 'utf8')) as {
        subject: string
        to: string
      },
  )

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

describe('a booking payment with a donation, refunded before it was recorded', () => {
  it('sends no receipt for the donation and does not leave it completed', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const address = `shared-refund-${stamp}@example.test`
    const paymentIntent = `pi_shared_${stamp}`
    // The charge as Stripe holds it now: 50.00 paid, all of it refunded.
    const now = {
      amount: 5000,
      amount_captured: 5000,
      amount_refunded: 5000,
      created: 1_700_000_000,
      currency: 'usd',
      disputed: false,
      id: `ch_${paymentIntent}`,
      payment_intent: paymentIntent,
      payment_method_details: { type: 'card' },
      refunded: true,
      refunds: {
        data: [{ amount: 5000, status: 'succeeded' }],
        has_more: false,
      },
    }
    const stripe = {
      charges: { retrieve: async () => now },
      disputes: { list: async () => ({ data: [] }) },
      invoicePayments: { list: async () => ({ data: [] }) },
      paymentIntents: {
        retrieve: async () => ({ id: paymentIntent, latest_charge: now }),
      },
    }
    const adapter = getPaymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () => stripe as never
    try {
      // The retried checkout event, as the reservation checkout sends it.
      await getStripeWebhooks(payload).find(
        (entry) => entry.owner === 'donation',
      )!.handlers['checkout.session.completed']!({
        event: {
          data: {
            object: {
              amount_total: 5000,
              currency: 'usd',
              customer_details: { email: address, name: 'Sam Shared' },
              metadata: {
                bookingCollection: 'registrations',
                bookingId: '1',
                donationAmount: '1000',
                givenWith: 'Spring fair',
                paymentType: 'event',
              },
              mode: 'payment',
              payment_intent: paymentIntent,
              payment_status: 'paid',
            },
          },
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripe as never,
      })
    } finally {
      adapter.client = client
    }
    await payload.jobs.run({ allQueues: true, overrideAccess: true })

    const { docs } = await payload.find({
      collection: 'donations',
      depth: 0,
      overrideAccess: true,
      where: { processorReference: { equals: paymentIntent } },
    })
    // Control: the donation was recorded, at its own 10.00.
    expect(docs, 'donations for the payment').toHaveLength(1)
    expect(docs[0]!.amount).toBe(1000)

    const rows = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: { reference: { equals: paymentIntent } },
    })
    const memo = rows.docs
      .map((row) => String((row as { memo?: string }).memo ?? ''))
      .join(' | ')

    const toDonor = mails().filter((mail) => mail.to === address)
    expect
      .soft(
        docs[0]!.status,
        `donation status after a full refund of the payment; inbox row: ${memo}`,
      )
      .not.toBe('completed')
    expect
      .soft(
        toDonor.map((mail) => mail.subject),
        'mail to the donor for a donation whose money went back',
      )
      .toEqual([])
    expect
      .soft(docs[0]!.receiptSent, 'receiptSent on the donation')
      .not.toBe(true)
  })
})

import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getMainLocation } from '@pravahaone/payload-location'
import { deliverQueuedMail } from '@pravahaone/payload-messaging/server'
import { getStripeWebhooks } from '@pravahaone/payload-payment/stripe'

import config from '../../dev/payload.config'

/**
 * A donation the processor's webhook records has its receipt queued with the
 * write. The donation says its receipt went only once the mail job has sent it,
 * never while the receipt waits in the queue or the provider refuses it.
 */

let payload: Payload
let keptSend: Payload['sendEmail']
const stamp = Date.now().toString(36)

/** Stripe as the handler reads it: one card charge for any payment intent. */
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
  keptSend = payload.sendEmail
  if (!(await getMainLocation(payload))) {
    await payload.create({
      collection: 'locations',
      data: { name: `Main ${stamp}`, slug: `main-${stamp}` } as never,
      overrideAccess: true,
    })
  }
})

afterEach(() => {
  payload.sendEmail = keptSend
})

/** A guest's one-time donation, paid at checkout, as the webhook records it. */
const giveAsGuest = async (paymentIntent: string, email: string) => {
  const { handlers } = getStripeWebhooks(payload).find(
    (entry) => entry.owner === 'donation',
  )!
  await handlers['checkout.session.completed']!({
    event: {
      data: {
        object: {
          amount_total: 2500,
          currency: 'usd',
          customer_details: { email, name: 'Rae Receipt' },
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
}

/** Whether the donation says its receipt has gone out. */
const getReceiptSent = async (paymentIntent: string) => {
  const { docs } = await payload.find({
    collection: 'donations',
    depth: 0,
    overrideAccess: true,
    where: { processorReference: { equals: paymentIntent } },
  })
  expect(docs).toHaveLength(1)
  return docs[0]!.receiptSent
}

describe('a receipt the webhook queues', () => {
  it('is not marked sent while it waits in the queue, nor after the provider refuses it', async () => {
    const paymentIntent = `pi_refused_${stamp}`
    const tried: string[] = []
    payload.sendEmail = (async (message: { to: string }) => {
      tried.push(message.to)
      throw new Error('The mail provider is down.')
    }) as never
    await giveAsGuest(paymentIntent, `refused-${stamp}@real.tld`)
    expect(await getReceiptSent(paymentIntent)).toBe(false)

    // The queue is shared with the suite's other files: their mail goes
    // through this stub too, so only this address is counted.
    await deliverQueuedMail(payload)
    expect(tried.filter((to) => to === `refused-${stamp}@real.tld`)).toEqual([
      `refused-${stamp}@real.tld`,
    ])
    expect(await getReceiptSent(paymentIntent)).toBe(false)
  })

  it('is marked sent once the mail job has sent it', async () => {
    const paymentIntent = `pi_sent_${stamp}`
    const sent: string[] = []
    payload.sendEmail = (async (message: { to: string }) => {
      sent.push(message.to)
    }) as never
    await giveAsGuest(paymentIntent, `sent-${stamp}@real.tld`)
    expect(await getReceiptSent(paymentIntent)).toBe(false)

    await deliverQueuedMail(payload)
    expect(sent.filter((to) => to === `sent-${stamp}@real.tld`)).toEqual([
      `sent-${stamp}@real.tld`,
    ])
    expect(await getReceiptSent(paymentIntent)).toBe(true)
  })
})

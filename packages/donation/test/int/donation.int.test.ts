import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  APIError,
  createPayloadRequest,
  getPayload,
  type Endpoint,
  type Payload,
  type PayloadRequest,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { getMainLocation } from '@pravahaone/payload-location'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import { getPaymentOptions } from '@pravahaone/payload-payment'
import {
  REFUND_STRIPE_WEBHOOKS,
  STRIPE_WEBHOOK_PATH,
  getStripeWebhooks,
} from '@pravahaone/payload-payment/stripe'
import { getId } from '@pravahaone/shared'
import { getDayInZone } from '@pravahaone/shared/zones'

import config from '../../dev/payload.config'
import { sendDonationReceiptEmail } from '../../src/email/receipt'
import { createCheckoutEndpoint } from '../../src/endpoints/create-checkout'
import { donationLetterEndpoints } from '../../src/endpoints/letter'
import { sendReceiptEndpoint } from '../../src/endpoints/send-receipt'
import { donationVerifyEndpoint } from '../../src/endpoints/verify'
import { getDonationYear } from '../../src/lib/donation-zone'
import { getCoveredFee } from '../../src/lib/processing-fee'
import { getDonationOptions } from '../../src/options'
import { getSignatureImage } from '../../src/server/issuer'
import { waysToDonate } from '../../src/server/ways-to-donate'

/**
 * The module on a site of its own accounts and roles, against a real
 * database: what `donationPlugin()` installs and registers, the ledger's
 * access rule, and the payment plugin's Stripe webhook route.
 */

let payload: Payload
const stamp = Date.now().toString(36)

/**
 * Stripe as a handler reads it: every payment intent paid by one charge of
 * the given type, and every invoice paid by one payment whose intent is
 * named for it.
 */
const stripeThatPaidWith = (type: string) => ({
  subscriptions: {
    retrieve: async (id: string) => ({
      canceled_at: null,
      id,
      status: 'active',
    }),
  },
  invoicePayments: {
    list: async ({ invoice }: { invoice: string }) => ({
      data: [{ payment: { payment_intent: `pi_for_${invoice}` } }],
    }),
  },
  paymentIntents: {
    retrieve: async (id: string) => ({
      id,
      latest_charge: {
        created: 1_700_000_000,
        id: `ch_${id}`,
        payment_method_details: { type },
      },
    }),
  },
})

/** An endpoint's answer, a thrown refusal answered as Payload's REST layer does. */
const getAnswer = async (
  endpoint: Endpoint,
  req: PayloadRequest,
): Promise<Response> => {
  try {
    return await endpoint.handler(req)
  } catch (error) {
    if (!(error instanceof APIError)) throw error
    return Response.json(
      { errors: [{ data: error.data, message: error.message }] },
      { status: error.status },
    )
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
  // A donation is for a location; the first one is the main one.
  if (!(await getMainLocation(payload))) {
    await payload.create({
      collection: 'locations',
      data: { name: `Main ${stamp}`, slug: `main-${stamp}` } as never,
      overrideAccess: true,
    })
  }
})

const account = async (name: string, roles: string[] = []) =>
  payload.create({
    collection: 'users',
    data: {
      email: `${name}-${stamp}@example.test`,
      grants: roles.map((role) => ({ note: 'test', role })),
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })

const donationFor = async (
  donor: { id: number | string },
  note?: string,
  more: Record<string, unknown> = {},
) =>
  payload.create({
    collection: 'donations',
    data: {
      amount: 2500,
      currency: 'usd',
      donatedAt: new Date().toISOString(),
      donor: donor.id,
      method: 'check',
      note,
      status: 'completed',
      ...more,
    } as never,
    depth: 0,
    overrideAccess: true,
  })

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('donation()', () => {
  it('installs the ledger, versioned, and the recurring pointer, unversioned', () => {
    expect(payload.collections.donations?.config.versions).toBeTruthy()
    expect(payload.collections['recurring-donations']).toBeDefined()
    expect(
      payload.collections['recurring-donations']!.config.versions,
    ).toBeFalsy()
  })

  it('leaves the legal identity to the location module’s legal entities', () => {
    expect(payload.collections['legal-entities']).toBeDefined()
    for (const slug of ['donations', 'recurring-donations'] as const) {
      const field = payload.collections[slug]!.config.fields.find(
        (candidate) =>
          fieldAffectsData(candidate) && candidate.name === 'location',
      )
      expect(field, slug).toMatchObject({
        relationTo: 'locations',
        required: true,
      })
    }
  })

  it('reads a legal entity’s signature alone, and never carries it on a donation, however deep', async () => {
    // A transparent 1×1 PNG.
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    )
    const entity = await payload.create({
      collection: 'legal-entities',
      data: {
        legalName: `Signing ${stamp}`,
        signature: `data:image/png;base64,${png.toString('base64')}`,
      } as never,
      overrideAccess: true,
    })
    const donor = await account('signature-donor')
    const donation = await donationFor(donor, undefined, {
      receiptingEntity: entity.id,
    })

    expect(await getSignatureImage(payload, entity as never)).toEqual(png)
    const deep = (await payload.findByID({
      collection: 'donations',
      depth: 2,
      id: donation.id,
      overrideAccess: true,
    })) as unknown as { receiptingEntity: Record<string, unknown> }
    expect(deep.receiptingEntity).toMatchObject({
      legalName: `Signing ${stamp}`,
    })
    expect(deep.receiptingEntity).not.toHaveProperty('signature')
  })

  it('registers its Stripe events on the platform route', () => {
    const registered = getStripeWebhooks(payload).find(
      (entry) => entry.owner === 'donation',
    )
    expect(Object.keys(registered?.handlers ?? {})).toEqual(
      expect.arrayContaining(['checkout.session.completed', 'invoice.paid']),
    )
    expect(payload.config.endpoints.map((endpoint) => endpoint.path)).toContain(
      STRIPE_WEBHOOK_PATH,
    )
  })

  it('mounts the letter, verification and logo endpoints', () => {
    const paths = payload.config.endpoints.map((endpoint) => endpoint.path)
    expect(paths).toEqual(
      expect.arrayContaining([
        '/donation-letters/code',
        '/donation-letters/identities',
        '/donation-letters/signature-stamp',
        '/donation-letters/verify',
        '/donation-letters/logo',
      ]),
    )
  })
})

describe('the ledger', () => {
  it('shows a donor only their own donations, and a visitor none', async () => {
    const donor = await payload.create({
      collection: 'users',
      data: {
        email: `donor-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const other = await payload.create({
      collection: 'users',
      data: {
        email: `other-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const donation = await payload.create({
      collection: 'donations',
      data: {
        amount: 2500,
        currency: 'usd',
        donatedAt: new Date().toISOString(),
        donor: donor.id,
        method: 'check',
        status: 'completed',
      } as never,
      overrideAccess: true,
    })
    const own = await payload.find({
      collection: 'donations',
      overrideAccess: false,
      user: donor as never,
      where: { id: { equals: donation.id } },
    })
    expect(own.totalDocs).toBe(1)
    const theirs = await payload.find({
      collection: 'donations',
      overrideAccess: false,
      user: other as never,
      where: { id: { equals: donation.id } },
    })
    expect(theirs.totalDocs).toBe(0)
    // A signed-out request is refused outright rather than answered empty.
    await expect(
      payload.find({
        collection: 'donations',
        overrideAccess: false,
        where: { id: { equals: donation.id } },
      }),
    ).rejects.toThrow(/not allowed/)
  })

  it('records the instrument of a donation the processor took, never the processor', async () => {
    const donor = await payload.create({
      collection: 'users',
      data: {
        email: `giver-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const account = await payload.findByID({
      collection: 'users',
      id: donor.id,
      depth: 0,
      overrideAccess: true,
    })
    const handlers = getStripeWebhooks(payload).find(
      (entry) => entry.owner === 'donation',
    )!.handlers
    const session = (paymentIntent: string) => ({
      data: {
        object: {
          amount_total: 1500,
          client_reference_id: account.publicId,
          currency: 'usd',
          metadata: { paymentType: 'donation' },
          mode: 'payment',
          payment_intent: paymentIntent,
          payment_status: 'paid',
        },
      },
    })
    const recordedAs = async (reference: string) => {
      const [doc] = (
        await payload.find({
          collection: 'donations',
          depth: 0,
          where: { externalReference: { equals: reference } },
          overrideAccess: true,
        })
      ).docs
      return doc
        ? { method: doc.method, processorMethod: doc.processorMethod }
        : null
    }

    // Paid when the session completes, by a wallet over a card: what the
    // charge says, not the event.
    await handlers['checkout.session.completed']!({
      event: session(`pi_card_${stamp}`) as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('link') as never,
    })
    expect(await recordedAs(`pi_card_${stamp}`)).toEqual({
      method: 'card',
      processorMethod: 'link',
    })
    // Receipted at once, to the donor's address, which the webhook reads
    // as the server although it has no user, and marked so once the mail
    // queue's run has sent it.
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    const receipted = await payload.find({
      collection: 'donations',
      depth: 0,
      overrideAccess: true,
      where: { externalReference: { equals: `pi_card_${stamp}` } },
    })
    expect(receipted.docs[0]?.receiptSent).toBe(true)

    // Cleared after the session: a bank debit, which is a bank transfer.
    await handlers['checkout.session.async_payment_succeeded']!({
      event: session(`pi_bank_${stamp}`) as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('us_bank_account') as never,
    })
    expect(await recordedAs(`pi_bank_${stamp}`)).toEqual({
      method: 'bank-transfer',
      processorMethod: 'us_bank_account',
    })

    // A method the platform's list has no name for is other, and the
    // processor's name is kept beside it.
    await handlers['checkout.session.completed']!({
      event: session(`pi_cashapp_${stamp}`) as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('cashapp') as never,
    })
    expect(await recordedAs(`pi_cashapp_${stamp}`)).toEqual({
      method: 'other',
      processorMethod: 'cashapp',
    })

    // A charge the processor cannot show right now records nothing: the
    // handler fails, and Stripe delivers the event again.
    await expect(
      handlers['checkout.session.completed']!({
        event: session(`pi_unread_${stamp}`) as never,
        req: await createPayloadRequest({ payload }),
        stripe: {
          paymentIntents: {
            retrieve: async () => {
              throw new Error('Stripe is down')
            },
          },
        } as never,
      }),
    ).rejects.toThrow('Stripe is down')
    expect(await recordedAs(`pi_unread_${stamp}`)).toBeNull()
  })

  it('records the donation beside a booking’s price, and the price not at all', async () => {
    const guest = await payload.create({
      collection: 'users',
      data: {
        email: `giver-at-booking-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const account = await payload.findByID({
      collection: 'users',
      id: guest.id,
      depth: 0,
      overrideAccess: true,
    })
    const handlers = getStripeWebhooks(payload).find(
      (entry) => entry.owner === 'donation',
    )!.handlers
    // What the reservation module's checkout sends when the guest added a
    // $15.00 donation to a $10.00 registration.
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2500,
            client_reference_id: account.publicId,
            currency: 'usd',
            metadata: {
              bookingCollection: 'registrations',
              bookingId: '1',
              donationAmount: '1500',
              givenWith: 'Spring fair',
              paymentType: 'event',
            },
            mode: 'payment',
            payment_intent: `pi_booking_donation_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    // The donation's receipt is marked sent once the mail queue's run sends it.
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    const [donation] = (
      await payload.find({
        collection: 'donations',
        depth: 0,
        overrideAccess: true,
        where: {
          externalReference: { equals: `pi_booking_donation_${stamp}` },
        },
      })
    ).docs
    expect(donation).toMatchObject({
      amount: 1500,
      givenWith: 'Spring fair',
      receiptSent: true,
    })
    expect(donation?.coveredFee ?? null).toBeNull()
  })

  it('says on a donation’s receipt what the stay it came with is estimated to be worth', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'donation-stay-donation-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const guest = await payload.create({
        collection: 'users',
        data: {
          email: `stay-giver-${stamp}@example.test`,
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
      const account = await payload.findByID({
        collection: 'users',
        id: guest.id,
        depth: 0,
        overrideAccess: true,
      })
      const handlers = getStripeWebhooks(payload).find(
        (entry) => entry.owner === 'donation',
      )!.handlers
      // A two-night stay at $50 a night with a $30.00 donation; a night valued
      // at $40.00 by its stay type.
      await handlers['checkout.session.completed']!({
        event: {
          data: {
            object: {
              amount_total: 13000,
              client_reference_id: account.publicId,
              currency: 'usd',
              metadata: {
                bookingCollection: 'reservations',
                bookingId: '1',
                donationAmount: '3000',
                givenWith: 'Stay',
                givenWithValue: '8000',
                paymentType: 'stay',
              },
              mode: 'payment',
              payment_intent: `pi_stay_donation_${stamp}`,
              payment_status: 'paid',
            },
          },
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      })
      const [donation] = (
        await payload.find({
          collection: 'donations',
          depth: 0,
          overrideAccess: true,
          where: { externalReference: { equals: `pi_stay_donation_${stamp}` } },
        })
      ).docs
      expect(donation).toMatchObject({
        amount: 3000,
        givenWith: 'Stay',
        givenWithValue: 8000,
      })
      await payload.jobs.run({ allQueues: true, overrideAccess: true })
      const receipt = readdirSync(sinkDir)
        .map(
          (file) =>
            JSON.parse(readFileSync(join(sinkDir, file), 'utf8')) as {
              text: string
              to: string
            },
        )
        .find((sent) => sent.to === `stay-giver-${stamp}@example.test`)
      expect(receipt?.text).toContain(
        'Stay (estimated value $80.00; its price is not part of this donation)',
      )
    } finally {
      mail.sink = previousSink
    }
  })

  it('leaves a paid booking’s session alone: it is the booking’s, not a donation', async () => {
    const guest = await payload.create({
      collection: 'users',
      data: {
        email: `guest-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const account = await payload.findByID({
      collection: 'users',
      id: guest.id,
      depth: 0,
      overrideAccess: true,
    })
    const handlers = getStripeWebhooks(payload).find(
      (entry) => entry.owner === 'donation',
    )!.handlers
    // What the reservation module's checkout sends: the same signed-in
    // payer, a payment-mode session, and the booking named in metadata.
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 3000,
            client_reference_id: account.publicId,
            currency: 'usd',
            metadata: {
              bookingCollection: 'registrations',
              bookingId: '1',
              paymentType: 'event',
            },
            mode: 'payment',
            payment_intent: `pi_booking_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    const recorded = await payload.find({
      collection: 'donations',
      depth: 0,
      overrideAccess: true,
      where: { externalReference: { equals: `pi_booking_${stamp}` } },
    })
    expect(recorded.totalDocs).toBe(0)
  })

  it('keeps a canceled recurring donation canceled when an update arrives after it', async () => {
    const donor = await payload.create({
      collection: 'users',
      data: {
        email: `recurring-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const subscription = `sub_late_${stamp}`
    await payload.create({
      collection: 'recurring-donations',
      data: {
        amount: 2500,
        donor: donor.id,
        processor: 'stripe',
        startedAt: new Date().toISOString(),
        processorReference: subscription,
      } as never,
      overrideAccess: true,
    })
    const handlers = getStripeWebhooks(payload).find(
      (entry) => entry.owner === 'donation',
    )!.handlers
    for (const [type, status] of [
      ['customer.subscription.deleted', 'canceled'],
      ['customer.subscription.updated', 'past_due'],
    ] as const) {
      await handlers[type]!({
        event: {
          data: { object: { id: subscription, status } },
          type,
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: {
          subscriptions: {
            retrieve: async () => ({
              canceled_at: 1_790_000_000,
              id: subscription,
              status: 'canceled',
            }),
          },
        } as never,
      })
    }
    const { docs } = await payload.find({
      collection: 'recurring-donations',
      depth: 0,
      overrideAccess: true,
      where: { processorReference: { equals: subscription } },
    })
    expect(docs[0]?.status).toBe('canceled')
  })
})

describe('a monthly donation as Stripe holds it', () => {
  const handlers = () =>
    getStripeWebhooks(payload).find((entry) => entry.owner === 'donation')!
      .handlers
  /** Stripe, holding the subscription as `now`. */
  const holding = (now: Record<string, unknown>) =>
    ({
      ...stripeThatPaidWith('card'),
      subscriptions: { retrieve: async () => now },
    }) as never
  const pointer = async (subscription: string) =>
    (
      await payload.find({
        collection: 'recurring-donations',
        depth: 0,
        overrideAccess: true,
        where: { processorReference: { equals: subscription } },
      })
    ).docs[0]

  it('writes what Stripe holds now, whatever order the events arrive in', async () => {
    const subscription = `sub_order_${stamp}`
    // An update came before the checkout: the row starts as Stripe holds it.
    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2500,
            currency: 'usd',
            customer: `cus_order_${stamp}`,
            customer_details: {
              email: `order-${stamp}@example.test`,
              name: 'Ola Order',
            },
            metadata: { paymentType: 'donation' },
            mode: 'subscription',
            subscription,
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: holding({
        canceled_at: null,
        id: subscription,
        status: 'past_due',
      }),
    })
    expect(await pointer(subscription)).toMatchObject({ status: 'past_due' })

    // The donor asked to cancel, then changed their mind; the ask arrives last.
    await handlers()['customer.subscription.updated']!({
      event: {
        data: {
          object: {
            canceled_at: 1_790_000_000,
            id: subscription,
            status: 'active',
          },
        },
        type: 'customer.subscription.updated',
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: holding({
        canceled_at: null,
        id: subscription,
        status: 'active',
      }),
    })
    expect(await pointer(subscription)).toMatchObject({
      canceledAt: null,
      status: 'active',
    })

    // Ended: the day it was canceled, however often the event comes.
    const ended = {
      canceled_at: 1_790_000_000,
      ended_at: 1_790_100_000,
      id: subscription,
      status: 'canceled',
    }
    for (let delivery = 0; delivery < 2; delivery += 1) {
      await handlers()['customer.subscription.deleted']!({
        event: {
          data: { object: ended },
          type: 'customer.subscription.deleted',
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: holding(ended),
      })
    }
    expect(await pointer(subscription)).toMatchObject({
      canceledAt: new Date(1_790_000_000 * 1000).toISOString(),
      status: 'canceled',
    })
  })

  it('refuses a save from a form opened before Stripe ended it', async () => {
    const subscription = `sub_stale_${stamp}`
    const donor = await account('stale-monthly-donor')
    const recorder = await account('stale-monthly-recorder', [
      'donation:recorder',
    ])
    const row = await payload.create({
      collection: 'recurring-donations',
      data: {
        amount: 2500,
        donor: donor.id,
        processor: 'stripe',
        processorReference: subscription,
        startedAt: new Date().toISOString(),
      } as never,
      overrideAccess: true,
    })
    const form = await payload.findByID({
      collection: 'recurring-donations',
      depth: 0,
      id: row.id,
      overrideAccess: false,
      user: recorder as never,
    })
    const ended = {
      canceled_at: 1_790_000_000,
      ended_at: 1_790_100_000,
      id: subscription,
      status: 'canceled',
    }
    await handlers()['customer.subscription.deleted']!({
      event: {
        data: { object: ended },
        type: 'customer.subscription.deleted',
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: holding(ended),
    })
    await expect(
      payload.update({
        collection: 'recurring-donations',
        data: form as never,
        id: row.id,
        overrideAccess: false,
        user: recorder as never,
      }),
    ).rejects.toMatchObject({
      message:
        'This recurring donation changed since you opened it. Reload and try again.',
      status: 409,
    })
    expect(await pointer(subscription)).toMatchObject({ status: 'canceled' })
  })
})

describe('a monthly donation Stripe no longer knows', () => {
  const handlers = () =>
    getStripeWebhooks(payload).find((entry) => entry.owner === 'donation')!
      .handlers
  /** Stripe, answering that the subscription does not exist. */
  const forgetting = () =>
    ({
      ...stripeThatPaidWith('card'),
      subscriptions: {
        retrieve: async () => {
          throw new Stripe.errors.StripeInvalidRequestError({
            code: 'resource_missing',
            message: 'No such subscription',
            type: 'invalid_request_error',
          })
        },
      },
    }) as never

  it('is written from what the events carry', async () => {
    const subscription = `sub_missing_${stamp}`
    const deliver = async (type: string, object: Record<string, unknown>) =>
      handlers()[type]!({
        event: { data: { object }, type } as never,
        req: await createPayloadRequest({ payload }),
        stripe: forgetting(),
      })
    await deliver('checkout.session.completed', {
      amount_total: 1800,
      currency: 'usd',
      customer: `cus_missing_${stamp}`,
      customer_details: {
        email: `missing-${stamp}@example.test`,
        name: 'Mo Missing',
      },
      metadata: { paymentType: 'donation' },
      mode: 'subscription',
      subscription,
    })
    const pointer = async () =>
      (
        await payload.find({
          collection: 'recurring-donations',
          depth: 0,
          overrideAccess: true,
          where: { processorReference: { equals: subscription } },
        })
      ).docs[0]
    expect(await pointer()).toMatchObject({ status: 'active' })
    await deliver('customer.subscription.updated', {
      canceled_at: null,
      id: subscription,
      status: 'past_due',
    })
    expect(await pointer()).toMatchObject({ status: 'past_due' })
    await deliver('customer.subscription.deleted', {
      canceled_at: 1_790_000_000,
      id: subscription,
      status: 'canceled',
    })
    expect(await pointer()).toMatchObject({
      canceledAt: new Date(1_790_000_000 * 1000).toISOString(),
      status: 'canceled',
    })
  })
})

describe('a refund through Stripe', () => {
  const sinkDir = mkdtempSync(join(tmpdir(), 'donation-refund-'))
  const mails = () =>
    readdirSync(sinkDir).map(
      (file) =>
        JSON.parse(readFileSync(join(sinkDir, file), 'utf8')) as {
          subject: string
          to: string
        },
    )
  const refunded = (paymentIntent: string, fields = {}) => ({
    created: 1790870400,
    data: {
      object: {
        amount: 2500,
        amount_captured: 2500,
        amount_refunded: 2500,
        currency: 'usd',
        id: `ch_${paymentIntent}`,
        payment_intent: paymentIntent,
        refunded: true,
        ...fields,
      },
    },
  })
  /**
   * Delivers an event, Stripe read for its charge or dispute as it stands:
   * `now`, else what the event carries with one refund gone through.
   */
  const deliver = async (
    type: string,
    event: { created: number; data: { object: Record<string, unknown> } },
    now: Record<string, unknown> = {
      ...event.data.object,
      refunds: {
        data: [
          { amount: event.data.object.amount_refunded, status: 'succeeded' },
        ],
        has_more: false,
      },
    },
  ) =>
    REFUND_STRIPE_WEBHOOKS[type]!({
      event: event as never,
      req: await createPayloadRequest({ payload }),
      stripe: {
        charges: { retrieve: async () => now },
        disputes: { retrieve: async () => now },
        // The payment lookup also asks which invoice a payment paid.
        invoicePayments: { list: async () => ({ data: [] }) },
      } as never,
    })
  const getStatus = async (id: number | string) =>
    (
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id,
        overrideAccess: true,
      })
    ).status

  it('records a donation refunded before its checkout was recorded as refunded, and sends no receipt', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const address = `late-refund-${stamp}@example.test`
    const paymentIntent = `pi_late_${stamp}`
    const now = {
      ...refunded(paymentIntent).data.object,
      created: 1_700_000_000,
      disputed: false,
      payment_method_details: { type: 'card' },
      refunds: {
        data: [{ amount: 2500, status: 'succeeded' }],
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
      // The refund's own event comes first and finds no donation.
      await deliver('charge.refunded', refunded(paymentIntent), now)
      await getStripeWebhooks(payload).find(
        (entry) => entry.owner === 'donation',
      )!.handlers['checkout.session.completed']!({
        event: {
          data: {
            object: {
              amount_total: 2500,
              currency: 'usd',
              customer_details: { email: address, name: 'Lee Late' },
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
    expect(docs[0]).toMatchObject({
      receiptSent: false,
      refundedAmount: 2500,
      status: 'refunded',
    })
    expect(mails().filter((mail) => mail.to === address)).toEqual([])
  })

  it('marks a donation refunded in full and tells its donor the receipt no longer stands, and takes it back when the refund fails', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const donor = await account('refunded-donor')
    const donation = await donationFor(donor, undefined, {
      processorReference: `pi_refund_${stamp}`,
      method: 'card',
      receiptSent: true,
    })
    await deliver('charge.refunded', refunded(`pi_refund_${stamp}`))
    expect(await getStatus(donation.id)).toBe('refunded')
    // Queued with the refund's write, and sent by the mail queue's run.
    expect(mails().filter((mail) => mail.to === donor.email)).toEqual([])
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    const told = mails().filter((mail) => mail.to === donor.email)
    expect(told.map((mail) => mail.subject)).toEqual([
      expect.stringMatching(/was refunded/),
    ])
    // A redelivery changes nothing and tells nobody again.
    await deliver('charge.refunded', refunded(`pi_refund_${stamp}`))
    expect(mails().filter((mail) => mail.to === donor.email)).toHaveLength(1)

    const back = {
      amount: 2500,
      amount_refunded: 0,
      refunded: false,
      refunds: { data: [{ amount: 2500, status: 'failed' }], has_more: false },
    }
    await deliver(
      'refund.failed',
      {
        created: 1790870400,
        data: {
          object: {
            amount: 2500,
            charge: `ch_pi_refund_${stamp}`,
            currency: 'usd',
            id: `re_refund_${stamp}`,
            payment_intent: `pi_refund_${stamp}`,
          },
        },
      },
      back,
    )
    expect(await getStatus(donation.id)).toBe('completed')
    // The refund's own event, delivered again, finds it failed at Stripe.
    await deliver('charge.refunded', refunded(`pi_refund_${stamp}`), back)
    expect(
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: donation.id,
        overrideAccess: true,
      }),
    ).toMatchObject({ refundedAmount: 0, status: 'completed' })
    const { docs } = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: { reference: { equals: `pi_refund_${stamp}` } },
    })
    expect(docs).toHaveLength(1)
    expect(docs[0]?.memo).toMatch(/no longer counts as gone back on/)
  })

  it('marks a donation once and tells its donor once when two deliveries of the refund arrive together', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const donor = await account('twice-refunded-donor')
    const donation = await donationFor(donor, undefined, {
      processorReference: `pi_twice_${stamp}`,
      method: 'card',
      receiptSent: true,
    })
    await Promise.all(
      [1, 2].map(() =>
        deliver('charge.refunded', refunded(`pi_twice_${stamp}`)),
      ),
    )
    expect(await getStatus(donation.id)).toBe('refunded')
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    expect(mails().filter((mail) => mail.to === donor.email)).toHaveLength(1)
  })

  it('tells the staff of a dispute once when two deliveries arrive together, and once when it is won, and never its donor', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const staff = `disputes-staff-${stamp}@example.test`
    const options = getDonationOptions(payload)
    const keptNotify = options.notify
    options.notify = { failedPayments: () => [staff] }
    const donor = await account('disputed-donor')
    const donation = await donationFor(donor, undefined, {
      processorReference: `pi_dispute_${stamp}`,
      method: 'card',
      receiptSent: true,
    })
    /** A dispute's event as sent with `status`, Stripe holding it at `now`. */
    const dispute = (type: string, status: string, now = status) => {
      const object = {
        amount: 2500,
        currency: 'usd',
        evidence_details: { due_by: 1791734400 },
        id: `dp_${stamp}`,
        payment_intent: `pi_dispute_${stamp}`,
        reason: 'fraudulent',
        status,
      }
      return deliver(
        `charge.dispute.${type}`,
        { created: 1790870400, data: { object } },
        { ...object, status: now },
      )
    }
    // A notice is queued with its write, and sent by the mail queue's run.
    const told = async () => {
      await payload.jobs.run({ allQueues: true, overrideAccess: true })
      return mails()
        .filter((mail) => mail.to === staff)
        .map((mail) => mail.subject)
        .sort()
    }
    try {
      // The inbox row's key lets one of the two through; the other finds
      // the row, or is refused by it and delivered again.
      await Promise.allSettled([
        dispute('created', 'needs_response'),
        dispute('created', 'needs_response'),
      ])
      await dispute('funds_withdrawn', 'needs_response')
      expect(await getStatus(donation.id)).toBe('disputed')
      expect(await told()).toEqual([
        expect.stringMatching(/^A donation is disputed/),
      ])

      await dispute('closed', 'won')
      await dispute('funds_reinstated', 'won')
      // Its opening, handled after the win, finds it won at Stripe.
      await dispute('funds_withdrawn', 'needs_response', 'won')
      expect(await getStatus(donation.id)).toBe('completed')
      expect(await told()).toEqual([
        expect.stringMatching(/^A donation is disputed/),
        expect.stringMatching(/^A donation's dispute was won/),
      ])
      expect(mails().filter((mail) => mail.to === donor.email)).toEqual([])
    } finally {
      options.notify = keptNotify
    }
  })

  it('records a part of a donation refunded beside what was charged, and raises it saying so', async () => {
    const donor = await account('part-refunded-donor')
    const donation = await donationFor(donor, undefined, {
      processorReference: `pi_part_${stamp}`,
      method: 'card',
    })
    await deliver(
      'charge.refunded',
      refunded(`pi_part_${stamp}`, { amount_refunded: 1000, refunded: false }),
    )
    expect(
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: donation.id,
        overrideAccess: true,
      }),
    ).toMatchObject({ amount: 2500, refundedAmount: 1000, status: 'completed' })
    const { docs } = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: { reference: { equals: `pi_part_${stamp}` } },
    })
    expect(docs).toMatchObject([
      {
        amount: 1000,
        kind: 'refund',
        memo: expect.stringMatching(/recorded on: Donation of/),
        reverses: [{ collection: 'donations', doc: String(donation.id) }],
      },
    ])
  })

  it('refuses a save from a form opened before the refund was recorded', async () => {
    const donor = await account('stale-refund-donor')
    const recorder = await account('stale-refund-recorder', [
      'donation:recorder',
    ])
    const donation = await donationFor(donor, undefined, {
      processorReference: `pi_stale_${stamp}`,
      method: 'card',
    })
    const form = await payload.findByID({
      collection: 'donations',
      depth: 0,
      id: donation.id,
      overrideAccess: false,
      user: recorder as never,
    })
    await deliver('charge.refunded', refunded(`pi_stale_${stamp}`))
    await expect(
      payload.update({
        collection: 'donations',
        data: form as never,
        id: donation.id,
        overrideAccess: false,
        user: recorder as never,
      }),
    ).rejects.toMatchObject({
      message:
        'This donation changed since you opened it. Reload and try again.',
      status: 409,
    })
    expect(
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: donation.id,
        overrideAccess: true,
      }),
    ).toMatchObject({ refundedAmount: 2500, status: 'refunded' })
  })
})

describe('who reaches the ledger', () => {
  it('shows the donation recorder every donation with its note, and the donor their own without it', async () => {
    const donor = await account('noted-donor')
    const recorder = await account('recorder', ['donation:recorder'])
    const donation = await donationFor(
      donor,
      'Called to confirm the check number.',
    )

    const asProcessor = await payload.findByID({
      collection: 'donations',
      id: donation.id,
      depth: 0,
      overrideAccess: false,
      user: recorder as never,
    })
    expect(asProcessor.note).toBe('Called to confirm the check number.')

    const asDonor = await payload.findByID({
      collection: 'donations',
      id: donation.id,
      depth: 0,
      overrideAccess: false,
      user: donor as never,
    })
    expect(asDonor.amount).toBe(2500)
    expect(asDonor.note).toBeUndefined()
  })

  it('names the donor in the ledger’s list for the donation recorder, from the account chosen', async () => {
    const donor = await payload.create({
      collection: 'users',
      data: {
        email: `named-donor-${stamp}@example.test`,
        name: 'Dana Donor',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const recorder = await account('listing-recorder', ['donation:recorder'])
    const donation = await donationFor(donor)
    const listed = await payload.findByID({
      collection: 'donations',
      id: donation.id,
      depth: 0,
      overrideAccess: false,
      user: recorder as never,
    })
    expect(listed).toMatchObject({
      email: `named-donor-${stamp}@example.test`,
      name: 'Dana Donor',
    })
    // With no account chosen, the address is the donor's record and asked.
    await expect(
      payload.create({
        collection: 'donations',
        data: {
          amount: 2500,
          currency: 'usd',
          donatedAt: new Date().toISOString(),
          method: 'check',
        } as never,
        overrideAccess: false,
        user: recorder as never,
      }),
    ).rejects.toThrow(/email/i)
  })

  it('shows who entered a donation to the recorder, never to its donor', async () => {
    const donor = await account('stamped-donor')
    const recorder = await account('stamps-recorder', ['donation:recorder'])
    const entered = await payload.create({
      collection: 'donations',
      data: {
        amount: 3000,
        currency: 'usd',
        donatedAt: new Date().toISOString(),
        donor: donor.id,
        method: 'cash',
        status: 'completed',
      } as never,
      overrideAccess: false,
      user: recorder as never,
    })
    const read = async (user: unknown) =>
      (await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: entered.id,
        overrideAccess: false,
        user: user as never,
      })) as unknown as Record<string, unknown>
    const own = await read(donor)
    expect(own.amount).toBe(3000)
    expect(own).not.toHaveProperty('createdBy')
    expect(own).not.toHaveProperty('updatedBy')
    expect(await read(recorder)).toHaveProperty('createdBy')
  })

  it('shows nothing to a person whose job is elsewhere', async () => {
    const donor = await account('elsewhere-donor')
    // A role of the site's that answers none of the module's permissions.
    const editor = await account('elsewhere', ['editor'])
    const donation = await donationFor(donor)
    for (const collection of ['donations', 'recurring-donations'] as const) {
      const found = await payload.find({
        collection,
        overrideAccess: false,
        user: editor as never,
      })
      expect(found.totalDocs, collection).toBe(0)
    }
    await expect(
      payload.update({
        collection: 'donations',
        id: donation.id,
        data: { note: 'not mine to write' } as never,
        overrideAccess: false,
        user: editor as never,
      }),
    ).rejects.toThrow(/not allowed/)
  })

  it('lets the donation recorder enter, correct and remove a donation, and a donor none of it', async () => {
    const donor = await account('writes-donor')
    const recorder = await account('writes-recorder', ['donation:recorder'])
    const data = {
      amount: 4000,
      currency: 'usd',
      donatedAt: new Date().toISOString(),
      donor: donor.id,
      method: 'cash',
      status: 'completed',
    }
    await expect(
      payload.create({
        collection: 'donations',
        data: data as never,
        overrideAccess: false,
        user: donor as never,
      }),
    ).rejects.toThrow(/not allowed/)

    const entered = await payload.create({
      collection: 'donations',
      data: data as never,
      overrideAccess: false,
      user: recorder as never,
    })
    const enterer = entered.createdBy?.value
    expect(typeof enterer === 'object' ? enterer?.id : enterer).toBe(
      recorder.id,
    )

    await expect(
      payload.update({
        collection: 'donations',
        id: entered.id,
        data: { amount: 1 } as never,
        overrideAccess: false,
        user: donor as never,
      }),
    ).rejects.toThrow(/not allowed/)
    const corrected = await payload.update({
      collection: 'donations',
      id: entered.id,
      data: { amount: 4500 } as never,
      overrideAccess: false,
      user: recorder as never,
    })
    expect(corrected.amount).toBe(4500)

    // Paid, it is corrected or refunded, never deleted.
    await expect(
      payload.delete({
        collection: 'donations',
        id: entered.id,
        overrideAccess: false,
        user: recorder as never,
      }),
    ).rejects.toThrow(/cannot be deleted/)
  })

  const ask = async (
    endpoint: (typeof donationLetterEndpoints)[number],
    user: unknown,
    {
      query = '',
      routeParams = {},
    }: { query?: string; routeParams?: Record<string, string> } = {},
  ) => {
    const req = await createPayloadRequest({
      user: (user ?? undefined) as never,
      payload,
    })
    Object.assign(req, { searchParams: new URLSearchParams(query) })
    req.routeParams = routeParams
    return (await getAnswer(endpoint, req)).status
  }

  it('hands a donation’s verification code to its donor and to whoever reads every donation, and to nobody else', async () => {
    const donor = await account('code-donor')
    const other = await account('code-other')
    const recorder = await account('code-recorder', ['donation:recorder'])
    const donation = await donationFor(donor)
    const code = donationLetterEndpoints.find((endpoint) =>
      endpoint.path.endsWith('/code'),
    )!
    const query = `type=donation&id=${donation.id}`
    expect(await ask(code, donor, { query })).toBe(200)
    expect(await ask(code, recorder, { query })).toBe(200)
    expect(await ask(code, other, { query })).toBe(403)
    expect(await ask(code, null, { query })).toBe(403)
  })

  it('sends a receipt only for whoever keeps the ledger', async () => {
    const donor = await account('receipt-donor')
    const donation = await donationFor(donor)
    const routeParams = { id: String(donation.id) }
    expect(await ask(sendReceiptEndpoint, donor, { routeParams })).toBe(403)
    expect(await ask(sendReceiptEndpoint, null, { routeParams })).toBe(403)
    const recorder = await account('receipt-recorder', ['donation:recorder'])
    expect(await ask(sendReceiptEndpoint, recorder, { routeParams })).not.toBe(
      403,
    )
  })

  it('answers staff 404 for a receipt of a donation that is not there', async () => {
    const recorder = await account('missing-recorder', ['donation:recorder'])
    for (const id of ['999999999', 'not-an-id']) {
      expect(
        await ask(sendReceiptEndpoint, recorder, { routeParams: { id } }),
      ).toBe(404)
    }
  })
})

describe('a donation is for a location, and its letters are its legal entity’s', () => {
  type Id = number | string
  let trust: { id: Id }
  let foundation: { id: Id }
  let eastside: { id: Id }
  let sideHall: { id: Id }

  const ask = async (
    endpoint: (typeof donationLetterEndpoints)[number],
    user: unknown,
    query = '',
  ) => {
    const req = await createPayloadRequest({
      user: (user ?? undefined) as never,
      payload,
    })
    Object.assign(req, { searchParams: new URLSearchParams(query) })
    const response = await getAnswer(endpoint, req)
    return {
      body: (await response.json()) as Record<string, unknown>,
      status: response.status,
    }
  }
  const endpoint = (suffix: string) =>
    donationLetterEndpoints.find((each) => each.path.endsWith(suffix))!

  beforeAll(async () => {
    trust = await payload.create({
      collection: 'legal-entities',
      data: {
        taxId: '36-0000001',
        legalName: `Example Organization ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    foundation = await payload.create({
      collection: 'legal-entities',
      data: {
        taxId: '38-0000002',
        legalName: `Example Foundation ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const main = (await getMainLocation(payload))!
    await payload.update({
      collection: 'locations',
      id: main.id,
      data: { legalEntity: trust.id } as never,
      overrideAccess: true,
    })
    // Shares the main location's entity by naming none; its donations are still its own.
    eastside = await payload.create({
      collection: 'locations',
      data: { name: `Eastside ${stamp}`, slug: `eastside-${stamp}` } as never,
      overrideAccess: true,
    })
    sideHall = await payload.create({
      collection: 'locations',
      data: {
        legalEntity: foundation.id,
        name: `Side Hall ${stamp}`,
        slug: `foundation-${stamp}`,
      } as never,
      overrideAccess: true,
    })
  })

  it('gives a donation with no location the main one, and keeps the one it names', async () => {
    const donor = await account('placed-donor')
    const main = (await getMainLocation(payload))!
    const unplaced = await donationFor(donor)
    expect(String(unplaced.location)).toBe(String(main.id))
    const placed = await donationFor(donor, undefined, {
      location: eastside.id,
    })
    expect(String(placed.location)).toBe(String(eastside.id))
  })

  it('lets the donation recorder say which location a donation is for', async () => {
    const donor = await account('moved-donor')
    const recorder = await account('moving-recorder', ['donation:recorder'])
    const donation = await donationFor(donor)
    const moved = await payload.update({
      collection: 'donations',
      id: donation.id,
      data: { location: sideHall.id } as never,
      depth: 0,
      overrideAccess: false,
      user: recorder as never,
    })
    expect(String(moved.location)).toBe(String(sideHall.id))
  })

  it('records the location the donor chose on the donate form, from the session’s metadata', async () => {
    const donor = await account('chooser')
    const fresh = await payload.findByID({
      collection: 'users',
      id: donor.id,
      depth: 0,
      overrideAccess: true,
    })
    const handlers = getStripeWebhooks(payload).find(
      (entry) => entry.owner === 'donation',
    )!.handlers
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 1800,
            client_reference_id: fresh.publicId,
            currency: 'usd',
            metadata: {
              location: `foundation-${stamp}`,
              paymentType: 'donation',
            },
            mode: 'payment',
            payment_intent: `pi_placed_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    const recorded = await payload.find({
      collection: 'donations',
      depth: 0,
      where: { externalReference: { equals: `pi_placed_${stamp}` } },
      overrideAccess: true,
    })
    expect(String(recorded.docs[0]?.location)).toBe(String(sideHall.id))
  })

  it('tells the account page which legal entity each location’s donations are received by', async () => {
    const donor = await account('identities-donor')
    expect((await ask(endpoint('/identities'), null)).status).toBe(401)
    const { body, status } = await ask(endpoint('/identities'), donor)
    expect(status).toBe(200)
    const locations = body.locations as { entity: string; id: string }[]
    const getEntity = (id: Id) =>
      locations.find((each) => each.id === String(id))?.entity
    expect(getEntity(eastside.id)).toBe(String(trust.id))
    expect(getEntity(sideHall.id)).toBe(String(foundation.id))
    expect(body.fallbackEntity).toBe(String(trust.id))
    expect(
      (body.entities as { taxId: string }[]).map((each) => each.taxId),
    ).toEqual(expect.arrayContaining(['36-0000001', '38-0000002']))
  })

  it('writes one annual letter per legal entity, each verified for its own donations only', async () => {
    const donor = await account('two-letters')
    const year = new Date().getUTCFullYear()
    await donationFor(donor, undefined, { amount: 1000 })
    await donationFor(donor, undefined, { amount: 2000, location: eastside.id })
    await donationFor(donor, undefined, { amount: 4000, location: sideHall.id })

    const codeFor = async (entity: Id) => {
      const answered = await ask(
        endpoint('/code'),
        donor,
        `type=annual&year=${year}&entity=${entity}`,
      )
      expect(answered.status).toBe(200)
      return answered.body.code as string
    }
    const trustCode = await codeFor(trust.id)
    const foundationCode = await codeFor(foundation.id)
    expect(trustCode).not.toBe(foundationCode)
    // No entity named is the main location's.
    expect(
      (await ask(endpoint('/code'), donor, `type=annual&year=${year}`)).body
        .code,
    ).toBe(trustCode)
    expect(
      (
        await ask(
          endpoint('/code'),
          donor,
          `type=annual&year=${year}&entity=00000000-0000-7000-8000-000000000000`,
        )
      ).status,
    ).toBe(400)

    const verify = async (code: string) =>
      (await ask(donationVerifyEndpoint, null, `code=${code}`)).body
    // The main location's and Eastside's donations, which share an entity.
    expect(await verify(trustCode)).toMatchObject({
      donationCount: 2,
      legalName: `Example Organization ${stamp}`,
      totals: [{ amount: '$30.00', currency: 'usd' }],
      valid: true,
    })
    expect(await verify(foundationCode)).toMatchObject({
      donationCount: 1,
      legalName: `Example Foundation ${stamp}`,
      totals: [{ amount: '$40.00', currency: 'usd' }],
      valid: true,
    })
  })

  it('verifies a receipt under the legal entity of its donation’s location', async () => {
    const donor = await account('receipt-entity')
    const donation = await donationFor(donor, undefined, {
      location: sideHall.id,
    })
    const { body } = await ask(
      endpoint('/code'),
      donor,
      `type=donation&id=${donation.id}`,
    )
    const verified = await ask(
      donationVerifyEndpoint,
      null,
      `code=${body.code as string}`,
    )
    expect(verified.body).toMatchObject({
      legalName: `Example Foundation ${stamp}`,
      valid: true,
    })
  })

  it('lets what the donation recorder enters hold: a donation for one location, receipted by another’s entity', async () => {
    // A check payable to the Organization and marked for Side Hall: Side
    // Hall's revenue, receipted as the books have it.
    const donor = await account('entered-holds')
    const recorder = await account('entered-recorder', ['donation:recorder'])
    const year = new Date().getUTCFullYear()
    const donation = await payload.create({
      collection: 'donations',
      data: {
        amount: 50000,
        currency: 'usd',
        donatedAt: new Date().toISOString(),
        donor: donor.id,
        location: sideHall.id,
        method: 'check',
        receiptingEntity: trust.id,
        status: 'completed',
      } as never,
      depth: 0,
      overrideAccess: false,
      user: recorder as never,
    })
    expect(String(donation.location)).toBe(String(sideHall.id))

    const receipt = await ask(
      endpoint('/code'),
      donor,
      `type=donation&id=${donation.id}`,
    )
    expect(
      (
        await ask(
          donationVerifyEndpoint,
          null,
          `code=${receipt.body.code as string}`,
        )
      ).body,
    ).toMatchObject({
      legalName: `Example Organization ${stamp}`,
      valid: true,
    })

    // The Organization's annual letter counts it; the Foundation's does not.
    const annual = async (entity: Id) => {
      const { body } = await ask(
        endpoint('/code'),
        donor,
        `type=annual&year=${year}&entity=${entity}`,
      )
      return (
        await ask(donationVerifyEndpoint, null, `code=${body.code as string}`)
      ).body
    }
    expect(await annual(trust.id)).toMatchObject({
      donationCount: 1,
      totals: [{ amount: '$500.00', currency: 'usd' }],
    })
    // The entity that receipted nothing that year has no letter to verify.
    expect(
      (
        await ask(
          endpoint('/code'),
          donor,
          `type=annual&year=${year}&entity=${foundation.id}`,
        )
      ).status,
    ).toBe(404)

    // A donor does not choose who receipts their donation.
    await expect(
      payload.update({
        collection: 'donations',
        id: donation.id,
        data: { receiptingEntity: foundation.id } as never,
        overrideAccess: false,
        user: donor as never,
      }),
    ).rejects.toThrow(/not allowed/)

    // An entity a donation names is not deleted from under its receipt, though
    // no location names it.
    const unplaced = await payload.create({
      collection: 'legal-entities',
      data: { legalName: `Unplaced ${stamp}` } as never,
      overrideAccess: true,
    })
    await donationFor(donor, undefined, { receiptingEntity: unplaced.id })
    await expect(
      payload.delete({
        collection: 'legal-entities',
        id: unplaced.id,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/receipted/)
  })

  it('thanks a donor for a donation a fund receipts, and gives it no receipt and no line of the annual letter', async () => {
    const donor = await account('fund-donor')
    const year = new Date().getUTCFullYear()
    await donationFor(donor, undefined, { amount: 1000 })
    const grant = await donationFor(donor, undefined, {
      amount: 900000,
      receiptedBy: 'donor-advised-fund',
      receiptedByName: 'A Charitable Fund',
      // Said of a donation we do not receipt, it is dropped.
      receiptingEntity: trust.id,
    })
    expect(grant.receiptingEntity ?? null).toBeNull()
    expect(grant.receiptedByName).toBe('A Charitable Fund')

    const receipt = await ask(
      endpoint('/code'),
      donor,
      `type=donation&id=${grant.id}`,
    )
    expect(receipt.status).toBe(422)

    const { body } = await ask(
      endpoint('/code'),
      donor,
      `type=annual&year=${year}&entity=${trust.id}`,
    )
    expect(
      (await ask(donationVerifyEndpoint, null, `code=${body.code as string}`))
        .body,
    ).toMatchObject({
      donationCount: 1,
      totals: [{ amount: '$10.00', currency: 'usd' }],
    })
  })

  it('lets the donations administrator keep a legal entity, and the donation recorder not', async () => {
    const administrator = await account('entity-admin', [
      'donation:administrator',
    ])
    const recorder = await account('entity-recorder', ['donation:recorder'])
    const renamed = await payload.update({
      collection: 'legal-entities',
      id: foundation.id,
      data: { signatoryName: 'A. Signatory' } as never,
      overrideAccess: false,
      user: administrator as never,
    })
    expect(renamed.signatoryName).toBe('A. Signatory')
    await expect(
      payload.update({
        collection: 'legal-entities',
        id: foundation.id,
        data: { taxId: '11-1111111' } as never,
        overrideAccess: false,
        user: recorder as never,
      }),
    ).rejects.toThrow(/not allowed/)
  })
})

describe('the donate page, generated for a visitor', () => {
  it('words the ways to donate for the location chosen, and says what its legal entity is', async () => {
    const trust = await payload.create({
      collection: 'legal-entities',
      data: {
        taxId: '36-0000077',
        legalName: `Example Organization ${stamp}`,
        mailingAddress: {
          locality: 'Eastfield',
          postalCode: '43004',
          region: 'OH',
          streetAddress: '1 Main Street',
        },
        taxStatus: 'us-501c3',
      } as never,
      overrideAccess: true,
    })
    const main = (await getMainLocation(payload))!
    await payload.update({
      collection: 'locations',
      id: main.id,
      data: { legalEntity: trust.id } as never,
      overrideAccess: true,
    })
    const outlet = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Outlet ${stamp}`,
        slug: `outlet-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    // The outlet's own PayPal button, named by its slug as a config names
    // a location.
    const options = getDonationOptions(payload) as { paypalByLocation: unknown }
    const kept = options.paypalByLocation
    options.paypalByLocation = [
      { link: 'https://paypal.example/outlet', location: outlet.slug },
    ]

    const forMain = await waysToDonate(payload, 'en')
    expect(forMain.introduction).toBe('Thank you for keeping the lamp lit.')
    expect(forMain.statement).toBe(
      `Example Organization ${stamp} is a 501(c)(3) tax-exempt organization (EIN 36-0000077). Donations are tax-deductible to the extent allowed by law.`,
    )
    expect(forMain.ways.map((way) => way.kind)).toEqual([
      'check',
      'zelle',
      'paypal',
      'employer-matching',
      'giving-platform',
      'securities',
    ])
    const [check, zelle, paypal, matching, fund, securities] = forMain.ways
    // A check is the organization's; the memo carries the donor's choice.
    expect(check!.lines).toEqual([
      `Make your check payable to Example Organization ${stamp}.`,
      'Mail it to:',
      '1 Main Street',
      'Eastfield, OH 43004',
      'Write the location your donation is for on the memo line.',
    ])
    // A Zelle memo reaches nobody, so none is asked for.
    expect(zelle!.lines.at(-1)).toBe(
      `A donation by Zelle is counted for ${main.name} unless you tell us otherwise.`,
    )
    expect(paypal!.link).toBe('https://paypal.example/main')
    expect(matching!.lines).toEqual([
      'Your employer may match your donation. We are listed on Benevity.',
    ])
    expect(fund).toMatchObject({
      lines: [
        'Donate through PayPal Giving Fund, which is the charity of record for your donation and sends you the tax receipt.',
      ],
      link: 'https://giving.example/fund',
    })
    expect(securities).toMatchObject({
      lines: [
        'To donate stock or other securities, ask us first: treasurer@example.test.',
      ],
      note: 'We confirm each transfer by email.',
    })

    // A location with a PayPal button of its own gets it, and the
    // statement is still its entity's: the outlet names none, so the
    // Organization's.
    const forOutlet = await waysToDonate(payload, 'es', outlet.slug)
    options.paypalByLocation = kept
    expect(forOutlet.ways.find((way) => way.kind === 'paypal')!.link).toBe(
      'https://paypal.example/outlet',
    )
    // The organization's words in the reader's language, and in the default
    // language where it wrote none in theirs.
    expect(forOutlet.introduction).toBe(
      'Gracias por mantener la lámpara encendida.',
    )
    expect(forOutlet.ways.find((way) => way.kind === 'securities')!.note).toBe(
      'We confirm each transfer by email.',
    )
    expect(forOutlet.statement).toContain('sección 501(c)(3)')
    expect(forOutlet.ways[0]!.lines[0]).toContain('a nombre de')
  })

  it('logs a PayPal link for a location no location has, once, and skips it', async () => {
    const options = getDonationOptions(payload) as { paypalByLocation: unknown }
    const kept = options.paypalByLocation
    const warn = vi.spyOn(payload.logger, 'warn')
    options.paypalByLocation = [
      { link: 'https://paypal.example/gone', location: `gone-${stamp}` },
    ]
    try {
      const first = await waysToDonate(payload, 'en', `gone-${stamp}`)
      await waysToDonate(payload, 'en')
      const told = warn.mock.calls.filter((call) =>
        JSON.stringify(call).includes(`gone-${stamp}`),
      )
      expect(told).toHaveLength(1)
      expect(first.ways.find((way) => way.kind === 'paypal')!.link).toBe(
        'https://paypal.example/main',
      )
    } finally {
      options.paypalByLocation = kept
      warn.mockRestore()
    }
  })

  it('words a donor-advised fund with the legal entity’s name and tax ID, a sponsor’s name where given', async () => {
    const options = getDonationOptions(payload) as { waysToDonate: unknown }
    const kept = options.waysToDonate
    const untaxed = await payload.create({
      collection: 'legal-entities',
      data: { legalName: `Example Trust ${stamp}` } as never,
      overrideAccess: true,
    })
    const annex = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        legalEntity: untaxed.id,
        name: `Annex ${stamp}`,
        slug: `annex-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    options.waysToDonate = [
      // Neither a sponsor nor a link: one row for every sponsor.
      { kind: 'donor-advised-fund' },
      {
        kind: 'donor-advised-fund',
        link: 'https://daf.example/grant',
        name: 'Example Charitable',
      },
    ]
    try {
      const main = (await getMainLocation(payload))!
      const entity = (await payload.findByID({
        collection: 'legal-entities',
        depth: 0,
        id: getId(main.legalEntity)!,
        overrideAccess: true,
      })) as { legalName: string; taxId: string }
      const funds = (await waysToDonate(payload, 'en')).ways.filter(
        (way) => way.kind === 'donor-advised-fund',
      )
      expect(funds).toEqual([
        {
          kind: 'donor-advised-fund',
          label: 'Donor-advised fund',
          lines: [
            `Recommend a grant from your donor-advised fund to ${entity.legalName}, tax ID ${entity.taxId}.`,
          ],
        },
        {
          kind: 'donor-advised-fund',
          label: 'Donor-advised fund',
          lines: [
            `Recommend a grant from your donor-advised fund at Example Charitable to ${entity.legalName}, tax ID ${entity.taxId}.`,
          ],
          link: 'https://daf.example/grant',
        },
      ])
      // An entity with no tax ID on file: the same sentences without it.
      const atAnnex = (await waysToDonate(payload, 'en', annex.slug)).ways
      expect(
        atAnnex
          .filter((way) => way.kind === 'donor-advised-fund')
          .map((way) => way.lines[0]),
      ).toEqual([
        `Recommend a grant from your donor-advised fund to Example Trust ${stamp}.`,
        `Recommend a grant from your donor-advised fund at Example Charitable to Example Trust ${stamp}.`,
      ])
    } finally {
      options.waysToDonate = kept
    }
  })

  it('offers no way to pay outside the processor and no other way to donate where the site lists none', async () => {
    const payment = getPaymentOptions(payload) as { waysToPay: unknown }
    const donation = getDonationOptions(payload) as {
      waysToDonate: unknown
      waysToDonateIntroduction: unknown
    }
    const kept = [
      payment.waysToPay,
      donation.waysToDonate,
      donation.waysToDonateIntroduction,
    ] as const
    payment.waysToPay = []
    donation.waysToDonate = []
    donation.waysToDonateIntroduction = null
    try {
      const none = await waysToDonate(payload, 'en')
      expect(none.ways).toEqual([])
      expect(none.introduction).toBeNull()
    } finally {
      ;[
        payment.waysToPay,
        donation.waysToDonate,
        donation.waysToDonateIntroduction,
      ] = kept
    }
  })

  it('words a receipt’s tax line in the language its body is written in', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'donation-receipt-language-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const entity = await payload.create({
        collection: 'legal-entities',
        data: {
          taxId: '36-0000078',
          legalName: `Example Foundation ${stamp}`,
          taxStatus: 'us-501c3',
        } as never,
        overrideAccess: true,
      })
      const address = `lector-${stamp}@example.test`
      await sendDonationReceiptEmail({
        donation: {
          amount: 2500,
          currency: 'usd',
          donatedAt: '2026-12-10T18:00:00.000Z',
          receiptingEntity: entity.id,
        } as never,
        donorEmail: address,
        donorMailLocale: 'es',
        donorName: 'Lucía Lectora',
        payload,
      })
      const [receipt] = readdirSync(sinkDir)
        .map(
          (file) =>
            JSON.parse(readFileSync(join(sinkDir, file), 'utf8')) as {
              text: string
              to: string
            },
        )
        .filter((sent) => sent.to === address)
      // The body is English: so is its tax line, whatever the donor reads.
      expect(receipt?.text).toContain('Thank you for your generous donation')
      expect(receipt?.text).toContain('is a 501(c)(3) tax-exempt organization')
      expect(receipt?.text).not.toContain('sección 501(c)(3)')
    } finally {
      mail.sink = previousSink
    }
  })

  it('reads a legal entity’s own tax statement in the receipt’s language', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'donation-receipt-statement-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const entity = await payload.create({
        collection: 'legal-entities',
        data: {
          legalName: `Example Foundation ${stamp} statement`,
          taxStatement: 'Donations are deductible where the law allows.',
        } as never,
        locale: 'en',
        overrideAccess: true,
      })
      await payload.update({
        collection: 'legal-entities',
        data: {
          taxStatement: 'Las donaciones son deducibles según la ley.',
        } as never,
        id: entity.id,
        locale: 'es',
        overrideAccess: true,
      })
      const address = `declaracion-${stamp}@example.test`
      await sendDonationReceiptEmail({
        donation: {
          amount: 2500,
          currency: 'usd',
          donatedAt: '2026-12-10T18:00:00.000Z',
          receiptingEntity: entity.id,
        } as never,
        donorEmail: address,
        donorMailLocale: 'es',
        donorName: 'Lucía Lectora',
        payload,
      })
      const [receipt] = readdirSync(sinkDir)
        .map(
          (file) =>
            JSON.parse(readFileSync(join(sinkDir, file), 'utf8')) as {
              text: string
              to: string
            },
        )
        .filter((sent) => sent.to === address)
      // No Spanish receipt is shipped, so the whole of it is English.
      expect(receipt?.text).toContain(
        'Donations are deductible where the law allows.',
      )
      expect(receipt?.text).not.toContain('Las donaciones son deducibles')
    } finally {
      mail.sink = previousSink
    }
  })
})

describe('a donor may cover the processor’s fee', () => {
  const rates = { fixed: 30, percent: 2.2, recurringPercent: 0.7 }
  /** The plugin's resolved option, as `processingFee` in the config sets it. */
  type Fee = ReturnType<typeof getDonationOptions>['processingFee']
  const kept: { fee?: Fee } = {}
  const feeOption = (fee: Fee) => {
    const options = getDonationOptions(payload) as { processingFee: Fee }
    kept.fee ??= options.processingFee
    options.processingFee = fee
  }

  afterAll(() => {
    if ('fee' in kept) feeOption(kept.fee!)
  })

  it('keeps no rate in a global', () => {
    expect(payload.globals.config.map(({ slug }) => slug)).not.toContain(
      'payment-instructions',
    )
  })

  it('offers the rates of the plugin’s option on the donate page, and none where it is false', async () => {
    feeOption(rates)
    expect((await waysToDonate(payload, 'en')).processingFee).toEqual(rates)

    feeOption(null)
    expect((await waysToDonate(payload, 'en')).processingFee).toBeNull()
  })

  it('refuses a checkout that asks to cover the fee where it is not offered', async () => {
    feeOption(null)
    const donor = await account('fee-refused')
    const user = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: donor.id,
      overrideAccess: true,
    })
    const opened: unknown[] = []
    const fake = {
      checkout: {
        sessions: {
          create: async (params: unknown) => {
            opened.push(params)
            return { url: 'https://checkout.example/session' }
          },
        },
      },
      customers: { create: async () => ({ id: `cus_refused_${stamp}` }) },
    }
    const adapter = getPaymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () => fake as never
    const checkout = async (body: Record<string, unknown>) => {
      const req = await createPayloadRequest({ user: user as never, payload })
      req.data = { locale: 'en', ...body }
      return createCheckoutEndpoint.handler(req)
    }
    try {
      await expect(
        checkout({ amount: 5000, coverFee: true, frequency: 'one-time' }),
      ).rejects.toMatchObject({ status: 400 })
      expect(opened).toEqual([])
      // Unticked, the donation alone is taken.
      expect(
        (await checkout({ amount: 5000, frequency: 'one-time' })).status,
      ).toBe(200)
      expect(opened).toHaveLength(1)
    } finally {
      adapter.client = client
    }
  })

  it('charges the donation and the fee worked out on the server, and records both as the donation', async () => {
    feeOption(rates)
    const donor = await account('fee-donor')
    const user = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: donor.id,
      overrideAccess: true,
    })

    // What the processor was asked for, and nothing charged.
    type Asked = {
      line_items: {
        price_data: {
          product_data: { name: string }
          recurring?: unknown
          unit_amount: number
        }
      }[]
      locale?: string
      metadata: Record<string, string>
      submit_type?: string
      payment_intent_data?: { metadata: Record<string, string> }
      subscription_data?: { metadata: Record<string, string> }
    }
    const asked: Asked[] = []
    const fake = {
      checkout: {
        sessions: {
          create: async (params: Asked) => {
            asked.push(params)
            return { url: 'https://checkout.example/session' }
          },
        },
      },
      customers: { create: async () => ({ id: `cus_fee_${stamp}` }) },
    }
    const adapter = getPaymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () => fake as never
    const checkout = async (body: Record<string, unknown>) => {
      const req = await createPayloadRequest({ user: user as never, payload })
      req.data = { locale: 'en', ...body }
      return createCheckoutEndpoint.handler(req)
    }
    try {
      // The donor asks to cover it; the amount of it is never theirs to say.
      const covered = await checkout({
        amount: 5000,
        coverFee: true,
        coveredFee: 1,
        frequency: 'one-time',
      })
      expect(covered.status).toBe(200)
      const oneTime = asked.at(-1)!
      expect(
        oneTime.line_items.map((item) => item.price_data.unit_amount),
      ).toEqual([5000, 144])
      expect(oneTime.metadata.coveredFee).toBe('144')
      // Only what the webhook reads: the account is the session's reference.
      expect(oneTime.metadata).not.toHaveProperty('donorId')
      expect(oneTime.metadata).not.toHaveProperty('frequency')
      // Stripe's page names each line and says the button donates.
      expect(
        oneTime.line_items.map((item) => item.price_data.product_data.name),
      ).toEqual(['Donation', 'Toward processing fees'])
      expect(oneTime.submit_type).toBe('donate')
      expect(oneTime.payment_intent_data!.metadata.coveredFee).toBe('144')

      // A monthly donation pays the billing percentage too.
      await checkout({ amount: 5000, coverFee: true, frequency: 'monthly' })
      const monthly = asked.at(-1)!
      const monthlyFee = getCoveredFee(5000, rates, 'monthly')
      expect(monthlyFee).toBeGreaterThan(144)
      expect(monthly.line_items[1]!.price_data).toMatchObject({
        recurring: { interval: 'month' },
        unit_amount: monthlyFee,
      })
      expect(monthly.subscription_data!.metadata.coveredFee).toBe(
        String(monthlyFee),
      )
      expect(
        monthly.line_items.map((item) => item.price_data.product_data.name),
      ).toEqual(['Monthly donation', 'Toward processing fees'])
      // Stripe offers `donate` in payment mode only.
      expect(monthly.submit_type).toBeUndefined()

      // In Spanish, the lines are the plugin's Spanish, and so is the page.
      await checkout({
        amount: 5000,
        coverFee: true,
        frequency: 'one-time',
        locale: 'es',
      })
      expect(
        asked
          .at(-1)!
          .line_items.map((item) => item.price_data.product_data.name),
      ).toEqual(['Donación', 'Para las comisiones de pago'])
      expect(asked.at(-1)!.locale).toBe('es')
      await checkout({ amount: 5000, frequency: 'monthly', locale: 'es' })
      expect(asked.at(-1)!.line_items[0]!.price_data.product_data.name).toBe(
        'Donación mensual',
      )

      // Unticked, the donation alone.
      await checkout({ amount: 5000, frequency: 'one-time' })
      expect(asked.at(-1)!.line_items).toHaveLength(1)
      expect(asked.at(-1)!.metadata.coveredFee).toBeUndefined()

      // The currency is the plugin's: a body that names another opens
      // nothing, and one that names the same is taken.
      const before = asked.length
      await expect(
        checkout({ amount: 2500, currency: 'jpy', frequency: 'one-time' }),
      ).rejects.toMatchObject({ status: 400 })
      expect(asked).toHaveLength(before)
      expect(
        (
          await checkout({
            amount: 2500,
            currency: 'USD',
            frequency: 'one-time',
          })
        ).status,
      ).toBe(200)
    } finally {
      adapter.client = client
    }

    const handlers = getStripeWebhooks(payload).find(
      (entry) => entry.owner === 'donation',
    )!.handlers
    const recorded = async (reference: string) =>
      (
        await payload.find({
          collection: 'donations',
          depth: 0,
          overrideAccess: true,
          where: { externalReference: { equals: reference } },
        })
      ).docs[0]

    // One donation: the amount is the whole charge, the fee kept beside it.
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 5144,
            client_reference_id: user.publicId,
            currency: 'usd',
            metadata: { coveredFee: '144', paymentType: 'donation' },
            mode: 'payment',
            payment_intent: `pi_fee_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(await recorded(`pi_fee_${stamp}`)).toMatchObject({
      amount: 5144,
      coveredFee: 144,
    })

    // A charge in a code that is not a currency is neither recorded nor
    // receipted: not a donation, not a monthly one, not an invoice of one.
    // The payments inbox cannot hold the code either, so it is logged.
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 5000,
            client_reference_id: user.publicId,
            currency: 'xyz',
            metadata: { paymentType: 'donation' },
            mode: 'payment',
            payment_intent: `pi_unknown_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(await recorded(`pi_unknown_${stamp}`)).toBeUndefined()
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 5000,
            client_reference_id: user.publicId,
            currency: 'xyz',
            customer: `cus_unknown_${stamp}`,
            metadata: { paymentType: 'donation' },
            mode: 'subscription',
            subscription: `sub_unknown_${stamp}`,
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(
      (
        await payload.find({
          collection: 'recurring-donations',
          depth: 0,
          overrideAccess: true,
          where: { processorReference: { equals: `sub_unknown_${stamp}` } },
        })
      ).docs,
    ).toEqual([])
    expect(
      (
        await payload.find({
          collection: 'incoming-payments' as never,
          depth: 0,
          overrideAccess: true,
          where: {
            sourceKey: {
              in: [
                `pi_unknown_${stamp}:currency`,
                `sub_unknown_${stamp}:currency`,
              ],
            },
          },
        })
      ).docs,
    ).toEqual([])
    // Its charges are logged too, never waited for as if its start were late.
    await expect(
      handlers['invoice.paid']!({
        event: {
          data: {
            object: {
              amount_paid: 5000,
              currency: 'xyz',
              id: `in_unknown_start_${stamp}`,
              parent: {
                subscription_details: {
                  metadata: { paymentType: 'donation' },
                  subscription: `sub_unknown_${stamp}`,
                },
              },
            },
          },
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      }),
    ).resolves.toBeUndefined()

    // A monthly donation: every charge of the amount chosen carries the fee,
    // and a charge of any other amount none.
    const total = 5000 + getMonthlyFee()
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: total,
            client_reference_id: user.publicId,
            currency: 'usd',
            customer: `cus_fee_${stamp}`,
            metadata: {
              coveredFee: String(getMonthlyFee()),
              paymentType: 'donation',
            },
            mode: 'subscription',
            subscription: `sub_fee_${stamp}`,
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    const invoice = (id: string, amount: number) => ({
      data: {
        object: {
          amount_paid: amount,
          currency: 'usd',
          id,
          parent: {
            subscription_details: { subscription: `sub_fee_${stamp}` },
          },
        },
      },
    })
    // What paid the invoice is read through its payment's intent, since
    // the event's invoice carries no charge: a bank debit here.
    await handlers['invoice.paid']!({
      event: invoice(`in_fee_${stamp}`, total) as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('us_bank_account') as never,
    })
    expect(await recorded(`in_fee_${stamp}`)).toMatchObject({
      amount: total,
      coveredFee: getMonthlyFee(),
      method: 'bank-transfer',
      processorMethod: 'us_bank_account',
    })
    await handlers['invoice.paid']!({
      event: invoice(`in_other_${stamp}`, 2500) as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect((await recorded(`in_other_${stamp}`))?.coveredFee ?? null).toBeNull()
    await handlers['invoice.paid']!({
      event: {
        data: {
          object: {
            ...invoice(`in_unknown_${stamp}`, 2500).data.object,
            currency: 'xyz',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(await recorded(`in_unknown_${stamp}`)).toBeUndefined()
  })

  const getMonthlyFee = () => getCoveredFee(5000, rates, 'monthly')
})

describe('a guest donates with no account', () => {
  const sinkDir = mkdtempSync(join(tmpdir(), 'donation-guest-'))
  const mailsTo = (to: string) =>
    readdirSync(sinkDir)
      .map(
        (file) =>
          JSON.parse(readFileSync(join(sinkDir, file), 'utf8')) as {
            subject: string
            text: string
            to: string
          },
      )
      .filter((mail) => mail.to === to)
  const handlers = () =>
    getStripeWebhooks(payload).find((entry) => entry.owner === 'donation')!
      .handlers
  const recorded = async (reference: string) =>
    (
      await payload.find({
        collection: 'donations',
        depth: 0,
        overrideAccess: true,
        where: { externalReference: { equals: reference } },
      })
    ).docs[0]

  it('opens a checkout for a visitor as Stripe’s guest, in the page’s language', async () => {
    const asked: Record<string, unknown>[] = []
    const adapter = getPaymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () =>
      ({
        checkout: {
          sessions: {
            create: async (params: Record<string, unknown>) => {
              asked.push(params)
              return { url: 'https://checkout.example/guest' }
            },
          },
        },
      }) as never
    try {
      const req = await createPayloadRequest({ payload })
      req.data = { amount: 2500, frequency: 'one-time', locale: 'es' }
      expect((await createCheckoutEndpoint.handler(req)).status).toBe(200)
    } finally {
      adapter.client = client
    }
    const [session] = asked
    // Stripe's page asks the address; no account, so no customer to save
    // a method to and no reference back to one.
    expect(session).not.toHaveProperty('customer')
    expect(session).not.toHaveProperty('client_reference_id')
    expect(session).not.toHaveProperty('saved_payment_method_options')
    expect(session?.metadata).toMatchObject({
      locale: 'es',
      paymentType: 'donation',
    })
    expect(session?.metadata).not.toHaveProperty('donorId')
  })

  it('opens a visitor’s checkout only past the app’s captcha, and never asks a donor', async () => {
    const checked: [null | string, string][] = []
    const options = getDonationOptions(payload)
    options.captcha.verify = async (token, action) => {
      checked.push([token, action])
      return { ok: token === 'good', reason: 'test' }
    }
    let opened = 0
    const adapter = getPaymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () =>
      ({
        checkout: {
          sessions: {
            create: async () => {
              opened += 1
              return { url: 'https://checkout.example/guest' }
            },
          },
        },
        customers: { create: async () => ({ id: `cus_captcha_${stamp}` }) },
      }) as never
    const donor = await account('captcha-donor')
    const user = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: donor.id,
      overrideAccess: true,
    })
    const checkout = async (token?: string, signedIn?: unknown) => {
      const req = await createPayloadRequest({
        payload,
        req: {
          headers: new Headers(token ? { 'x-captcha-response': token } : {}),
        },
        user: signedIn as never,
      })
      req.data = { amount: 2500, frequency: 'one-time', locale: 'en' }
      return createCheckoutEndpoint.handler(req)
    }
    try {
      const refused = {
        data: { refusal: { key: 'donation.refusals.captcha' } },
        status: 403,
      }
      await expect(checkout()).rejects.toMatchObject(refused)
      await expect(checkout('bad')).rejects.toMatchObject(refused)
      expect(opened).toBe(0)
      expect((await checkout('good')).status).toBe(200)
      expect((await checkout(undefined, user)).status).toBe(200)
    } finally {
      adapter.client = client
      options.captcha.verify = undefined
    }
    expect(opened).toBe(2)
    expect(checked).toEqual([
      [null, 'give'],
      ['bad', 'give'],
      ['good', 'give'],
    ])
  })

  it('records a guest’s donation under the address Stripe took, and receipts it there', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const address = `guest-${stamp}@example.test`
    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 3000,
            currency: 'usd',
            customer_details: { email: address, name: 'Gail Guest' },
            metadata: { locale: 'es', paymentType: 'donation' },
            mode: 'payment',
            payment_intent: `pi_guest_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    const donation = await recorded(`pi_guest_${stamp}`)
    expect(donation).toMatchObject({
      email: address,
      name: 'Gail Guest',
      preferredLocale: 'es',
      receiptSent: false,
    })
    expect(donation?.donor ?? null).toBeNull()
    // Queued with the row, and sent by the mail queue's run, which marks it.
    expect(mailsTo(address)).toEqual([])
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    expect(await recorded(`pi_guest_${stamp}`)).toMatchObject({
      receiptSent: true,
    })
    const [receipt] = mailsTo(address)
    expect(receipt?.subject).toMatch(/Thank you for your donation/)
    // No account to point at: the mail is the record.
    expect(receipt?.text).toMatch(/Keep this email/)
    expect(receipt?.text).not.toMatch(/your account/)
  })

  it('records and receipts a donation in rupees', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const address = `rupee-guest-${stamp}@example.test`
    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 250_000,
            currency: 'inr',
            customer_details: { email: address, name: 'Ravi Rupee' },
            metadata: { paymentType: 'donation' },
            mode: 'payment',
            payment_intent: `pi_rupee_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(await recorded(`pi_rupee_${stamp}`)).toMatchObject({
      amount: 250_000,
      currency: 'inr',
      email: address,
    })
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    expect(await recorded(`pi_rupee_${stamp}`)).toMatchObject({
      receiptSent: true,
    })
    expect(mailsTo(address)).toHaveLength(1)
  })

  it('keeps a monthly donation in yen, and records its charge in yen', async () => {
    const address = `yen-guest-${stamp}@example.test`
    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 3000,
            currency: 'jpy',
            customer: `cus_monthly_yen_${stamp}`,
            customer_details: { email: address, name: 'Yui Yen' },
            metadata: { paymentType: 'donation' },
            mode: 'subscription',
            subscription: `sub_monthly_yen_${stamp}`,
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(
      (
        await payload.find({
          collection: 'recurring-donations',
          depth: 0,
          overrideAccess: true,
          where: { processorReference: { equals: `sub_monthly_yen_${stamp}` } },
        })
      ).docs,
    ).toMatchObject([{ amount: 3000, currency: 'jpy' }])
    await handlers()['invoice.paid']!({
      event: {
        data: {
          object: {
            amount_paid: 3000,
            currency: 'jpy',
            id: `in_monthly_yen_${stamp}`,
            parent: {
              subscription_details: {
                subscription: `sub_monthly_yen_${stamp}`,
              },
            },
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(await recorded(`in_monthly_yen_${stamp}`)).toMatchObject({
      amount: 3000,
      currency: 'jpy',
    })
  })

  it('records each charge of a guest’s monthly donation under the address it began with', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const address = `monthly-guest-${stamp}@example.test`
    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2000,
            currency: 'usd',
            customer: `cus_guest_${stamp}`,
            customer_details: { email: address, name: 'Mo Monthly' },
            metadata: { locale: 'es', paymentType: 'donation' },
            mode: 'subscription',
            subscription: `sub_guest_${stamp}`,
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    const [recurring] = (
      await payload.find({
        collection: 'recurring-donations',
        depth: 0,
        overrideAccess: true,
        where: { processorReference: { equals: `sub_guest_${stamp}` } },
      })
    ).docs
    expect(recurring).toMatchObject({ email: address, name: 'Mo Monthly' })
    expect(recurring?.donor ?? null).toBeNull()

    await handlers()['invoice.paid']!({
      event: {
        data: {
          object: {
            amount_paid: 2000,
            currency: 'usd',
            id: `in_guest_${stamp}`,
            parent: {
              subscription_details: { subscription: `sub_guest_${stamp}` },
            },
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(await recorded(`in_guest_${stamp}`)).toMatchObject({
      email: address,
      name: 'Mo Monthly',
      preferredLocale: 'es',
      receiptSent: false,
    })
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    expect(mailsTo(address)).toHaveLength(1)
    expect(await recorded(`in_guest_${stamp}`)).toMatchObject({
      receiptSent: true,
    })
  })

  it('raises a donation whose address the ledger refuses, rather than failing it', async () => {
    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 1000,
            currency: 'usd',
            customer_details: { email: `donation-${stamp}@example.xn--p1ai` },
            metadata: { paymentType: 'donation' },
            mode: 'payment',
            payment_intent: `pi_unaddressed_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect(await recorded(`pi_unaddressed_${stamp}`)).toBeUndefined()
    const { totalDocs } = await payload.count({
      collection: 'incoming-payments',
      overrideAccess: true,
      where: { sourceKey: { equals: `pi_unaddressed_${stamp}:no-donor` } },
    })
    expect(totalDocs).toBe(1)
  })

  it('takes the address and name of the account a donation is corrected to', async () => {
    getMessagingOptions(payload).mail.sink = sinkDir
    const first = await account('first-linked')
    const second = await payload.create({
      collection: 'users',
      data: {
        email: `second-linked-${stamp}@example.test`,
        name: 'Sam Second',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const donation = await donationFor(first)
    expect(donation).toMatchObject({ email: first.email })
    const corrected = await payload.update({
      collection: 'donations',
      data: { donor: second.id },
      id: donation.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(corrected).toMatchObject({
      email: `second-linked-${stamp}@example.test`,
      name: 'Sam Second',
    })
    // Staff who give another address with the correction keep theirs.
    const kept = await payload.update({
      collection: 'donations',
      data: { donor: first.id, email: `kept-${stamp}@example.test` },
      id: donation.id,
      depth: 0,
      overrideAccess: true,
    })
    // The name was the other account's, and goes with it.
    expect(kept).toMatchObject({
      email: `kept-${stamp}@example.test`,
      name: null,
    })
    // A receipt follows the linked account's address as it is now.
    const recorder = await account('resend-recorder', ['donation:recorder'])
    const req = await createPayloadRequest({
      payload,
      user: recorder as never,
    })
    req.routeParams = { id: String(donation.id) }
    expect((await sendReceiptEndpoint.handler(req)).status).toBe(200)
    expect(mailsTo(first.email)).toHaveLength(1)
  })

  it('records one donation when two deliveries of a guest’s session arrive together', async () => {
    const address = `twice-guest-${stamp}@example.test`
    const event = {
      data: {
        object: {
          amount_total: 1000,
          currency: 'usd',
          customer_details: { email: address },
          metadata: { paymentType: 'donation' },
          mode: 'payment',
          payment_intent: `pi_twice_guest_${stamp}`,
          payment_status: 'paid',
        },
      },
    }
    const deliver = async () =>
      handlers()['checkout.session.completed']!({
        event: event as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      })
    const settled = await Promise.allSettled([deliver(), deliver()])
    // The one that lost the race fails; Stripe delivers it again.
    if (settled.some(({ status }) => status === 'rejected')) await deliver()
    const { totalDocs } = await payload.count({
      collection: 'donations',
      overrideAccess: true,
      where: { externalReference: { equals: `pi_twice_guest_${stamp}` } },
    })
    expect(totalDocs).toBe(1)
  })
})

describe('a donation’s day is the day where it was made', () => {
  const handlers = () =>
    getStripeWebhooks(payload).find((entry) => entry.owner === 'donation')!
      .handlers
  const recorded = async (reference: string) =>
    (
      await payload.find({
        collection: 'donations',
        depth: 0,
        overrideAccess: true,
        where: { externalReference: { equals: reference } },
      })
    ).docs[0] as undefined | { timezone?: null | string }

  it('takes a donation taken in person or typed in on its location’s clock', async () => {
    const donor = await account('zone-typed')
    const hall = await payload.create({
      collection: 'locations',
      data: {
        name: `Zone hall ${stamp}`,
        slug: `zone-hall-${stamp}`,
        timezone: 'America/Chicago',
      } as never,
      overrideAccess: true,
    })
    const typed = await donationFor(donor, undefined, { location: hall.id })
    expect(typed.timezone).toBe('America/Chicago')
    // A zone given stands; one that names no zone is the location's.
    const given = await donationFor(donor, undefined, {
      location: hall.id,
      timezone: 'Asia/Tokyo',
    })
    expect(given.timezone).toBe('Asia/Tokyo')
    const nonsense = await donationFor(donor, undefined, {
      location: hall.id,
      timezone: 'Mars/Olympus',
    })
    expect(nonsense.timezone).toBe('America/Chicago')
  })

  it('keeps the day staff pick in the panel on that day where the donation was made, east of UTC+12 too', async () => {
    const staff = await account('zone-picked-staff', ['superuser'])
    const donor = await account('zone-picked')
    const east = await payload.create({
      collection: 'locations',
      data: {
        name: `Zone east ${stamp}`,
        slug: `zone-east-${stamp}`,
        timezone: 'Pacific/Auckland',
      } as never,
      overrideAccess: true,
    })
    const typed = async (donatedAt: string) =>
      (await payload.create({
        collection: 'donations',
        data: {
          amount: 2500,
          currency: 'usd',
          donatedAt,
          donor: donor.id,
          location: east.id,
          method: 'check',
        } as never,
        depth: 0,
        overrideAccess: false,
        user: staff,
      })) as { donatedAt: string; id: number | string; timezone: string }
    const dayThere = (donation: { donatedAt: string }) =>
      getDayInZone(donation.donatedAt, 'Pacific/Auckland')

    // The panel's day picker sends 31 December as 12:00 UTC, which is
    // already 1 January in Auckland.
    const picked = await typed('2026-12-31T12:00:00.000Z')
    expect(dayThere(picked)).toBe('2026-12-31')
    expect(getDonationYear(picked)).toBe(2026)
    // A browser on a half-hour zone, such as India's, sends 11:30 UTC.
    expect(dayThere(await typed('2026-12-31T11:30:00.000Z'))).toBe('2026-12-31')
    // A time given with the day is kept as it is.
    expect((await typed('2026-12-31T20:00:00.000Z')).donatedAt).toBe(
      '2026-12-31T20:00:00.000Z',
    )

    // Another day picked later is read on Auckland's clock too.
    const moved = (await payload.update({
      collection: 'donations',
      data: { donatedAt: '2026-12-30T12:00:00.000Z' } as never,
      depth: 0,
      id: picked.id,
      overrideAccess: false,
      user: staff,
    })) as { donatedAt: string; timezone: string }
    expect(dayThere(moved)).toBe('2026-12-30')
    // Saved again unchanged, it stays where it is.
    const kept = (await payload.update({
      collection: 'donations',
      data: { donatedAt: moved.donatedAt, note: 'Checked.' } as never,
      depth: 0,
      id: picked.id,
      overrideAccess: false,
      user: staff,
    })) as { donatedAt: string }
    expect(kept.donatedAt).toBe(moved.donatedAt)
  })

  it('keeps the zone the donor’s browser gave at checkout, for a donation and each charge of a monthly one', async () => {
    const donor = await account('zone-online')
    const { publicId } = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: donor.id,
      overrideAccess: true,
    })
    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2000,
            client_reference_id: publicId,
            currency: 'usd',
            metadata: { paymentType: 'donation', timezone: 'Asia/Tokyo' },
            mode: 'payment',
            payment_intent: `pi_zone_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect((await recorded(`pi_zone_${stamp}`))?.timezone).toBe('Asia/Tokyo')

    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 3000,
            client_reference_id: publicId,
            currency: 'usd',
            customer: `cus_zone_${stamp}`,
            metadata: { paymentType: 'donation', timezone: 'Europe/London' },
            mode: 'subscription',
            subscription: `sub_zone_${stamp}`,
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    await handlers()['invoice.paid']!({
      event: {
        data: {
          object: {
            amount_paid: 3000,
            currency: 'usd',
            id: `in_zone_${stamp}`,
            parent: {
              subscription_details: { subscription: `sub_zone_${stamp}` },
            },
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    expect((await recorded(`in_zone_${stamp}`))?.timezone).toBe('Europe/London')
  })
})

describe('a Stripe donation whose donor is in doubt', () => {
  const stamp = `${Date.now()}d`
  const handlers = () =>
    getStripeWebhooks(payload).find((entry) => entry.owner === 'donation')!
      .handlers
  const giver = async (name: string, customer: string) => {
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `${name}-${stamp}@example.test`,
        name,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload.db.updateOne({
      collection: 'users',
      data: { stripeCustomerId: customer },
      id: user.id,
    })
    return payload.findByID({
      collection: 'users',
      id: user.id,
      depth: 0,
      overrideAccess: true,
    })
  }
  const send = async (
    clientReferenceId: unknown,
    paymentIntent: string,
    customer?: string,
  ) =>
    handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2000,
            client_reference_id: clientReferenceId,
            currency: 'usd',
            customer,
            metadata: { paymentType: 'donation' },
            mode: 'payment',
            payment_intent: paymentIntent,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
  const donationsFor = async (reference: string) =>
    (
      await payload.find({
        collection: 'donations',
        depth: 0,
        overrideAccess: true,
        where: { externalReference: { equals: reference } },
      })
    ).docs

  it('records one donation when Stripe delivers the same event twice at once', async () => {
    const donor = await giver('twice', `cus_twice_${stamp}`)
    const settled = await Promise.allSettled([
      send(donor.publicId, `pi_twice_${stamp}`),
      send(donor.publicId, `pi_twice_${stamp}`),
    ])
    // The one that lost the race fails; Stripe delivers it again.
    if (settled.some(({ status }) => status === 'rejected'))
      await send(donor.publicId, `pi_twice_${stamp}`)
    expect(await donationsFor(`pi_twice_${stamp}`)).toHaveLength(1)
  })

  it('takes the account the Stripe customer names where two share a publicId', async () => {
    const first = await giver('first', `cus_first_${stamp}`)
    const second = await giver('second', `cus_second_${stamp}`)
    await payload.db.updateOne({
      collection: 'users',
      data: { publicId: first.publicId },
      id: second.id,
    })
    // The older of the two, which a newest-first lookup would pass over.
    await send(first.publicId, `pi_shared_${stamp}`, `cus_first_${stamp}`)
    const [donation] = await donationsFor(`pi_shared_${stamp}`)
    expect(String(donation?.donor)).toBe(String(first.id))
  })

  it('raises a donation no account matches in the payments inbox, not nowhere', async () => {
    await send(`NOBODY${stamp}`, `pi_nobody_${stamp}`)
    expect(await donationsFor(`pi_nobody_${stamp}`)).toHaveLength(0)
    const raised = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: { reference: { equals: `pi_nobody_${stamp}` } },
    })
    expect(raised.totalDocs).toBe(1)
  })

  it('raises each later charge of a monthly donation no account matches, and waits for a checkout not yet recorded', async () => {
    const charge = async (id: string, subscription: string, reason: string) =>
      handlers()['invoice.paid']!({
        event: {
          data: {
            object: {
              amount_paid: 2000,
              billing_reason: reason,
              currency: 'usd',
              id,
              parent: {
                subscription_details: {
                  metadata: { paymentType: 'donation' },
                  subscription,
                },
              },
            },
          },
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      })
    // Stripe delivers it again once the checkout has made the row.
    await expect(
      charge(`in_early_${stamp}`, `sub_early_${stamp}`, 'subscription_create'),
    ).rejects.toThrow(/before its checkout/)

    await handlers()['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2000,
            client_reference_id: `NOBODY${stamp}`,
            currency: 'usd',
            customer: `cus_monthly_${stamp}`,
            metadata: { paymentType: 'donation' },
            mode: 'subscription',
            payment_status: 'paid',
            subscription: `sub_nobody_${stamp}`,
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    await charge(
      `in_first_${stamp}`,
      `sub_nobody_${stamp}`,
      'subscription_create',
    )
    await charge(
      `in_next_${stamp}`,
      `sub_nobody_${stamp}`,
      'subscription_cycle',
    )
    const raised = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: {
        sourceKey: {
          in: [
            `sub_nobody_${stamp}:no-donor`,
            `in_first_${stamp}:unrecorded`,
            `in_next_${stamp}:unrecorded`,
          ],
        },
      },
    })
    expect(raised.docs.map((row) => row.sourceKey).sort()).toEqual([
      `in_next_${stamp}:unrecorded`,
      `sub_nobody_${stamp}:no-donor`,
    ])
    const memoOf = (key: string) =>
      raised.docs.find((row) => row.sourceKey === key)?.memo
    expect(memoOf(`sub_nobody_${stamp}:no-donor`)).toBe(
      'A payment through Stripe for a donation came with no email the ledger takes, so it was not recorded and no receipt was sent. Record it by hand, or refund it in Stripe, and set this aside saying which. It is monthly: Stripe keeps charging until the subscription is canceled there, and each charge is raised here.',
    )
    expect(memoOf(`in_next_${stamp}:unrecorded`)).toBe(
      'A monthly charge through Stripe belongs to a donation whose first payment was raised here and never recorded, so this charge was not recorded and no receipt was sent. Record it by hand, or refund it in Stripe, and set this aside saying which; cancel the subscription in Stripe to stop the charges.',
    )
  })
})

describe('a donation that was paid or receipted', () => {
  it('is not deleted by staff, keeps its versions, and a failed one goes', async () => {
    const donor = await account('kept-donor')
    const recorder = await account('kept-recorder', ['donation:recorder'])
    const paid = await donationFor(donor)
    await expect(
      payload.delete({
        collection: 'donations',
        id: paid.id,
        overrideAccess: false,
        user: recorder as never,
      }),
    ).rejects.toThrow(/cannot be deleted/)

    const versions = async () =>
      (
        await payload.findVersions({
          collection: 'donations',
          overrideAccess: true,
          where: { parent: { equals: paid.id } },
        })
      ).totalDocs
    const before = await versions()
    await payload.update({
      collection: 'donations',
      id: paid.id,
      data: { amount: 3000 } as never,
      overrideAccess: false,
      user: recorder as never,
    })
    expect(await versions()).toBe(before + 1)

    const failed = await donationFor(donor, undefined, { status: 'failed' })
    await payload.delete({
      collection: 'donations',
      id: failed.id,
      overrideAccess: false,
      user: recorder as never,
    })
    await payload.delete({
      collection: 'donations',
      id: paid.id,
      overrideAccess: true,
    })
  })

  it('is not deleted once the processor took it, even marked failed and unreceipted', async () => {
    const donor = await account('taken-donor')
    const recorder = await account('taken-recorder', ['donation:recorder'])
    const taken = await donationFor(donor, undefined, {
      method: 'card',
      processorReference: `pi_taken_${stamp}`,
      receiptSent: true,
    })
    await payload.update({
      collection: 'donations',
      id: taken.id,
      data: {
        processorReference: null,
        receiptSent: false,
        status: 'failed',
      } as never,
      overrideAccess: false,
      user: recorder as never,
    })
    await expect(
      payload.delete({
        collection: 'donations',
        id: taken.id,
        overrideAccess: false,
        user: recorder as never,
      }),
    ).rejects.toThrow(/cannot be deleted/)
    expect(
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: taken.id,
        overrideAccess: true,
      }),
    ).toMatchObject({
      processorReference: `pi_taken_${stamp}`,
      receiptSent: true,
    })
  })
})

describe('a fee the donor covered', () => {
  it('is refused where it is not less than the amount', async () => {
    const donor = await account('covered-fee-donor')
    const recorder = await account('covered-fee-recorder', [
      'donation:recorder',
    ])
    const entered = (coveredFee: number) =>
      payload.create({
        collection: 'donations',
        data: {
          amount: 2500,
          coveredFee,
          currency: 'usd',
          donatedAt: new Date().toISOString(),
          donor: donor.id,
          method: 'check',
        } as never,
        overrideAccess: false,
        user: recorder as never,
      })
    await expect(entered(2500)).rejects.toThrow(/coveredFee|fee/i)
    await expect(entered(3000)).rejects.toThrow(/coveredFee|fee/i)
    expect(await entered(90)).toMatchObject({ coveredFee: 90 })
  })
})

describe('a donation moved to another account', () => {
  it('is no longer read by the account it was moved from, in any version', async () => {
    const was = await account('moved-from')
    const now = await account('moved-to')
    const recorder = await account('moved-recorder', ['donation:recorder'])
    const donation = await donationFor(was)
    await payload.update({
      collection: 'donations',
      data: { donor: now.id } as never,
      id: donation.id,
      overrideAccess: false,
      user: recorder as never,
    })
    await expect(
      payload.findVersions({
        collection: 'donations',
        overrideAccess: false,
        user: was as never,
        where: { parent: { equals: donation.id } },
      }),
    ).rejects.toThrow(/not allowed/)
  })
})

/** What the site marks as its own at a Stripe account other sites may share. */
describe('a site with a mark of its own at Stripe', () => {
  it('marks the session, the payment and the subscription as this site’s', async () => {
    const donor = await account('marked-donor')
    const user = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: donor.id,
      overrideAccess: true,
    })
    type Asked = {
      metadata: Record<string, string>
      payment_intent_data?: { metadata: Record<string, string> }
      subscription_data?: { metadata: Record<string, string> }
    }
    const asked: Asked[] = []
    const fake = {
      checkout: {
        sessions: {
          create: async (params: Asked) => {
            asked.push(params)
            return { url: 'https://checkout.example/session' }
          },
        },
      },
      customers: { create: async () => ({ id: `cus_marked_${stamp}` }) },
    }
    const adapter = getPaymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () => fake as never
    Object.assign(adapter, { siteMark: { key: 'site', value: 'giving' } })
    const checkout = async (frequency: string) => {
      const req = await createPayloadRequest({ user: user as never, payload })
      req.data = { amount: 5000, frequency, locale: 'en' }
      return createCheckoutEndpoint.handler(req)
    }
    try {
      await checkout('one-time')
      await checkout('monthly')
    } finally {
      adapter.client = client
      delete (adapter as { siteMark?: unknown }).siteMark
    }
    const [oneTime, monthly] = asked
    expect(oneTime!.metadata).toMatchObject({ site: 'giving' })
    expect(oneTime!.payment_intent_data!.metadata).toMatchObject({
      site: 'giving',
    })
    expect(monthly!.metadata).toMatchObject({ site: 'giving' })
    expect(monthly!.subscription_data!.metadata).toMatchObject({
      site: 'giving',
    })
  })
})

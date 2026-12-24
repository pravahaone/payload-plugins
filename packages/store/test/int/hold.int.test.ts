import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getMainLocation } from '@pravahaone/payload-location'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import { getPaymentOptions } from '@pravahaone/payload-payment'
import { REFUND_STRIPE_WEBHOOKS } from '@pravahaone/payload-payment/stripe'
import { getId } from '@pravahaone/shared'

import config from '../../dev/payload.config'
import {
  cancelOrderEndpoint,
  viewOrderEndpoint,
} from '../../src/endpoints/orders'
import { getStoreOptions } from '../../src/options'
import { isPaymentMismatch, recordOrder } from '../../src/payments/confirm'
import {
  cancelOrder,
  CAPTURE_HOLD_TASK,
  captureHoldFromJob,
  CANCEL_LAPSED_ORDER_TASK,
  cancelLapsedOrder,
  handleStripeRefund,
  REMIND_STAFF_TASK,
  remindStaff,
  storeStripe,
} from '../../src/payments/hold'
import { formatOrderNumber } from '../../src/payments/lines'
import {
  confirmPayAgain,
  createPayAgainSession,
} from '../../src/payments/pay-again'
import { pickupAdapter } from '../../src/payments/pickup'
import { refundOrderEndpoint } from '../../src/payments/refund'
import { storeStripeAdapter } from '../../src/payments/stripe'
import { STORE_STRIPE_WEBHOOKS } from '../../src/payments/webhooks'
import { resolveBuyer } from '../../src/server/buyer'
import { getOpenCartId } from '../../src/server/cart'
import { computeOrderLinkKey } from '../../src/server/order-link'
import type { Order, Transaction } from '../../src/types'

/**
 * The hold on the card against a real database and
 * a fake Stripe on the module's seam: placed as a hold with the jobs
 * queued and staff told; captured by a staff save or by the job; declined
 * at capture, paid again, or lapsed; cancelled by the customer with the
 * hold released or the money refunded; and reported by Stripe's webhooks.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const sinkDir = mkdtempSync(join(tmpdir(), 'store-hold-'))

type User = { email: string; id: string }
type Mail = { subject: string; text: string; to: string }

/** What Stripe would answer, and what it was asked. */
const calls: string[] = []
let declineCapture = false
let captureUnanswered = false
/** An error Stripe answers the capture with, as its SDK builds it. */
let captureRefused: Error | null = null
let sessionsUnanswered = false
/** The old page is paid just as a new checkout closes it: Stripe refuses to expire it. */
let paidAsItCloses = false
let capturedBefore = false
let intents = 0
const fakeIntents = new Map<string, Record<string, unknown>>()
let sessions = 0
const fakeSessions = new Map<string, Record<string, unknown>>()
/** Run while Stripe makes the next page, before it answers. */
let whileSessionMade: (() => Promise<void>) | undefined
/** Stripe's Checkout sessions, as the fake answers them. */
const fakeSessionsApi = {
  create: async (params: Record<string, unknown>) => {
    const during = whileSessionMade
    whileSessionMade = undefined
    await during?.()
    if (sessionsUnanswered) {
      throw Object.assign(new Error('Request timed out'), {
        type: 'StripeConnectionError',
      })
    }
    const id = `cs_test_${stamp}_${++sessions}`
    const session = {
      ...params,
      id,
      payment_intent: null,
      status: 'open',
      url: `https://checkout.stripe.com/c/pay/${id}`,
    }
    fakeSessions.set(id, session)
    calls.push(`session:${id}`)
    return session
  },
  expire: async (id: string) => {
    calls.push(`expire:${id}`)
    if (paidAsItCloses) {
      Object.assign(fakeSessions.get(id) ?? {}, { status: 'complete' })
      throw Object.assign(new Error('This session is complete.'), {
        type: 'StripeInvalidRequestError',
      })
    }
    return Object.assign(fakeSessions.get(id) ?? { id }, { status: 'expired' })
  },
  retrieve: async (id: string) => {
    if (sessionsUnanswered) {
      throw Object.assign(new Error('Request timed out'), {
        type: 'StripeConnectionError',
      })
    }
    return fakeSessions.get(id) ?? null
  },
}
const fakeCharges = new Map<string, Record<string, unknown>>()
const fakeStripe = {
  charges: { retrieve: async (id: string) => fakeCharges.get(id) ?? null },
  customers: {
    create: async () => {
      calls.push('customer')
      return { id: `cus_made_${stamp}` }
    },
  },
  checkout: { sessions: fakeSessionsApi },
  paymentIntents: {
    cancel: async (id: string) => {
      calls.push(`cancel:${id}`)
      return { id, status: 'canceled' }
    },
    capture: async (id: string) => {
      calls.push(`capture:${id}`)
      if (captureRefused) throw captureRefused
      if (declineCapture) {
        throw Object.assign(new Error('Your card was declined.'), {
          type: 'StripeCardError',
        })
      }
      if (captureUnanswered) {
        throw Object.assign(new Error('Request timed out'), {
          type: 'StripeConnectionError',
        })
      }
      if (capturedBefore) {
        throw Object.assign(
          new Error('This PaymentIntent has already been captured.'),
          { type: 'StripeInvalidRequestError' },
        )
      }
      return { id, status: 'succeeded' }
    },
    retrieve: async (id: string) =>
      fakeIntents.get(id) ?? {
        id,
        latest_charge: null,
        status: captureRefused
          ? 'canceled'
          : captureUnanswered
            ? 'requires_capture'
            : 'succeeded',
      },
  },
  refunds: {
    create: async (params: { amount?: number; payment_intent: string }) => {
      calls.push(`refund:${params.payment_intent}`)
      // A charge the suite keeps for the intent gives the amount back.
      const charge = fakeCharges.get(`ch_${params.payment_intent}`)
      if (charge) {
        const paid = charge.amount_captured as number
        const refunded =
          (charge.amount_refunded as number) + (params.amount ?? paid)
        Object.assign(charge, {
          amount_refunded: refunded,
          refunded: refunded >= paid,
          refunds: {
            data: [{ amount: refunded, status: 'succeeded' }],
            has_more: false,
          },
        })
      }
      return { id: `re_${stamp}` }
    },
  },
} as unknown as Stripe

const createUser = async (roles: string[]): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `${roles[0] ?? 'member'}-${stamp}-${crypto.randomUUID()}@example.test`,
      name: 'Ada Customer',
      password: 'int-test-password-1',
      grants: roles.includes('admin')
        ? [{ note: 'test', role: 'superuser' }]
        : [],
    } as never,
    overrideAccess: true,
  })) as User

let admin: User
let product: { id: string }

beforeAll(async () => {
  storeStripe.client = () => fakeStripe
  payload = await getPayload({ config })
  // The payment plugin's own calls (a refund found, a customer made) go to
  // the same fake.
  getPaymentOptions(payload).processors[0]!.client = () => fakeStripe
  // The suite reads the mail the flows send: the sink is named on the
  // options the plugin holds on the config.
  getMessagingOptions(payload).mail.sink = sinkDir
  admin = await createUser(['admin'])
  product = await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 2000,
      priceInUSDEnabled: true,
      slug: `held-${stamp}`,
      title: `Held ${stamp}`,
      weight: 300,
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const mails = (): Mail[] =>
  readdirSync(sinkDir)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))

/** The mails since a count, to one address. */
const mailsTo = (to: string, since: number) =>
  mails()
    .slice(since)
    .filter((mail) => mail.to === to)

/**
 * Sends what the mail queue holds, as the site's scheduled run does: a
 * mail is queued with the write it tells of and sent by this run.
 */
const runMail = () =>
  payload.jobs.run({ limit: 100, overrideAccess: true, queue: 'mail' })

const jobsFor = async (orderId: number | string) => {
  const found = await payload.find({
    collection: 'payload-jobs',
    limit: 50,
    pagination: false,
    where: { 'input.orderId': { equals: String(orderId) } },
    overrideAccess: true,
  })
  return found.docs as { input: { day?: number }; taskSlug: string }[]
}

const readOrder = (id: number | string) =>
  payload.findByID({
    collection: 'orders',
    depth: 0,
    id,
    overrideAccess: true,
  }) as Promise<Order>

const readTransaction = (id: number | string) =>
  payload.findByID({
    collection: 'transactions',
    depth: 0,
    id,
    overrideAccess: true,
  }) as Promise<Transaction>

/** The session a Stripe Checkout page is for, from its address. */
const getSessionId = (url: string) => url.split('/').at(-1)!

/** The customer pays on Stripe's page: the session completes with an intent in `status`. */
const paySession = (id: string, status: string) => {
  const session = fakeSessions.get(id)!
  const [line] = session.line_items as {
    price_data: { unit_amount: number }
  }[]
  const intent = {
    amount: line!.price_data.unit_amount,
    currency: 'usd',
    id: `pi_session_${stamp}_${++intents}`,
    latest_charge: null,
    metadata: (session.payment_intent_data as { metadata: object }).metadata,
    status,
  }
  fakeIntents.set(intent.id, intent)
  Object.assign(session, { payment_intent: intent, status: 'complete' })
  return intent
}

const PAYER_EMAIL = 'payer-details@real.tld'
const PAYER_NAME = 'Payer Of The Hold'

/** The payment intent Stripe sends with an error about it, with the payer's details. */
const payerIntent = () => ({
  id: `pi_refused_${stamp}`,
  receipt_email: PAYER_EMAIL,
  shipping: {
    address: { city: 'Springfield', line1: '1 Payer Street' },
    name: PAYER_NAME,
  },
})

/** What the logger was given under a message, as a log line would write it. */
const loggedAs = (
  spy: { mock: { calls: unknown[][] } },
  msg: string,
): string => {
  const call = spy.mock.calls.find(
    ([entry]) => (entry as null | { msg?: string })?.msg === msg,
  )
  expect(call, msg).toBeDefined()
  return JSON.stringify(call?.[0])
}

/** A hold placed for a customer: the transaction Stripe confirmed, recorded as an order. */
const placeHold = async (customer: User, discounts: object[] = []) => {
  const cart = await payload.create({
    collection: 'carts',
    data: {
      customer: customer.id,
      items: [{ product: product.id, quantity: 1 }],
    } as never,
    overrideAccess: true,
  })
  const intentId = `pi_hold_${stamp}_${++intents}`
  const transaction = (await payload.create({
    collection: 'transactions',
    data: {
      amount: 2400,
      cart: cart.id,
      contactPhone: '+13125550100',
      currency: 'USD',
      customer: customer.id,
      fulfillmentMethod: 'ship',
      items: [{ product: product.id, quantity: 1 }],
      lines: {
        discounts,
        subtotal: 2000,
        total: 2400,
        shipping: { label: 'Domestic', amount: 400, weight: 300 },
      },
      paymentMethod: 'stripe',
      billingAddress: {
        country: 'US',
        locality: 'Springfield',
        postalCode: '62701',
        recipient: 'Ada Customer',
        region: 'IL',
        streetAddress: '1 State St',
      },
      status: 'pending',
      stripe: { customerID: 'cus_test', paymentIntentID: intentId },
    } as never,
    overrideAccess: true,
  })) as Transaction
  const order = await recordOrder({
    payment: {
      authorizedAt: '2026-09-18T12:00:00.000Z',
      captureBy: '2026-09-24T12:00:00.000Z',
      cardBrand: 'visa',
      cardLast4: '4242',
      method: 'card',
      status: 'authorized',
    },
    paymentIntent: { amount: 2400, currency: 'usd', id: intentId },
    req: await createPayloadRequest({ payload }),
    transaction,
  })
  return { intentId, order, transaction }
}

describe('a hold placed', () => {
  it('records the order as authorized, queues the capture and reminders, and tells the customer and staff', async () => {
    const customer = await createUser(['member'])
    await runMail()
    const before = mails().length
    const { order, transaction } = await placeHold(customer)

    expect(order.payment).toMatchObject({
      cardLast4: '4242',
      status: 'authorized',
    })
    expect(order.payment?.paidAt).toBeFalsy()
    expect((await readTransaction(transaction.id)).status).toBe('pending')

    const jobs = await jobsFor(order.id)
    expect(jobs.map((job) => job.taskSlug).sort()).toEqual(
      [CAPTURE_HOLD_TASK, REMIND_STAFF_TASK, REMIND_STAFF_TASK].sort(),
    )
    expect(
      jobs
        .filter((job) => job.taskSlug === REMIND_STAFF_TASK)
        .map((job) => job.input.day)
        .sort(),
    ).toEqual([3, 5])

    await runMail()
    const [confirmation] = mailsTo(customer.email, before)
    expect(confirmation?.subject).toMatch(/confirmed/)
    expect(confirmation?.text).toMatch(/authorized/)
    await runMail()
    const [placed] = mailsTo(admin.email, before)
    expect(placed?.subject).toMatch(/^New order/)
    expect(placed?.text).toContain('$24.00')
    expect(placed?.text).toContain(`/admin/collections/orders/${order.id}`)

    // The reminder job says its piece while the order is pending.
    await runMail()
    const at = mails().length
    expect(await remindStaff(payload, String(order.id), 3)).toBe('reminded')
    await runMail()
    expect(mailsTo(admin.email, at)[0]?.subject).toMatch(/day 3/)
  })

  it('queues its jobs with the order: a queue that fails records neither, and the retry both', async () => {
    const customer = await createUser(['member'])
    const queue = payload.jobs.queue
    payload.jobs.queue = (async () => {
      throw new Error('the queue is down')
    }) as never
    try {
      await expect(placeHold(customer)).rejects.toThrow('the queue is down')
    } finally {
      payload.jobs.queue = queue
    }
    const intentId = `pi_hold_${stamp}_${intents}`
    const [transaction] = (
      await payload.find({
        collection: 'transactions',
        depth: 0,
        overrideAccess: true,
        where: { 'stripe.paymentIntentID': { equals: intentId } },
      })
    ).docs as Transaction[]
    expect(transaction?.order).toBeFalsy()

    // Stripe delivers the event again, and the order is recorded with them.
    const order = await recordOrder({
      payment: {
        authorizedAt: '2026-09-18T12:00:00.000Z',
        captureBy: '2026-09-24T12:00:00.000Z',
        method: 'card',
        status: 'authorized',
      },
      paymentIntent: { amount: 2400, currency: 'usd', id: intentId },
      req: await createPayloadRequest({ payload }),
      transaction: transaction!,
    })
    expect((await jobsFor(order.id)).map((job) => job.taskSlug).sort()).toEqual(
      [CAPTURE_HOLD_TASK, REMIND_STAFF_TASK, REMIND_STAFF_TASK].sort(),
    )
  })
})

describe('the capture', () => {
  it('is made when staff mark the order shipped, once', async () => {
    const customer = await createUser(['member'])
    const { intentId, order, transaction } = await placeHold(customer)
    calls.length = 0

    const shipped = (await payload.update({
      collection: 'orders',
      data: { fulfillment: { status: 'shipped' } } as never,
      id: order.id,
      overrideAccess: true,
    })) as Order
    expect(calls).toEqual([`capture:${intentId}`])
    expect(shipped.payment?.status).toBe('paid')
    expect(shipped.payment?.paidAt).toBeTruthy()
    expect(shipped.fulfillment?.status).toBe('shipped')
    expect((await readTransaction(transaction.id)).status).toBe('succeeded')

    // The sixth-day job then finds nothing to do.
    expect(await captureHoldFromJob(payload, String(order.id))).toBe('skipped')
    expect(calls).toHaveLength(1)
    expect(await remindStaff(payload, String(order.id), 5)).toBe('skipped')
  })

  it('is not made by a validation, which saves nothing', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    calls.length = 0

    const result = await payload.validate({
      collection: 'orders',
      data: { fulfillment: { status: 'shipped' } } as never,
      id: order.id,
      overrideAccess: true,
    })
    expect(result).toMatchObject({ valid: true })
    expect(calls).toEqual([])
    expect((await readOrder(order.id)).payment?.status).toBe('authorized')
  })

  it('is made by the job on the sixth day, telling both sides, and the order stays pending', async () => {
    const customer = await createUser(['member'])
    const { intentId, order } = await placeHold(customer)
    calls.length = 0
    await runMail()
    const before = mails().length

    expect(await captureHoldFromJob(payload, String(order.id))).toBe('captured')
    expect(calls).toEqual([`capture:${intentId}`])
    const charged = await readOrder(order.id)
    expect(charged.payment?.status).toBe('paid')
    expect(charged.fulfillment?.status).toBe('pending')
    await runMail()
    expect(mailsTo(customer.email, before)[0]?.subject).toMatch(/charged/)
    expect(mailsTo(admin.email, before)[0]?.subject).toMatch(
      /charged by the job/,
    )

    // Stripe's own report of the capture changes nothing more.
    const req = await createPayloadRequest({ payload })
    await STORE_STRIPE_WEBHOOKS['payment_intent.succeeded']!({
      event: {
        data: { object: { id: intentId, status: 'succeeded' } },
      } as never,
      req,
      stripe: fakeStripe,
    })
    await runMail()
    expect(mailsTo(customer.email, before)).toHaveLength(1)
    expect(mailsTo(admin.email, before)).toHaveLength(1)
  })

  it("tells the customer once when the job's capture and Stripe's word on it arrive together", async () => {
    const customer = await createUser(['member'])
    const { intentId, order } = await placeHold(customer)
    await runMail()
    const before = mails().length

    await Promise.all([
      captureHoldFromJob(payload, String(order.id)),
      STORE_STRIPE_WEBHOOKS['payment_intent.succeeded']!({
        event: {
          data: { object: { id: intentId, status: 'succeeded' } },
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: fakeStripe,
      }),
    ])
    expect((await readOrder(order.id)).payment?.status).toBe('paid')
    await runMail()
    expect(
      mailsTo(customer.email, before).filter((mail) =>
        /charged/.test(mail.subject),
      ),
    ).toHaveLength(1)
  })

  it('that declines leaves the order unpaid, refuses the shipment, and is paid again from the account', async () => {
    const customer = await createUser(['member'])
    const { order, transaction } = await placeHold(customer)
    await runMail()
    const before = mails().length
    declineCapture = true
    try {
      await expect(
        payload.update({
          collection: 'orders',
          data: { fulfillment: { status: 'shipped' } } as never,
          id: order.id,
          overrideAccess: true,
        }),
      ).rejects.toThrow(/declined/)
    } finally {
      declineCapture = false
    }
    const declined = await readOrder(order.id)
    expect(declined.fulfillment?.status).toBe('pending')
    expect(declined.payment?.status).toBe('failed')
    expect(declined.payment?.payAgainBy).toBeTruthy()
    expect((await readTransaction(transaction.id)).status).toBe('failed')
    // Saved again, it still does not ship unpaid.
    await expect(
      payload.update({
        collection: 'orders',
        data: { fulfillment: { status: 'shipped' } } as never,
        id: order.id,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/not paid/)
    expect((await readOrder(order.id)).fulfillment?.status).toBe('pending')
    expect(
      (await jobsFor(order.id)).some(
        (job) => job.taskSlug === CANCEL_LAPSED_ORDER_TASK,
      ),
    ).toBe(true)
    await runMail()
    expect(mailsTo(customer.email, before)[0]?.subject).toMatch(/declined/)
    expect(mailsTo(admin.email, before)[0]?.subject).toMatch(/declined/)
    // Nothing to remind staff of, and nothing to give back.
    expect(await remindStaff(payload, String(order.id), 5)).toBe('skipped')
    await expect(cancelOrder({ order: declined, payload })).rejects.toThrow(
      /no longer/,
    )

    // Paying again: a Checkout page, charged at once, on a second
    // transaction, coming back to the member's orders.
    const req = await createPayloadRequest({ user: customer as never, payload })
    const opened = await createPayAgainSession({
      locale: 'en',
      order: declined,
      req,
    })
    const sessionId = getSessionId(opened.url)
    const session = fakeSessions.get(sessionId)!
    // The payment says what it is and whose revenue, for the back office's
    // split: a shipped order is the main location's.
    const main = await getMainLocation(payload)
    expect(session.metadata).toEqual({
      customer: expect.any(String),
      fulfillment: 'ship',
      orderID: String(order.id),
      paymentType: 'store',
      transactionID: expect.any(String),
      ...(main?.slug ? { location: main.slug } : {}),
    })
    expect(
      (session.payment_intent_data as { metadata: object }).metadata,
    ).toEqual(session.metadata)
    // A card alone: a debit that settles days later would outlive the order.
    expect(session.allowed_payment_method_types).toEqual(['card'])
    // Stripe's page names the order by its number, in the page's language.
    expect(
      (session.line_items as { price_data: { product_data: object } }[])[0]!
        .price_data.product_data,
    ).toEqual({ name: `Order ${formatOrderNumber(order.id)}` })
    expect(session.locale).toBe('en')
    expect(session.success_url).toBe(
      `${payload.config.serverURL}/en/account/orders?pay-again=${order.id}&session_id={CHECKOUT_SESSION_ID}`,
    )
    // Opened again before it is paid, the same page is shown.
    expect(
      (
        await createPayAgainSession({
          locale: 'en',
          order: await readOrder(order.id),
          req,
        })
      ).url,
    ).toBe(opened.url)
    const withSecond = await readOrder(order.id)
    expect(withSecond.transactions).toHaveLength(2)

    const again = paySession(sessionId, 'succeeded')
    await runMail()
    const at = mails().length
    expect(
      await confirmPayAgain({
        order: withSecond,
        req: await createPayloadRequest({ user: customer as never, payload }),
        sessionId,
      }),
    ).toBe('paid')
    const paid = await readOrder(order.id)
    expect(paid.payment?.status).toBe('paid')
    expect(paid.payment?.payAgainBy).toBeFalsy()
    await runMail()
    expect(mailsTo(customer.email, at)[0]?.subject).toMatch(/is paid/)
    expect(mailsTo(admin.email, at)[0]?.subject).toMatch(/paid again/)
    const second = await readTransaction(
      withSecond.transactions!.at(-1) as never,
    )
    expect(second.stripe?.paymentIntentID).toBe(again.id)
    // The webhook for the same payment adds nothing.
    await STORE_STRIPE_WEBHOOKS['payment_intent.succeeded']!({
      event: {
        data: {
          object: {
            id: again.id,
            metadata: again.metadata,
            status: 'succeeded',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    await runMail()
    expect(mailsTo(customer.email, at)).toHaveLength(1)
    expect(mailsTo(admin.email, at)).toHaveLength(1)
    expect(await cancelLapsedOrder(payload, String(order.id))).toBe('skipped')

    // Shipping now captures nothing: the order is paid.
    calls.length = 0
    const shipped = (await payload.update({
      collection: 'orders',
      data: { fulfillment: { status: 'shipped' } } as never,
      id: order.id,
      overrideAccess: true,
    })) as Order
    expect(shipped.fulfillment?.status).toBe('shipped')
    expect(calls).toEqual([])
  })

  it('that Stripe does not answer is retried, and the order stays authorized with nobody told', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    await runMail()
    const before = mails().length
    captureUnanswered = true
    try {
      await expect(
        captureHoldFromJob(payload, String(order.id)),
      ).rejects.toThrow(/timed out/)
      await expect(
        payload.update({
          collection: 'orders',
          data: { fulfillment: { status: 'shipped' } } as never,
          id: order.id,
          overrideAccess: true,
        }),
      ).rejects.toThrow(/could not be charged/)
    } finally {
      captureUnanswered = false
    }
    const after = await readOrder(order.id)
    expect(after.payment?.status).toBe(order.payment?.status)
    expect(after.fulfillment?.status ?? 'pending').toBe('pending')
    await runMail()
    expect(mails().length).toBe(before)
  })

  it('that an earlier try took, before its save failed, is recorded on the next', async () => {
    const customer = await createUser(['member'])
    const { order, transaction } = await placeHold(customer)
    // Stripe holds the capture past its idempotency window and refuses a
    // second; the intent says it succeeded.
    capturedBefore = true
    try {
      const shipped = (await payload.update({
        collection: 'orders',
        data: { fulfillment: { status: 'shipped' } } as never,
        id: order.id,
        overrideAccess: true,
      })) as Order
      expect(shipped.payment?.status).toBe('paid')
      expect(shipped.fulfillment?.status).toBe('shipped')
    } finally {
      capturedBefore = false
    }
    expect((await readTransaction(transaction.id)).status).toBe('succeeded')
  })

  it("that declines is logged without the payer's details Stripe sends with it", async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    captureRefused = new Stripe.errors.StripeCardError({
      code: 'card_declined',
      message: 'Your card was declined.',
      payment_intent: payerIntent(),
      type: 'card_error',
    } as never)
    const warn = vi.spyOn(payload.logger, 'warn')
    let logged: string
    try {
      expect(await captureHoldFromJob(payload, String(order.id))).toBe(
        'declined',
      )
      logged = loggedAs(warn, 'store: the hold declined at capture')
    } finally {
      captureRefused = null
      warn.mockRestore()
    }
    expect(logged).toContain('card_declined')
    expect(logged).not.toContain(PAYER_EMAIL)
    expect(logged).not.toContain(PAYER_NAME)
  })

  it("that Stripe refuses is logged without the payer's details when staff mark the order shipped", async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    // The hold was cancelled at Stripe: the capture is refused, and the
    // intent Stripe sends with the refusal names the payer.
    captureRefused = new Stripe.errors.StripeInvalidRequestError({
      code: 'payment_intent_unexpected_state',
      message: 'This PaymentIntent could not be captured.',
      payment_intent: payerIntent(),
      type: 'invalid_request_error',
    } as never)
    const error = vi.spyOn(payload.logger, 'error')
    let logged: string
    try {
      await expect(
        payload.update({
          collection: 'orders',
          data: { fulfillment: { status: 'shipped' } } as never,
          id: order.id,
          overrideAccess: true,
        }),
      ).rejects.toThrow(/could not be charged/)
      logged = loggedAs(error, 'store: capture failed')
    } finally {
      captureRefused = null
      error.mockRestore()
    }
    expect(logged).toContain('payment_intent_unexpected_state')
    expect(logged).not.toContain(PAYER_EMAIL)
    expect(logged).not.toContain(PAYER_NAME)
  })

  it('that declines and is not paid again lapses the order', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    declineCapture = true
    try {
      expect(await captureHoldFromJob(payload, String(order.id))).toBe(
        'declined',
      )
    } finally {
      declineCapture = false
    }
    // A payment opened to pay it again, and made: the order waits for its webhook.
    const req = await createPayloadRequest({ user: customer as never, payload })
    const opened = await createPayAgainSession({
      locale: 'en',
      order: await readOrder(order.id),
      req,
    })
    const sessionId = getSessionId(opened.url)
    const intent = paySession(sessionId, 'succeeded')
    expect(await cancelLapsedOrder(payload, String(order.id))).toBe('skipped')
    expect((await readOrder(order.id)).status).not.toBe('cancelled')

    // Not made: its page is closed before the order lapses.
    Object.assign(fakeSessions.get(sessionId)!, {
      payment_intent: null,
      status: 'open',
    })
    calls.length = 0
    await runMail()
    const before = mails().length
    expect(await cancelLapsedOrder(payload, String(order.id))).toBe('lapsed')
    expect(calls).toEqual([`expire:${sessionId}`])
    const transactionId = (await readOrder(order.id)).transactions!.at(-1)!
    expect((await readTransaction(transactionId as never)).status).toBe(
      'cancelled',
    )
    expect((await readOrder(order.id)).status).toBe('cancelled')
    await runMail()
    expect(mailsTo(customer.email, before)[0]?.subject).toMatch(/lapsed/)
    expect(await cancelLapsedOrder(payload, String(order.id))).toBe('skipped')

    // Money Stripe reports for it anyway is raised for staff, once.
    for (let delivery = 0; delivery < 2; delivery++) {
      await STORE_STRIPE_WEBHOOKS['payment_intent.succeeded']!({
        event: {
          data: {
            object: {
              amount: intent.amount,
              amount_received: intent.amount,
              currency: 'usd',
              id: intent.id,
              latest_charge: null,
              metadata: intent.metadata,
              status: 'succeeded',
            },
          },
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: fakeStripe,
      })
    }
    const raised = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: { reference: { equals: intent.id } },
    })
    expect(raised.docs).toMatchObject([{ amount: intent.amount }])
    expect((await readOrder(order.id)).status).toBe('cancelled')
  })
})

describe("staff's change of an order's status in the panel", () => {
  it('releases the hold of a cancelled order, and refuses completing one still held', async () => {
    const customer = await createUser(['member'])
    const held = await placeHold(customer)
    calls.length = 0
    await runMail()
    const before = mails().length
    await payload.update({
      collection: 'orders',
      data: { status: 'cancelled' } as never,
      id: held.order.id,
      overrideAccess: false,
      user: admin as never,
    })
    expect(calls).toEqual([`cancel:${held.intentId}`])
    const cancelled = await readOrder(held.order.id)
    expect(cancelled.payment?.status).toBe('released')
    expect((await readTransaction(held.transaction.id)).status).toBe(
      'cancelled',
    )
    await payload.jobs.run({ limit: 100, overrideAccess: true, queue: 'mail' })
    await runMail()
    expect(mailsTo(customer.email, before)[0]?.text).toMatch(/released/)

    const open = await placeHold(customer)
    await expect(
      payload.update({
        collection: 'orders',
        data: { status: 'completed' } as never,
        id: open.order.id,
        overrideAccess: false,
        user: admin as never,
      }),
    ).rejects.toThrow(/payment/i)
    expect((await readOrder(open.order.id)).status).toBe('processing')
  })

  /** Staff save an order's status from the panel. */
  const setStatus = (id: number | string, status: string) =>
    payload.update({
      collection: 'orders',
      data: { status } as never,
      id,
      overrideAccess: false,
      user: admin as never,
    })

  it('keeps a cancelled or refunded order where it ended', async () => {
    const customer = await createUser(['member'])
    // Cancelled with the hold released, and cancelled with the charge refunded.
    const released = await placeHold(customer)
    await cancelOrder({ order: released.order, payload })
    const charged = await placeHold(customer)
    await captureHoldFromJob(payload, String(charged.order.id))
    await cancelOrder({ order: await readOrder(charged.order.id), payload })
    // Refunded whole at Stripe.
    const refunded = await placeHold(customer)
    await captureHoldFromJob(payload, String(refunded.order.id))
    await handleStripeRefund(
      await createPayloadRequest({ payload }),
      refunded.intentId,
    )
    for (const [{ order }, ended] of [
      [released, 'cancelled'],
      [charged, 'cancelled'],
      [refunded, 'refunded'],
    ] as const) {
      for (const status of [
        'processing',
        'completed',
        'cancelled',
        'refunded',
      ]) {
        if (status === ended) continue
        await expect(setStatus(order.id, status)).rejects.toMatchObject({
          status: 409,
        })
        expect((await readOrder(order.id)).status).toBe(ended)
      }
    }
  })

  it('refuses marking refunded an order whose payment was not refunded', async () => {
    const customer = await createUser(['member'])
    const paid = await placeHold(customer)
    await captureHoldFromJob(payload, String(paid.order.id))
    calls.length = 0
    await expect(setStatus(paid.order.id, 'refunded')).rejects.toMatchObject({
      status: 409,
    })
    const after = await readOrder(paid.order.id)
    expect(after.status).toBe('processing')
    expect(after.payment?.status).toBe('paid')
    // The payment's status is the store's to write: one sent with the save is dropped.
    await expect(
      payload.update({
        collection: 'orders',
        data: { payment: { status: 'refunded' }, status: 'refunded' } as never,
        id: paid.order.id,
        overrideAccess: false,
        user: admin as never,
      }),
    ).rejects.toMatchObject({ status: 409 })
    expect((await readOrder(paid.order.id)).payment?.status).toBe('paid')
    expect(calls).toEqual([])
  })

  it('refuses completing an order whose card declined', async () => {
    const customer = await createUser(['member'])
    const declined = await placeHold(customer)
    declineCapture = true
    try {
      await captureHoldFromJob(payload, String(declined.order.id))
    } finally {
      declineCapture = false
    }
    expect((await readOrder(declined.order.id)).payment?.status).toBe('failed')
    await expect(
      setStatus(declined.order.id, 'completed'),
    ).rejects.toMatchObject({ status: 409 })
    expect((await readOrder(declined.order.id)).status).toBe('processing')
  })

  it('refuses cancelling an order shipped and paid, whose money a refund gives back', async () => {
    const customer = await createUser(['member'])
    const shipped = await placeHold(customer)
    await payload.update({
      collection: 'orders',
      data: { fulfillment: { status: 'shipped' } } as never,
      id: shipped.order.id,
      overrideAccess: true,
    })
    calls.length = 0
    await expect(
      setStatus(shipped.order.id, 'cancelled'),
    ).rejects.toMatchObject({ status: 409 })
    const after = await readOrder(shipped.order.id)
    expect(after.status).toBe('processing')
    expect(after.payment?.status).toBe('paid')
    expect(calls).toEqual([])
  })

  it('refuses cancelling an order to be paid at pickup that has money on its ledger', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    // Staff took part of the money at the counter.
    await payload.update({
      collection: 'orders',
      data: {
        fulfillmentMethod: 'pickup',
        payment: {
          entries: [{ amount: 1000, method: 'cash' }],
          status: 'due',
        },
      } as never,
      id: order.id,
      overrideAccess: true,
    })
    expect((await readOrder(order.id)).payment?.status).toBe('due')
    await expect(setStatus(order.id, 'cancelled')).rejects.toMatchObject({
      status: 409,
    })
    expect((await readOrder(order.id)).status).toBe('processing')
  })
})

describe('an order whose money went back, read as processing again', () => {
  /** A save by no person, as a script might make, sets the order back: the hooks of a staff save do not run. */
  const setBack = (id: number | string) =>
    payload.update({
      collection: 'orders',
      data: { status: 'processing' } as never,
      id,
      overrideAccess: true,
    })

  it('is not marked shipped or collected, and the customer is not told', async () => {
    const customer = await createUser(['member'])
    const released = await placeHold(customer)
    await cancelOrder({ order: released.order, payload })
    const charged = await placeHold(customer)
    await captureHoldFromJob(payload, String(charged.order.id))
    await cancelOrder({ order: await readOrder(charged.order.id), payload })
    await payload.jobs.run({ limit: 100, overrideAccess: true, queue: 'mail' })
    await runMail()
    const before = mails().length
    calls.length = 0
    for (const { order } of [released, charged]) {
      await setBack(order.id)
      for (const fulfillment of ['shipped', 'collected']) {
        await expect(
          payload.update({
            collection: 'orders',
            data: { fulfillment: { status: fulfillment } } as never,
            id: order.id,
            overrideAccess: false,
            user: admin as never,
          }),
        ).rejects.toMatchObject({ status: 409 })
      }
      expect((await readOrder(order.id)).fulfillment?.status).toBe('pending')
    }
    await payload.jobs.run({ limit: 100, overrideAccess: true, queue: 'mail' })
    await runMail()
    expect(mailsTo(customer.email, before)).toEqual([])
    expect(calls).toEqual([])
  })

  it('is not marked ready for pickup, as an order whose hold stands is', async () => {
    const customer = await createUser(['member'])
    const held = await placeHold(customer)
    const released = await placeHold(customer)
    await cancelOrder({ order: released.order, payload })
    await setBack(released.order.id)
    const markReady = (id: number | string) =>
      payload.update({
        collection: 'orders',
        data: {
          fulfillment: { status: 'ready' },
          fulfillmentMethod: 'pickup',
        } as never,
        id,
        overrideAccess: false,
        user: admin as never,
      })
    await markReady(held.order.id)
    expect((await readOrder(held.order.id)).fulfillment?.status).toBe('ready')
    await expect(markReady(released.order.id)).rejects.toMatchObject({
      status: 409,
    })
    expect((await readOrder(released.order.id)).fulfillment?.status).toBe(
      'pending',
    )
  })
})

describe('a pay-at-pickup agreement', () => {
  it('keeps when the buyer agreed, as they agreed', async () => {
    const agreedAt = '2026-12-01T15:00:00.000Z'
    const transaction = await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        currency: 'USD',
        paymentMethod: 'pickup',
        pickup: { agreedAt },
        status: 'pending',
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'transactions',
      data: { pickup: { agreedAt: '2020-01-01T00:00:00.000Z' } } as never,
      id: transaction.id,
      overrideAccess: false,
      user: admin as never,
    })
    expect((await readTransaction(String(transaction.id))).pickup).toEqual({
      agreedAt,
    })
    const made = await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        currency: 'USD',
        paymentMethod: 'pickup',
        pickup: { agreedAt },
        status: 'pending',
      } as never,
      overrideAccess: false,
      user: admin as never,
    })
    expect(
      (await readTransaction(String(made.id))).pickup?.agreedAt ?? null,
    ).toBeNull()
  })
})

describe("an order's lines", () => {
  it('are written by the store alone, not set by a request that creates an order', async () => {
    const made = await payload.create({
      collection: 'orders',
      data: {
        amount: 100,
        contactPhone: '+13125550100',
        currency: 'USD',
        customerEmail: `made-${Date.now()}@real.tld`,
        lines: { subtotal: 100, total: 100 },
      } as never,
      overrideAccess: false,
      user: admin as never,
    })
    expect((await readOrder(String(made.id))).lines?.total ?? null).toBeNull()
  })

  it('are kept as charged: staff cannot rewrite the total', async () => {
    const held = await placeHold(await createUser(['member']))
    await payload.update({
      collection: 'orders',
      data: { lines: { total: 100 } } as never,
      id: held.order.id,
      overrideAccess: false,
      user: admin as never,
    })
    expect((await readOrder(held.order.id)).lines?.total).toBe(2400)
  })
})

describe("the customer's cancel", () => {
  it('releases the hold while it stands, refunds once charged, and is refused after shipping', async () => {
    const customer = await createUser(['member'])
    const held = await placeHold(customer)
    calls.length = 0
    await runMail()
    const before = mails().length

    expect(await cancelOrder({ order: held.order, payload })).toBe('released')
    expect(calls).toEqual([`cancel:${held.intentId}`])
    const released = await readOrder(held.order.id)
    expect(released.status).toBe('cancelled')
    expect(released.payment?.status).toBe('released')
    expect((await readTransaction(held.transaction.id)).status).toBe(
      'cancelled',
    )
    await runMail()
    expect(mailsTo(customer.email, before)[0]?.text).toMatch(/released/)
    expect(mailsTo(admin.email, before)[0]?.subject).toMatch(/canceled/)
    // Stripe's report of the cancel finds the order already cancelled.
    await STORE_STRIPE_WEBHOOKS['payment_intent.canceled']!({
      event: { data: { object: { id: held.intentId } } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    await runMail()
    expect(mailsTo(customer.email, before)).toHaveLength(1)
    expect(mailsTo(admin.email, before)).toHaveLength(1)

    const charged = await placeHold(customer)
    await captureHoldFromJob(payload, String(charged.order.id))
    calls.length = 0
    expect(
      await cancelOrder({ order: await readOrder(charged.order.id), payload }),
    ).toBe('refunded')
    expect(calls).toEqual([`refund:${charged.intentId}`])
    const refunded = await readOrder(charged.order.id)
    expect(refunded.status).toBe('cancelled')
    expect(refunded.payment?.status).toBe('refunded')
    // The books read what went back.
    expect(refunded.payment?.refundedAmount).toBe(2400)
    expect((await readTransaction(charged.transaction.id)).status).toBe(
      'refunded',
    )

    const shipped = await placeHold(customer)
    await payload.update({
      collection: 'orders',
      data: { fulfillment: { status: 'shipped' } } as never,
      id: shipped.order.id,
      overrideAccess: true,
    })
    await expect(
      cancelOrder({ order: await readOrder(shipped.order.id), payload }),
    ).rejects.toThrow(/no longer/)
  })

  it('releases the hold once when the customer cancels twice at the same moment', async () => {
    const customer = await createUser(['member'])
    const held = await placeHold(customer)
    calls.length = 0
    await runMail()
    const before = mails().length

    const [first, second] = await Promise.allSettled([
      cancelOrder({ order: held.order, payload }),
      cancelOrder({ order: held.order, payload }),
    ])
    const outcomes = [first.status, second.status].sort()
    expect(outcomes).toEqual(['fulfilled', 'rejected'])
    expect(calls).toEqual([`cancel:${held.intentId}`])
    await runMail()
    expect(mailsTo(customer.email, before)).toHaveLength(1)
  })

  it("is the customer's own route: another customer's order is not found", async () => {
    const customer = await createUser(['member'])
    const other = await createUser(['member'])
    const { order } = await placeHold(customer)
    const call = async (user: User) => {
      const req = await createPayloadRequest({ user: user as never, payload })
      req.routeParams = { id: String(order.id) }
      try {
        const response = (await cancelOrderEndpoint.handler(req)) as Response
        return { body: await response.json(), status: response.status }
      } catch (error) {
        return { body: null, status: (error as { status?: number }).status }
      }
    }
    expect((await call(other)).status).toBe(404)
    const own = await call(customer)
    expect(own.status).toBe(200)
    expect(own.body).toEqual({ money: 'released' })
  })
})

/** Delivers `charge.refunded`, Stripe read for the charge as the event carries it, one refund gone through. */
const chargeRefunded = async (
  charge: Record<string, unknown>,
  previous?: Record<string, unknown>,
) =>
  REFUND_STRIPE_WEBHOOKS['charge.refunded']!({
    event: {
      created: 1790870400,
      data: {
        object: charge,
        ...(previous ? { previous_attributes: previous } : {}),
      },
    } as never,
    req: await createPayloadRequest({ payload }),
    stripe: {
      charges: {
        retrieve: async () => ({
          ...charge,
          refunds: {
            data: [{ amount: charge.amount_refunded, status: 'succeeded' }],
            has_more: false,
          },
        }),
      },
    } as never,
  })

describe("Stripe's word", () => {
  it('cancels the order when Stripe cancels the hold, and marks it refunded when the charge is refunded', async () => {
    const customer = await createUser(['member'])
    const expired = await placeHold(customer)
    await runMail()
    const before = mails().length
    await STORE_STRIPE_WEBHOOKS['payment_intent.canceled']!({
      event: { data: { object: { id: expired.intentId } } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    const cancelled = await readOrder(expired.order.id)
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.payment?.status).toBe('released')
    await runMail()
    expect(mailsTo(customer.email, before)[0]?.subject).toMatch(/canceled/)

    const charged = await placeHold(customer)
    await captureHoldFromJob(payload, String(charged.order.id))
    await runMail()
    const at = mails().length
    // Refunds are the payment module's to read, for every module: the
    // store's is a whole refund of the order alone, which it marks.
    const total = (await readTransaction(charged.transaction.id)).amount!
    await chargeRefunded({
      amount: total,
      amount_captured: total,
      amount_refunded: total,
      currency: 'usd',
      id: `ch_${charged.intentId}`,
      payment_intent: charged.intentId,
      refunded: true,
    })
    const refunded = await readOrder(charged.order.id)
    expect(refunded.status).toBe('refunded')
    expect(refunded.payment?.status).toBe('refunded')
    expect((await readTransaction(charged.transaction.id)).status).toBe(
      'refunded',
    )
    await runMail()
    expect(mailsTo(customer.email, at)[0]?.subject).toMatch(/refunded/)
    // An intent that is not the store's is left alone.
    await STORE_STRIPE_WEBHOOKS['payment_intent.canceled']!({
      event: { data: { object: { id: 'pi_donation' } } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    await runMail()
    expect(mailsTo(customer.email, at)).toHaveLength(1)
  })

  it('records the part of a charge refunded on its order, tells the customer, and raises the part in the payments inbox', async () => {
    const customer = await createUser(['member'])
    const charged = await placeHold(customer)
    await captureHoldFromJob(payload, String(charged.order.id))
    const before = await readOrder(charged.order.id)
    await runMail()
    const at = mails().length
    const total = (await readTransaction(charged.transaction.id)).amount!
    await chargeRefunded(
      {
        amount: total,
        amount_captured: total,
        amount_refunded: 400,
        currency: 'usd',
        id: `ch_${charged.intentId}`,
        payment_intent: charged.intentId,
        refunded: false,
      },
      { amount_refunded: 0 },
    )
    const after = await readOrder(charged.order.id)
    expect(after.status).toBe(before.status)
    expect(after.payment).toMatchObject({
      refundedAmount: 400,
      status: 'partiallyRefunded',
    })
    await runMail()
    expect(mailsTo(customer.email, at).map((mail) => mail.subject)).toEqual([
      expect.stringMatching(/part of your payment refunded/),
    ])
    const { docs } = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: { reference: { equals: charged.intentId } },
    })
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      amount: 400,
      kind: 'refund',
      reverses: [{ collection: 'orders', doc: String(charged.order.id) }],
    })
  })

  it('tells staff once when the bank disputes a paid order, and again as it settles, never the customer', async () => {
    const customer = await createUser(['member'])
    const charged = await placeHold(customer)
    await captureHoldFromJob(payload, String(charged.order.id))
    await runMail()
    const at = mails().length
    /** Delivers a dispute's event, Stripe holding it with `status`. */
    const dispute = async (type: string, status: string) => {
      const object = {
        amount: 2400,
        charge: `ch_${charged.intentId}`,
        currency: 'usd',
        evidence_details: { due_by: 1791734400 },
        id: `dp_${charged.intentId}`,
        payment_intent: charged.intentId,
        reason: 'fraudulent',
        status,
      }
      await REFUND_STRIPE_WEBHOOKS[`charge.dispute.${type}`]!({
        event: {
          created: 1790870400,
          data: { object },
          type: `charge.dispute.${type}`,
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: { disputes: { retrieve: async () => object } } as never,
      })
    }
    // A notice is queued with its write, and sent by the mail queue's run.
    const told = async () => {
      await payload.jobs.run({
        limit: 100,
        overrideAccess: true,
        queue: 'mail',
      })
      return mailsTo(admin.email, at).map((mail) => mail.subject)
    }
    const number = formatOrderNumber(charged.order.id)

    await dispute('created', 'needs_response')
    // The notice waits on the mail queue until it runs.
    expect(mailsTo(admin.email, at)).toEqual([])
    // The same step delivered again tells nobody twice.
    await dispute('funds_withdrawn', 'needs_response')
    expect(await told()).toEqual([`Order ${number}: the payment is disputed`])
    const [opened] = mailsTo(admin.email, at)
    expect(opened?.text).toMatch(/disputed \$24\.00 of the \$24\.00 paid/)
    expect(opened?.text).toMatch(/does not stop it being shipped or collected/)
    expect(opened?.text).toMatch(/payments inbox/)

    await dispute('closed', 'lost')
    // A lost dispute can still be won later, when the bank reverses it.
    await dispute('funds_reinstated', 'won')
    // One run of the queue sends both, often in the same millisecond, and the
    // sink's names do not order mails written in the same millisecond.
    expect((await told()).sort()).toEqual(
      [
        `Order ${number}: the payment is disputed`,
        `Order ${number}: the dispute was lost`,
        `Order ${number}: the dispute was won`,
      ].sort(),
    )
    expect(mailsTo(customer.email, at)).toEqual([])
    // Nothing is stored on the order for a dispute.
    expect((await readOrder(charged.order.id)).payment?.status).toBe('paid')
  })
})

describe('a refund from the admin panel', () => {
  /** A captured hold, with the charge Stripe keeps for it. */
  const paidOrder = async (customer: User) => {
    const charged = await placeHold(customer)
    await captureHoldFromJob(payload, String(charged.order.id))
    const charge = {
      amount: 2400,
      amount_captured: 2400,
      amount_refunded: 0,
      currency: 'usd',
      disputed: false,
      id: `ch_${charged.intentId}`,
      payment_intent: charged.intentId,
      refunded: false,
      refunds: { data: [], has_more: false },
    }
    fakeCharges.set(charge.id, charge)
    fakeIntents.set(charged.intentId, {
      id: charged.intentId,
      latest_charge: charge,
      status: 'succeeded',
    })
    return charged
  }

  const refund = async (
    user: User,
    orderId: number | string,
    amount: unknown,
  ) => {
    const req = await createPayloadRequest({ payload, user: user as never })
    req.routeParams = { id: String(orderId) }
    req.data = { amount }
    try {
      const response = (await refundOrderEndpoint.handler(req)) as Response
      // A mail written inside the refund's write waits on the mail queue.
      await payload.jobs.run({ overrideAccess: true, queue: 'mail' })
      return { body: await response.json(), status: response.status }
    } catch (error) {
      return {
        message: (error as Error).message,
        status: (error as { status?: number }).status,
      }
    }
  }

  it('refunds a part, then the rest, and the order says so at each step', async () => {
    const customer = await createUser(['member'])
    const charged = await paidOrder(customer)
    await runMail()
    const at = mails().length

    expect(await refund(admin, charged.order.id, 900)).toEqual({
      body: { refundedAmount: 900, status: 'partiallyRefunded' },
      status: 200,
    })
    expect(calls).toContain(`refund:${charged.intentId}`)
    expect((await readOrder(charged.order.id)).status).toBe('processing')
    await runMail()
    expect(mailsTo(customer.email, at)[0]?.subject).toMatch(
      /part of your payment refunded/,
    )
    // More than is left is refused, and nothing moves.
    expect(await refund(admin, charged.order.id, 1600)).toMatchObject({
      status: 400,
    })

    expect(await refund(admin, charged.order.id, 1500)).toEqual({
      body: { refundedAmount: 2400, status: 'refunded' },
      status: 200,
    })
    expect((await readOrder(charged.order.id)).status).toBe('refunded')
    // Stripe's own event for the same refund, arriving after, changes nothing.
    await runMail()
    const now = mails().length
    await chargeRefunded(
      { ...fakeCharges.get(`ch_${charged.intentId}`)! },
      { amount_refunded: 900 },
    )
    await runMail()
    expect(mailsTo(customer.email, now)).toEqual([])
  })

  it('raises each part refunded from the panel in the inbox at its own amount', async () => {
    const customer = await createUser(['member'])
    const charged = await paidOrder(customer)
    expect((await refund(admin, charged.order.id, 900)).status).toBe(200)
    expect((await refund(admin, charged.order.id, 600)).status).toBe(200)
    const { docs } = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      sort: 'createdAt',
      where: {
        and: [
          { reference: { equals: charged.intentId } },
          { kind: { equals: 'refund' } },
        ],
      },
    })
    // 15.00 went back in all, in two refunds of 9.00 and 6.00.
    expect(docs.map((doc) => (doc as { amount: number }).amount)).toEqual([
      900, 600,
    ])
  })

  it('is for whoever manages orders, and only for an order whose card was charged', async () => {
    const customer = await createUser(['member'])
    const held = await placeHold(customer)
    expect(await refund(customer, held.order.id, 100)).toMatchObject({
      status: 403,
    })
    expect(await refund(admin, held.order.id, 100)).toMatchObject({
      message: expect.stringMatching(/cancel the order/),
      status: 409,
    })
  })
})

describe("the checkout's payment", () => {
  it('opens a Stripe Checkout page that holds the total, and a second start closes the first', async () => {
    const location = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Desk ${stamp}`,
        offersPickup: true,
      } as never,
      overrideAccess: true,
    })
    const cart = await payload.create({
      collection: 'carts',
      data: { items: [{ product: product.id, quantity: 1 }] } as never,
      overrideAccess: true,
    })
    const buyer = `buyer-${stamp}@example.test`
    const initiate = async () => {
      const req = await createPayloadRequest({ payload })
      req.data = {
        customerEmail: buyer,
        fulfillment: {
          method: 'pickup',
          pickupLocationId: String(location.id),
        },
        locale: 'es',
      }
      return (await storeStripeAdapter('USD').initiatePayment({
        data: { cart },
        req,
        transactionsSlug: 'transactions',
      } as never)) as unknown as { sessionID: string; url: string }
    }

    const first = await initiate()
    const session = fakeSessions.get(first.sessionID)!
    expect(first.url).toBe(session.url)
    expect(session).toMatchObject({
      customer_email: buyer,
      locale: 'es',
      mode: 'payment',
      payment_intent_data: { capture_method: 'manual' },
      success_url: `${payload.config.serverURL}/es/store/checkout?session_id={CHECKOUT_SESSION_ID}`,
    })
    const { transactionID } = session.metadata as { transactionID: string }
    const transaction = await readTransaction(transactionID)
    expect(transaction).toMatchObject({
      status: 'pending',
      stripe: { checkoutSessionID: first.sessionID },
    })
    const [line] = session.line_items as {
      price_data: { product_data: { name: string }; unit_amount: number }
    }[]
    expect(line!.price_data.unit_amount).toBe(transaction.amount)
    // Stripe's page names the line in the language the checkout was in.
    expect(line!.price_data.product_data.name).toBe('Pedido')

    // Back from Stripe's page, the customer starts again: the same
    // transaction, a new page, and the first one closed.
    calls.length = 0
    const second = await initiate()
    // A page paid just as a new start closes it keeps its transaction, and
    // the new page takes a new one.
    paidAsItCloses = true
    const third = await initiate().finally(() => {
      paidAsItCloses = false
    })
    const thirdTransaction = (
      fakeSessions.get(third.sessionID)!.metadata as { transactionID: string }
    ).transactionID
    expect(thirdTransaction).not.toBe(transactionID)
    expect(
      (await readTransaction(transactionID)).stripe?.checkoutSessionID,
    ).toBe(second.sessionID)
    expect(second.sessionID).not.toBe(first.sessionID)
    expect(calls).toContain(`expire:${first.sessionID}`)
    expect(
      (
        fakeSessions.get(second.sessionID)!.metadata as {
          transactionID: string
        }
      ).transactionID,
    ).toBe(transactionID)
    expect(
      (await readTransaction(transactionID)).stripe?.checkoutSessionID,
    ).toBe(second.sessionID)

    // Stripe cannot say whether the open page was paid: nothing is
    // changed, and the customer is asked to try again.
    sessionsUnanswered = true
    try {
      await expect(initiate()).rejects.toMatchObject({ status: 502 })
    } finally {
      sessionsUnanswered = false
    }
    expect(
      (await readTransaction(transactionID)).stripe?.checkoutSessionID,
    ).toBe(second.sessionID)
  })
})

describe("the browser's confirm", () => {
  it("is the plugin's route with the store's handler: the hold recorded once as the customer's own, anyone else refused", async () => {
    const customer = await createUser(['member'])
    const other = await createUser(['member'])
    const route = payload.config.endpoints.find(
      (endpoint) =>
        endpoint.path === '/payments/stripe/confirm-order' &&
        endpoint.method === 'post',
    )
    expect(route).toBeDefined()
    const cart = await payload.create({
      collection: 'carts',
      data: {
        customer: customer.id,
        items: [{ product: product.id, quantity: 1 }],
      } as never,
      overrideAccess: true,
    })
    const transaction = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        cart: cart.id,
        contactPhone: '+13125550100',
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'ship',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2000, total: 2400 },
        paymentMethod: 'stripe',
        status: 'pending',
        stripe: { customerID: 'cus_test' },
      } as never,
      overrideAccess: true,
    })) as Transaction
    const { id: sessionId } = await fakeSessionsApi.create({
      line_items: [{ price_data: { unit_amount: 2400 } }],
      payment_intent_data: {
        metadata: {
          paymentType: 'store',
          transactionID: String(transaction.id),
        },
      },
    })
    await payload.update({
      collection: 'transactions',
      data: { stripe: { checkoutSessionID: sessionId } } as never,
      id: transaction.id,
      overrideAccess: true,
    })

    const call = async (user: null | User) => {
      const req = await createPayloadRequest({
        user: (user ?? undefined) as never,
        payload,
      })
      req.data = { sessionID: sessionId }
      const response = (await route!.handler(req)) as Response
      return { body: await response.json(), status: response.status }
    }
    expect((await call(null)).status).toBe(404)
    expect((await call(other)).status).toBe(404)
    // Back from Stripe's page before paying, nothing is recorded.
    expect((await call(customer)).status).toBe(402)
    const intent = paySession(sessionId, 'requires_capture')
    const confirmed = await call(customer)
    expect(confirmed.status).toBe(200)
    expect(String(confirmed.body.transactionID)).toBe(String(transaction.id))
    const order = await readOrder(confirmed.body.orderID)
    expect(order.payment?.status).toBe('authorized')
    expect(await readTransaction(transaction.id)).toMatchObject({
      status: 'pending',
      stripe: { checkoutSessionID: sessionId, paymentIntentID: intent.id },
    })
    // Confirmed again, the same order answers.
    expect(String((await call(customer)).body.orderID)).toBe(String(order.id))
  })

  it('needs the terms tick while terms are published, and the order records the version read on the server', async () => {
    const location = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Terms desk ${stamp}`,
        offersPickup: true,
      } as never,
      overrideAccess: true,
    })
    const route = payload.config.endpoints.find(
      (endpoint) =>
        endpoint.path === '/payments/stripe/confirm-order' &&
        endpoint.method === 'post',
    )!
    /** A guest's cart, paid on Stripe's page and confirmed: the order it made. */
    const checkout = async (body: Record<string, unknown>) => {
      const cart = (await payload.create({
        collection: 'carts',
        data: { items: [{ product: product.id, quantity: 1 }] } as never,
        overrideAccess: true,
      })) as { id: string; secret?: string }
      const req = await createPayloadRequest({ payload })
      req.data = {
        customerEmail: `terms-${stamp}@example.test`,
        fulfillment: {
          method: 'pickup',
          pickupLocationId: String(location.id),
        },
        ...body,
      }
      const opened = (await storeStripeAdapter('USD').initiatePayment({
        data: { cart },
        req,
        transactionsSlug: 'transactions',
      } as never)) as unknown as { sessionID: string }
      expect(
        fakeSessions.get(opened.sessionID)!.consent_collection,
      ).toBeUndefined()
      paySession(opened.sessionID, 'requires_capture')
      const confirm = await createPayloadRequest({ payload })
      confirm.data = { secret: cart.secret, sessionID: opened.sessionID }
      const response = (await route.handler(confirm)) as Response
      const { orderID } = (await response.json()) as { orderID: string }
      return readOrder(orderID)
    }

    // No terms published: no tick asked for, nothing recorded.
    const unasked = await checkout({})
    expect(unasked.termsAcceptedVersion ?? null).toBeNull()
    expect(unasked.termsAcceptedAt ?? null).toBeNull()

    const options = getStoreOptions(payload)
    options.currentTermsVersion = () =>
      Promise.resolve({ version: '2026-03', versionId: 41 })
    try {
      await expect(checkout({})).rejects.toMatchObject({
        data: { refusal: { key: 'store.refusals.termsNeeded' } },
        status: 400,
      })
      await expect(checkout({ acceptedTerms: 'yes' })).rejects.toMatchObject({
        data: { refusal: { key: 'store.refusals.termsNeeded' } },
      })
      const before = Date.now()
      // A version the browser sends is never what is recorded.
      const order = await checkout({
        acceptedTerms: true,
        termsAcceptedVersion: 'forged',
        termsAcceptedVersionId: '1',
      })
      expect(order).toMatchObject({
        termsAcceptedVersion: '2026-03',
        termsAcceptedVersionId: '41',
      })
      expect(Date.parse(order.termsAcceptedAt!)).toBeGreaterThanOrEqual(
        before - 1000,
      )
      expect(
        await readTransaction(getId(order.transactions?.[0])!),
      ).toMatchObject({
        termsAcceptedVersion: '2026-03',
        termsAcceptedVersionId: '41',
      })
    } finally {
      options.currentTermsVersion = () => Promise.resolve(null)
    }
  })

  it('records a guest’s hold by their cart’s secret, and opens the order by its link', async () => {
    const route = payload.config.endpoints.find(
      (endpoint) =>
        endpoint.path === '/payments/stripe/confirm-order' &&
        endpoint.method === 'post',
    )!
    const cart = (await payload.create({
      collection: 'carts',
      data: { items: [{ product: product.id, quantity: 1 }] } as never,
      overrideAccess: true,
    })) as { id: string; secret: string }
    const guestEmail = `guest-${stamp}@example.test`
    const transaction = await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        cart: cart.id,
        contactPhone: '+13125550100',
        currency: 'USD',
        customerEmail: guestEmail,
        customerName: 'Gus Guest',
        deviceTimezone: 'Asia/Kolkata',
        fulfillmentMethod: 'ship',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2000, total: 2400 },
        paymentMethod: 'stripe',
        preferredLocale: 'es',
        status: 'pending',
      } as never,
      overrideAccess: true,
    })
    const { id: sessionId } = await fakeSessionsApi.create({
      line_items: [{ price_data: { unit_amount: 2400 } }],
      payment_intent_data: {
        metadata: {
          paymentType: 'store',
          transactionID: String(transaction.id),
        },
      },
    })
    await payload.update({
      collection: 'transactions',
      data: { stripe: { checkoutSessionID: sessionId } } as never,
      id: transaction.id,
      overrideAccess: true,
    })
    // Stripe's word on the hold, by the intent's metadata, records the
    // order before the guest is back on the site.
    const intent = paySession(sessionId, 'requires_capture')
    await STORE_STRIPE_WEBHOOKS['payment_intent.amount_capturable_updated']!({
      event: { data: { object: intent } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    const recorded = await readTransaction(transaction.id)
    expect(recorded.order).toBeTruthy()
    expect(recorded.stripe?.paymentIntentID).toBe(intent.id)
    const confirm = async (secret?: string) => {
      const req = await createPayloadRequest({ payload })
      req.data = { sessionID: sessionId, ...(secret ? { secret } : {}) }
      const response = (await route.handler(req)) as Response
      return { body: await response.json(), status: response.status }
    }
    expect((await confirm()).status).toBe(404)
    expect((await confirm('not-it')).status).toBe(404)
    const placed = await confirm(cart.secret)
    expect(placed.status).toBe(200)
    expect(placed.body.orderKey).toEqual(expect.any(String))
    expect(String(placed.body.orderID)).toBe(String(recorded.order))
    const order = await readOrder(placed.body.orderID)
    expect(order).toMatchObject({
      customerEmail: guestEmail,
      customerName: 'Gus Guest',
      deviceTimezone: 'Asia/Kolkata',
      preferredLocale: 'es',
    })
    expect(order.customer ?? null).toBeNull()
    // A guest's mail reads its times on the clock of the browser the order
    // was placed from, where the site's is another.
    expect((await resolveBuyer(payload, order))?.timezone).toBe('Asia/Kolkata')

    // The order's page and its routes open by the link's key, and by
    // nothing else.
    const view = (await payload.config.collections.find(
      (collection) => collection.slug === 'orders',
    )!.endpoints) as {
      handler: (req: never) => Promise<Response>
      path: string
    }[]
    const opened = async (key: string) => {
      const req = await createPayloadRequest({
        payload,
        req: { method: 'GET', query: { key } },
      })
      req.routeParams = { id: String(order.id) }
      try {
        return await view
          .find((endpoint) => endpoint.path === '/:id/view')!
          .handler(req as never)
      } catch (error) {
        return { status: (error as { status: number }).status } as Response
      }
    }
    expect((await opened('not-it')).status).toBe(404)
    const shown = await opened(placed.body.orderKey)
    expect(shown.status).toBe(200)
    const body = await shown.json()
    expect(String(body.id)).toBe(String(order.id))
    expect(body.transactions).toBeUndefined()

    // An account that claims the order at its address leaves the guest's
    // key opening it: the key proves the mail was received.
    const claimer = await createUser(['member'])
    await payload.db.updateOne({
      collection: 'orders',
      data: { customer: claimer.id },
      id: order.id,
    })
    expect((await opened(placed.body.orderKey)).status).toBe(200)

    // The link stops opening the order once the site's days have passed.
    await payload.db.updateOne({
      collection: 'orders',
      data: { createdAt: new Date(Date.now() - 91 * 86_400_000).toISOString() },
      id: order.id,
    })
    expect((await opened(placed.body.orderKey)).status).toBe(404)
    await payload.db.updateOne({
      collection: 'orders',
      data: { createdAt: order.createdAt },
      id: order.id,
    })

    const cancel = async (key: string) => {
      const req = await createPayloadRequest({ payload })
      req.routeParams = { id: String(order.id) }
      req.data = { key }
      try {
        return (await cancelOrderEndpoint.handler(req)) as Response
      } catch (error) {
        return { status: (error as { status: number }).status } as Response
      }
    }
    expect((await cancel('not-it')).status).toBe(404)
    expect((await cancel(placed.body.orderKey)).status).toBe(200)
    expect((await readOrder(order.id)).status).toBe('cancelled')
  })
})

describe("a member's second order", () => {
  it('starts from a new cart: the ordered one leaves the account, and a second payment of it records no order', async () => {
    const customer = await createUser(['member'])
    const { transaction } = await placeHold(customer)
    const ordered = getId(transaction.cart)!

    const account = (await payload.findByID({
      collection: 'users',
      depth: 1,
      id: customer.id,
      overrideAccess: true,
    })) as { cart?: { docs?: unknown[] } }
    expect(account.cart?.docs ?? []).toEqual([])
    const next = await payload.create({
      collection: 'carts',
      data: {
        customer: customer.id,
        items: [{ product: product.id, quantity: 1 }],
      } as never,
      overrideAccess: true,
    })
    expect(
      await getOpenCartId(
        await createPayloadRequest({ payload, user: customer as never }),
        {},
      ),
    ).toBe(String(next.id))

    // A guest's cart is read by its secret from any tab: once it is an
    // order, a checkout of it is refused.
    const guestCart = (await payload.create({
      collection: 'carts',
      data: { items: [{ product: product.id, quantity: 1 }] } as never,
      overrideAccess: true,
    })) as { id: string; secret: string }
    await payload.db.updateOne({
      collection: 'carts',
      data: { purchasedAt: new Date().toISOString() },
      id: guestCart.id,
    })
    const desk = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Old tab desk ${stamp}`,
        offersPickup: true,
      } as never,
      overrideAccess: true,
    })
    const guestTab = await createPayloadRequest({ payload })
    guestTab.data = {
      customerEmail: `old-tab-${stamp}@example.test`,
      fulfillment: { method: 'pickup', pickupLocationId: String(desk.id) },
      secret: guestCart.secret,
    }
    await expect(
      storeStripeAdapter('USD').initiatePayment({
        data: { cart: guestCart },
        req: guestTab,
        transactionsSlug: 'transactions',
      } as never),
    ).rejects.toMatchObject({ status: 409 })

    // A Stripe page of the ordered cart, left open and paid after.
    const again = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        cart: ordered,
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'pickup',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2000, total: 2400 },
        paymentMethod: 'stripe',
        status: 'pending',
        stripe: { customerID: 'cus_test' },
      } as never,
      overrideAccess: true,
    })) as Transaction
    await runMail()
    const before = mails().length
    const paidAgain = `pi_again_${stamp}_${++intents}`
    calls.length = 0
    await expect(
      recordOrder({
        paymentIntent: {
          amount: 2400,
          currency: 'usd',
          id: paidAgain,
        },
        req: await createPayloadRequest({ payload }),
        transaction: again,
      }),
    ).rejects.toSatisfy(isPaymentMismatch)
    // Its money goes back by itself, as a sold-out item's does.
    expect(calls).toContain(`refund:${paidAgain}`)
    expect((await readTransaction(again.id)).status).toBe('failed')
    expect(
      (
        await payload.count({
          collection: 'orders',
          overrideAccess: true,
          where: { customer: { equals: customer.id } },
        })
      ).totalDocs,
    ).toBe(1)
    await runMail()
    expect(
      mails()
        .slice(before)
        .some((mail) => /already made an order of/.test(mail.text)),
    ).toBe(true)
  })
})

describe("a guest's order page", () => {
  it('answers what the page shows, and not the account that claimed it or staff notes', async () => {
    const claimer = await createUser(['member'])
    const order = (await payload.create({
      collection: 'orders',
      data: {
        amount: 2400,
        currency: 'USD',
        customer: claimer.id,
        customerEmail: `claimed-${stamp}@example.test`,
        fulfillment: { status: 'pending' },
        fulfillmentMethod: 'pickup',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2400, total: 2400 },
        payment: {
          entries: [
            {
              amount: 1000,
              enteredBy: admin.id,
              method: 'cash',
              note: 'Counted at the desk',
              receivedAt: new Date().toISOString(),
              source: 'staff',
            },
          ],
          status: 'due',
        },
        status: 'processing',
      } as never,
      overrideAccess: true,
    })) as Order
    const req = await createPayloadRequest({
      payload,
      req: {
        method: 'GET',
        query: { key: computeOrderLinkKey(payload.secret, order.id) },
      },
    })
    req.routeParams = { id: String(order.id) }
    const shown = await (
      (await viewOrderEndpoint.handler(req as never)) as Response
    ).json()
    expect(shown.customer).toBeUndefined()
    expect(shown.transactions).toBeUndefined()
    expect(shown.payment.status).toBe('due')
    expect(shown.payment.entries).toHaveLength(1)
    expect(shown.payment.entries[0]).toMatchObject({ amount: 1000 })
    expect(shown.payment.entries[0].note).toBeUndefined()
    expect(shown.payment.entries[0].enteredBy).toBeUndefined()
    expect(shown.items[0].product).toMatchObject({
      id: product.id,
      title: `Held ${stamp}`,
    })
    expect(shown.items[0].product.priceInUSD).toBeUndefined()
  })

  it('opens by a link mailed before the site rotated its secret', async () => {
    const order = (await payload.create({
      collection: 'orders',
      data: {
        amount: 2400,
        currency: 'USD',
        customerEmail: `rotated-${stamp}@example.test`,
        fulfillment: { status: 'pending' },
        fulfillmentMethod: 'pickup',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2400, total: 2400 },
        payment: { status: 'due' },
        status: 'processing',
      } as never,
      overrideAccess: true,
    })) as Order
    const view = async (key: string) => {
      const req = await createPayloadRequest({
        payload,
        req: { method: 'GET', query: { key } },
      })
      req.routeParams = { id: String(order.id) }
      return Promise.resolve(viewOrderEndpoint.handler(req as never)).then(
        (response) => (response as Response).status,
        (error: { status: number }) => error.status,
      )
    }
    const mailed = computeOrderLinkKey('the-secret-before', order.id)
    expect(await view(mailed)).toBe(404)
    const keyring = payload.encryptionKeyring
    payload.encryptionKeyring = {
      ...keyring,
      all: [...keyring.all, { legacyKey: 'the-secret-before' }],
    } as never
    try {
      expect(await view(mailed)).toBe(200)
    } finally {
      payload.encryptionKeyring = keyring
    }
  })
})

/** A hold placed, then declined when staff marked it shipped. */
const declineHold = async (customer: User) => {
  const placed = await placeHold(customer)
  declineCapture = true
  try {
    await payload
      .update({
        collection: 'orders',
        data: { fulfillment: { status: 'shipped' } } as never,
        id: placed.order.id,
        overrideAccess: true,
      })
      .catch(() => undefined)
  } finally {
    declineCapture = false
  }
  return { ...placed, order: await readOrder(placed.order.id) }
}

/** The order as the lapse job finds it: its time to pay again is over. */
const pastPayAgain = async (order: Order) =>
  (await payload.update({
    collection: 'orders',
    data: {
      payment: {
        ...order.payment,
        payAgainBy: new Date(Date.now() - 60_000).toISOString(),
      },
    } as never,
    id: order.id,
    overrideAccess: true,
  })) as Order

/** The pages Stripe still has open for an order. */
const getOpenPages = (order: Order) =>
  [...fakeSessions.values()].filter(
    (session) =>
      (session.metadata as { orderID?: string } | undefined)?.orderID ===
        String(order.id) && session.status === 'open',
  )

describe('paying again once the time for it is over', () => {
  it('is refused, and no page is opened', async () => {
    const customer = await createUser(['member'])
    const { order: declined } = await declineHold(customer)
    const order = await pastPayAgain(declined)
    calls.length = 0
    await expect(
      createPayAgainSession({
        locale: 'en',
        order,
        req: await createPayloadRequest({ user: customer as never, payload }),
      }),
    ).rejects.toThrow(/time to pay/)
    expect(calls).toEqual([])
    expect((await readOrder(order.id)).transactions).toHaveLength(1)
  })

  it('leaves no page open on the order the lapse job cancels meanwhile', async () => {
    const customer = await createUser(['member'])
    const { order: declined } = await declineHold(customer)
    const order = await pastPayAgain(declined)
    // The job reads the order's open pages while the click's page is
    // being made, and cancels the order once the click lets it go.
    let lapsing: Promise<string> | undefined
    let jobHasRead: (() => void) | undefined
    const client = storeStripe.client
    storeStripe.client = () => {
      jobHasRead?.()
      return fakeStripe
    }
    whileSessionMade = () =>
      new Promise<void>((resolve) => {
        jobHasRead = resolve
        lapsing = cancelLapsedOrder(payload, String(order.id))
      })
    try {
      await createPayAgainSession({
        locale: 'en',
        order,
        req: await createPayloadRequest({ user: customer as never, payload }),
      }).catch(() => null)
      expect(
        await (lapsing ?? cancelLapsedOrder(payload, String(order.id))),
      ).toBe('lapsed')
    } finally {
      storeStripe.client = client
      whileSessionMade = undefined
    }
    expect((await readOrder(order.id)).status).toBe('cancelled')
    expect(getOpenPages(order)).toEqual([])
  })
})

describe('paying again, opened twice at once', () => {
  it('opens one payment, and the order keeps it', async () => {
    const customer = await createUser(['member'])
    const { order } = await declineHold(customer)
    expect(order.payment?.status).toBe('failed')
    const open = async () =>
      createPayAgainSession({
        locale: 'en',
        order,
        req: await createPayloadRequest({ user: customer as never, payload }),
      })
    const [first, second] = await Promise.all([open(), open()])
    expect(second.url).toBe(first.url)
    const after = await readOrder(order.id)
    expect(after.transactions).toHaveLength(2)
  })
})

describe('a cart placed to be paid at pickup', () => {
  it('closes the Stripe page it left open, so the page cannot make a second order', async () => {
    const location = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Hall ${stamp}`,
        offersPickup: true,
      } as never,
      overrideAccess: true,
    })
    const cart = await payload.create({
      collection: 'carts',
      data: { items: [{ product: product.id, quantity: 1 }] } as never,
      overrideAccess: true,
    })
    const start = async (adapter: 'pickup' | 'stripe') => {
      const req = await createPayloadRequest({ payload })
      req.data = {
        customerEmail: `pickup-${stamp}@example.test`,
        fulfillment: {
          method: 'pickup',
          pickupLocationId: String(location.id),
        },
      }
      return (adapter === 'stripe'
        ? storeStripeAdapter('USD')
        : pickupAdapter('USD')
      ).initiatePayment({
        data: { cart },
        req,
        transactionsSlug: 'transactions',
      } as never) as unknown as Promise<{ sessionID?: string }>
    }
    const { sessionID } = await start('stripe')
    calls.length = 0
    await start('pickup')
    expect(calls).toContain(`expire:${sessionID}`)
  })
})

describe('a cancelled order', () => {
  it('is not marked shipped, and the customer is not told it shipped', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    await cancelOrder({ order, payload })
    await runMail()
    const before = mails().length
    await expect(
      payload.update({
        collection: 'orders',
        data: { fulfillment: { status: 'shipped' } } as never,
        id: order.id,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/no longer being processed/)
    expect((await readOrder(order.id)).fulfillment?.status).toBe('pending')
    await runMail()
    expect(mailsTo(customer.email, before)).toEqual([])
  })
})

describe('a coupon redeemed by an order that ends unpaid', () => {
  const getUses = async (id: number | string) =>
    (
      (await payload.findByID({
        collection: 'coupons',
        id,
        overrideAccess: true,
      })) as { redemptions?: number }
    ).redemptions

  it('gets its use back when the order is cancelled, released by Stripe, or lapses', async () => {
    const coupon = await payload.create({
      collection: 'coupons',
      data: {
        active: true,
        code: `BACK-${stamp}`,
        kind: 'fixed',
        maxRedemptions: 1,
        value: 100,
      } as never,
      overrideAccess: true,
    })
    const discounts = [
      { amount: 100, coupon: coupon.id, kind: 'coupon', label: coupon.code },
    ]
    const customer = await createUser(['member'])

    const cancelled = await placeHold(customer, discounts)
    expect(await getUses(coupon.id)).toBe(1)
    await cancelOrder({ order: cancelled.order, payload })
    expect(await getUses(coupon.id)).toBe(0)
    // A second cancel finds the order cancelled and gives nothing back twice.
    await cancelOrder({ order: cancelled.order, payload }).catch(() => null)
    expect(await getUses(coupon.id)).toBe(0)

    const released = await placeHold(customer, discounts)
    await STORE_STRIPE_WEBHOOKS['payment_intent.canceled']!({
      event: { data: { object: { id: released.intentId } } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    expect(await getUses(coupon.id)).toBe(0)

    const declined = await placeHold(customer, discounts)
    declineCapture = true
    try {
      await captureHoldFromJob(payload, String(declined.order.id))
    } finally {
      declineCapture = false
    }
    expect(await cancelLapsedOrder(payload, String(declined.order.id))).toBe(
      'lapsed',
    )
    expect(await getUses(coupon.id)).toBe(0)
  })
})

describe('a refund that reached Stripe before the payment was recorded', () => {
  /** The charge behind an intent, refunded whole at Stripe. */
  const refundedWhole = (intentId: string, amount: number) => {
    const charge = {
      amount,
      amount_captured: amount,
      amount_refunded: amount,
      currency: 'usd',
      id: `ch_${intentId}`,
      payment_intent: intentId,
      refunded: true,
      refunds: { data: [{ amount, status: 'succeeded' }], has_more: false },
    }
    fakeCharges.set(charge.id, charge)
    return charge
  }

  it('marks an order paid again refunded once the payment is recorded', async () => {
    const customer = await createUser(['member'])
    const { order } = await declineHold(customer)
    const req = await createPayloadRequest({ user: customer as never, payload })
    const opened = await createPayAgainSession({ locale: 'en', order, req })
    const sessionId = getSessionId(opened.url)
    const intent = paySession(sessionId, 'succeeded')
    Object.assign(intent, {
      latest_charge: refundedWhole(intent.id, intent.amount),
    })
    expect(await confirmPayAgain({ order, req, sessionId })).toBe('paid')
    expect((await readOrder(order.id)).payment?.status).toBe('refunded')
  })

  it('marks an order whose hold was charged refunded once it is recorded', async () => {
    const customer = await createUser(['member'])
    const cart = await payload.create({
      collection: 'carts',
      data: {
        customer: customer.id,
        items: [{ product: product.id, quantity: 1 }],
      } as never,
      overrideAccess: true,
    })
    const transaction = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        cart: cart.id,
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'pickup',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2400, total: 2400 },
        paymentMethod: 'stripe',
        status: 'pending',
        stripe: { customerID: 'cus_test' },
      } as never,
      overrideAccess: true,
    })) as Transaction
    const intentId = `pi_refunded_${stamp}_${++intents}`
    fakeIntents.set(intentId, {
      id: intentId,
      latest_charge: refundedWhole(intentId, 2400),
      status: 'succeeded',
    })
    const order = await recordOrder({
      payment: {
        method: 'card',
        paidAt: new Date().toISOString(),
        status: 'paid',
      },
      paymentIntent: { amount: 2400, currency: 'usd', id: intentId },
      req: await createPayloadRequest({ payload }),
      transaction,
    })
    expect((await readOrder(order.id)).payment?.status).toBe('refunded')
  })
})

describe('a hold that declines for two callers at once', () => {
  it('is recorded once: one mail each side, one lapse queued', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    await runMail()
    const before = mails().length
    declineCapture = true
    try {
      await Promise.all([
        captureHoldFromJob(payload, String(order.id)),
        captureHoldFromJob(payload, String(order.id)),
      ])
    } finally {
      declineCapture = false
    }
    expect((await readOrder(order.id)).payment?.status).toBe('failed')
    await runMail()
    expect(
      mailsTo(customer.email, before).filter((mail) =>
        /declined/.test(mail.subject),
      ),
    ).toHaveLength(1)
    expect(
      (await jobsFor(order.id)).filter(
        (job) => job.taskSlug === CANCEL_LAPSED_ORDER_TASK,
      ),
    ).toHaveLength(1)
  })
})

describe("an account's first checkout that fails at Stripe", () => {
  it('keeps the Stripe customer it made for the account', async () => {
    const customer = await createUser(['member'])
    const location = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Shelf ${stamp}`,
        offersPickup: true,
      } as never,
      overrideAccess: true,
    })
    const cart = await payload.create({
      collection: 'carts',
      data: {
        customer: customer.id,
        items: [{ product: product.id, quantity: 1 }],
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ payload, user: customer as never })
    req.data = {
      fulfillment: { method: 'pickup', pickupLocationId: String(location.id) },
    }
    sessionsUnanswered = true
    try {
      await expect(
        storeStripeAdapter('USD').initiatePayment({
          data: { cart },
          req,
          transactionsSlug: 'transactions',
        } as never),
      ).rejects.toThrow()
    } finally {
      sessionsUnanswered = false
    }
    const account = (await payload.findByID({
      collection: 'users',
      id: customer.id,
      overrideAccess: true,
    })) as { stripeCustomerId?: string }
    expect(account.stripeCustomerId).toBe(`cus_made_${stamp}`)
  })
})

describe('mail about an order waits on the mail queue with its write', () => {
  /** The subjects of the mails to an address since a count. */
  const subjectsTo = (to: string, since: number) =>
    mailsTo(to, since).map((mail) => mail.subject)

  /** The order's mails to staff since a count, by subject. */
  const staffSubjects = (orderId: number | string, since: number) =>
    subjectsTo(admin.email, since).filter((subject) =>
      subject.includes(formatOrderNumber(orderId)),
    )

  it('reaches the customer whose card declined once the mail provider answers again', async () => {
    const customer = (await payload.create({
      collection: 'users',
      data: {
        email: `declined-${stamp}@real.tld`,
        name: 'Ada Customer',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })) as User
    const { order } = await placeHold(customer)
    await runMail()

    // The provider answers 503 while the decline is recorded and the
    // queue first runs, then answers again.
    const sendEmail = payload.sendEmail
    const delivered: { subject?: string; to?: unknown }[] = []
    let down = true
    payload.sendEmail = (async (message: {
      subject?: string
      to?: unknown
    }) => {
      if (down) throw new Error('503 Service Unavailable')
      delivered.push(message)
      return sendEmail(message as never)
    }) as never
    try {
      declineCapture = true
      expect(await captureHoldFromJob(payload, String(order.id))).toBe(
        'declined',
      )
      declineCapture = false
      await runMail()
      down = false
      // A message the provider refused is tried again after its backoff.
      await payload.update({
        collection: 'payload-jobs',
        data: { waitUntil: new Date(Date.now() - 1000).toISOString() },
        overrideAccess: true,
        where: {
          and: [
            { queue: { equals: 'mail' } },
            { completedAt: { exists: false } },
          ],
        },
      })
      await runMail()
    } finally {
      declineCapture = false
      payload.sendEmail = sendEmail
    }
    expect(
      delivered
        .filter((message) => message.to === customer.email)
        .map((message) => message.subject),
    ).toEqual([expect.stringMatching(/declined/)])
  })

  it('fails the decline when its mail cannot be queued, and records both on the retry', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    await runMail()
    const at = mails().length
    const queue = payload.jobs.queue
    payload.jobs.queue = (async (args: { task?: string }) => {
      if (args.task === 'messagingDeliverEmail') {
        throw new Error('the mail queue is down')
      }
      return queue(args as never)
    }) as never
    declineCapture = true
    try {
      await expect(
        captureHoldFromJob(payload, String(order.id)),
      ).rejects.toThrow('the mail queue is down')
      // The write is undone with its mail: the job tries it again.
      expect((await readOrder(order.id)).payment?.status).toBe('authorized')
      payload.jobs.queue = queue
      expect(await captureHoldFromJob(payload, String(order.id))).toBe(
        'declined',
      )
    } finally {
      payload.jobs.queue = queue
      declineCapture = false
    }
    expect((await readOrder(order.id)).payment?.status).toBe('failed')
    await runMail()
    expect(subjectsTo(customer.email, at)).toEqual([
      expect.stringMatching(/declined/),
    ])
  })

  it('queues the decline, the charge and the reminder with their writes', async () => {
    const customer = await createUser(['member'])
    const declined = await placeHold(customer)
    const charged = await placeHold(customer)
    const pending = await placeHold(customer)
    await runMail()
    const at = mails().length

    declineCapture = true
    try {
      expect(await captureHoldFromJob(payload, String(declined.order.id))).toBe(
        'declined',
      )
    } finally {
      declineCapture = false
    }
    expect(await captureHoldFromJob(payload, String(charged.order.id))).toBe(
      'captured',
    )
    expect(await remindStaff(payload, String(pending.order.id), 3)).toBe(
      'reminded',
    )
    expect(subjectsTo(customer.email, at)).toEqual([])
    expect(staffSubjects(declined.order.id, at)).toEqual([])
    expect(staffSubjects(charged.order.id, at)).toEqual([])
    expect(staffSubjects(pending.order.id, at)).toEqual([])

    await runMail()
    expect(subjectsTo(customer.email, at)).toHaveLength(2)
    expect(subjectsTo(customer.email, at)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/declined/),
        expect.stringMatching(/charged/),
      ]),
    )
    expect(staffSubjects(declined.order.id, at)).toEqual([
      expect.stringMatching(/the card declined/),
    ])
    expect(staffSubjects(charged.order.id, at)).toEqual([
      expect.stringMatching(/charged by the job/),
    ])
    expect(staffSubjects(pending.order.id, at)).toEqual([
      expect.stringMatching(/day 3/),
    ])
  })

  it('queues the lapse with its write', async () => {
    const customer = await createUser(['member'])
    const lapsing = await placeHold(customer)
    declineCapture = true
    try {
      await captureHoldFromJob(payload, String(lapsing.order.id))
    } finally {
      declineCapture = false
    }
    await runMail()
    const before = mails().length
    expect(await cancelLapsedOrder(payload, String(lapsing.order.id))).toBe(
      'lapsed',
    )
    expect(subjectsTo(customer.email, before)).toEqual([])
    expect(staffSubjects(lapsing.order.id, before)).toEqual([])
    await runMail()
    expect(subjectsTo(customer.email, before)).toHaveLength(1)
    expect(staffSubjects(lapsing.order.id, before)).toEqual([
      expect.stringMatching(/lapsed unpaid/),
    ])
  })

  it('sends nothing of the placement or the cancel before the queue runs', async () => {
    const customer = await createUser(['member'])
    await runMail()
    const at = mails().length
    const placed = await placeHold(customer)
    expect(subjectsTo(customer.email, at)).toEqual([])
    expect(staffSubjects(placed.order.id, at)).toEqual([])
    await cancelOrder({ order: placed.order, payload })
    expect(subjectsTo(customer.email, at)).toEqual([])
    expect(staffSubjects(placed.order.id, at)).toEqual([])
    await runMail()
    expect(subjectsTo(customer.email, at)).toHaveLength(2)
    expect(staffSubjects(placed.order.id, at)).toHaveLength(2)
    expect(staffSubjects(placed.order.id, at)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^New order/),
        expect.stringMatching(/canceled by the customer/),
      ]),
    )
  })

  it("queues what Stripe's events tell the customer and staff with their writes", async () => {
    const customer = await createUser(['member'])
    const paid = await placeHold(customer)
    const released = await placeHold(customer)
    const refunded = await placeHold(customer)
    await captureHoldFromJob(payload, String(refunded.order.id))
    await runMail()
    const at = mails().length
    const event = async (type: string, intentId: string, status: string) => {
      await STORE_STRIPE_WEBHOOKS[type]!({
        event: { data: { object: { id: intentId, status } }, type } as never,
        req: await createPayloadRequest({ payload }),
        stripe: fakeStripe,
      })
    }
    await event('payment_intent.succeeded', paid.intentId, 'succeeded')
    await event('payment_intent.canceled', released.intentId, 'canceled')
    expect(
      await handleStripeRefund(
        await createPayloadRequest({ payload }),
        refunded.intentId,
      ),
    ).toBe('refunded')
    expect(subjectsTo(customer.email, at)).toEqual([])
    expect(staffSubjects(released.order.id, at)).toEqual([])
    await runMail()
    expect(subjectsTo(customer.email, at)).toHaveLength(3)
    expect(staffSubjects(released.order.id, at)).toEqual([
      expect.stringMatching(/canceled/),
    ])
  })

  it('queues the mails of a payment made again with its write', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    declineCapture = true
    try {
      await captureHoldFromJob(payload, String(order.id))
    } finally {
      declineCapture = false
    }
    const req = await createPayloadRequest({ payload, user: customer as never })
    const opened = await createPayAgainSession({
      locale: 'en',
      order: await readOrder(order.id),
      req,
    })
    const sessionId = getSessionId(opened.url)
    paySession(sessionId, 'succeeded')
    await runMail()
    const at = mails().length
    expect(
      await confirmPayAgain({
        order: await readOrder(order.id),
        req: await createPayloadRequest({ payload, user: customer as never }),
        sessionId,
      }),
    ).toBe('paid')
    expect(subjectsTo(customer.email, at)).toEqual([])
    expect(staffSubjects(order.id, at)).toEqual([])
    await runMail()
    expect(subjectsTo(customer.email, at)).toHaveLength(1)
    expect(staffSubjects(order.id, at)).toEqual([
      expect.stringMatching(/paid again/),
    ])
  })

  it('queues the notice to staff of a payment that does not match its order', async () => {
    const customer = await createUser(['member'])
    const transaction = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'pickup',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2000, total: 2400 },
        paymentMethod: 'stripe',
        status: 'pending',
        stripe: { customerID: 'cus_test' },
      } as never,
      overrideAccess: true,
    })) as Transaction
    await runMail()
    const at = mails().length
    const intentId = `pi_short_${stamp}_${++intents}`
    await expect(
      recordOrder({
        paymentIntent: { amount: 999, currency: 'usd', id: intentId },
        req: await createPayloadRequest({ payload }),
        transaction,
      }),
    ).rejects.toSatisfy(isPaymentMismatch)
    const notices = () =>
      subjectsTo(admin.email, at).filter((subject) =>
        subject.includes(intentId),
      )
    expect(notices()).toEqual([])
    await runMail()
    expect(notices()).toEqual([expect.stringMatching(/did not match/)])
  })

  it("sends the staff notice of a cancel set in the panel only with the save's commit", async () => {
    const customer = await createUser(['member'])
    const held = await placeHold(customer)
    await runMail()
    const at = mails().length
    await payload.update({
      collection: 'orders',
      data: { status: 'cancelled' } as never,
      id: held.order.id,
      overrideAccess: false,
      user: admin as never,
    })
    expect(staffSubjects(held.order.id, at)).toEqual([])
    await runMail()
    expect(staffSubjects(held.order.id, at)).toEqual([
      expect.stringMatching(/canceled/),
    ])
  })
})

/**
 * Two sites on one Stripe account each get every event of the account.
 * This site marks what it makes at Stripe with `site: 'store'`; the other
 * marks its own with `site: 'main'`.
 */
describe('a Stripe account another site shares', () => {
  /** Runs `work` with this site's adapter carrying its mark. */
  const marked = async (work: () => Promise<void>) => {
    const adapter = getPaymentOptions(payload).processors[0]!
    Object.assign(adapter, { siteMark: { key: 'site', value: 'store' } })
    try {
      await work()
    } finally {
      delete (adapter as { siteMark?: unknown }).siteMark
    }
  }

  /** A guest's transaction that no payment has taken yet. */
  const openTransaction = async () => {
    const cart = await payload.create({
      collection: 'carts',
      data: { items: [{ product: product.id, quantity: 1 }] } as never,
      overrideAccess: true,
    })
    return (await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        cart: cart.id,
        contactPhone: '+13125550100',
        currency: 'USD',
        customerEmail: `shared-${stamp}-${crypto.randomUUID()}@example.test`,
        customerName: 'Gus Guest',
        fulfillmentMethod: 'ship',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2000, total: 2400 },
        paymentMethod: 'stripe',
        billingAddress: {
          country: 'US',
          locality: 'Springfield',
          postalCode: '62701',
          recipient: 'Gus Guest',
          region: 'IL',
          streetAddress: '1 State St',
        },
        status: 'pending',
      } as never,
      overrideAccess: true,
    })) as Transaction
  }

  /** A held payment that names `transaction`, marked as `site` says. */
  const heldFor = (transaction: Transaction, site?: string) => ({
    amount: 2400,
    currency: 'usd',
    id: `pi_shared_${stamp}_${++intents}`,
    latest_charge: null,
    metadata: {
      paymentType: 'store',
      transactionID: String(transaction.id),
      ...(site ? { site } : {}),
    },
    status: 'requires_capture',
  })

  it('marks the pages it opens, and their payments, as this site’s', async () => {
    await marked(async () => {
      const cart = await payload.create({
        collection: 'carts',
        data: { items: [{ product: product.id, quantity: 1 }] } as never,
        overrideAccess: true,
      })
      const desk = await payload.create({
        collection: 'locations',
        data: {
          active: true,
          name: `Marked desk ${stamp}`,
          offersPickup: true,
        } as never,
        overrideAccess: true,
      })
      const req = await createPayloadRequest({ payload })
      req.data = {
        customerEmail: `marked-${stamp}@example.test`,
        fulfillment: { method: 'pickup', pickupLocationId: String(desk.id) },
        locale: 'en',
      }
      const { sessionID } = (await storeStripeAdapter('USD').initiatePayment({
        data: { cart },
        req,
        transactionsSlug: 'transactions',
      } as never)) as unknown as { sessionID: string }
      const checkout = fakeSessions.get(sessionID)!
      expect(checkout.metadata).toMatchObject({ site: 'store' })
      expect(
        (checkout.payment_intent_data as { metadata: object }).metadata,
      ).toMatchObject({ site: 'store' })

      const customer = await createUser(['member'])
      const { order } = await declineHold(customer)
      const opened = await createPayAgainSession({
        locale: 'en',
        order,
        req: await createPayloadRequest({ user: customer as never, payload }),
      })
      const again = fakeSessions.get(getSessionId(opened.url))!
      expect(again.metadata).toMatchObject({ site: 'store' })
      expect(
        (again.payment_intent_data as { metadata: object }).metadata,
      ).toMatchObject({ site: 'store' })
    })
  })

  it('leaves alone a payment another site on the account took', async () => {
    await marked(async () => {
      const transaction = await openTransaction()
      const theirs = heldFor(transaction, 'main')
      for (const [type, status] of [
        ['payment_intent.amount_capturable_updated', 'requires_capture'],
        ['payment_intent.succeeded', 'succeeded'],
      ] as const) {
        await STORE_STRIPE_WEBHOOKS[type]!({
          event: { data: { object: { ...theirs, status } } } as never,
          req: await createPayloadRequest({ payload }),
          stripe: fakeStripe,
        })
      }
      const read = await readTransaction(transaction.id)
      expect(read.order ?? null).toBeNull()
      expect(read.stripe?.paymentIntentID ?? null).toBeNull()
    })
  })

  it('records its own payment, and one made before the site had a mark', async () => {
    await marked(async () => {
      for (const site of ['store', undefined]) {
        const transaction = await openTransaction()
        const intent = heldFor(transaction, site)
        fakeIntents.set(intent.id, intent)
        await STORE_STRIPE_WEBHOOKS[
          'payment_intent.amount_capturable_updated'
        ]!({
          event: { data: { object: intent } } as never,
          req: await createPayloadRequest({ payload }),
          stripe: fakeStripe,
        })
        const read = await readTransaction(transaction.id)
        expect(read.order).toBeTruthy()
        expect(read.stripe?.paymentIntentID).toBe(intent.id)
      }
    })
  })
})

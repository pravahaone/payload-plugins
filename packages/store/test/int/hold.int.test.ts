import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { mainLocationOf } from '@pravahaone/payload-location'
import { messagingOptions } from '@pravahaone/payload-messaging/server'
import { REFUND_STRIPE_WEBHOOKS } from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { cancelOrderEndpoint } from '../../src/endpoints/orders'
import { recordOrder } from '../../src/payments/confirm'
import {
  cancelOrder,
  CAPTURE_HOLD_TASK,
  captureByJob,
  LAPSE_ORDER_TASK,
  lapseOrder,
  REMIND_STAFF_TASK,
  remindStaff,
  storeStripe,
} from '../../src/payments/hold'
import { confirmPayAgain, openPayAgain } from '../../src/payments/pay-again'
import { STORE_STRIPE_WEBHOOKS } from '../../src/payments/webhooks'
import { resolveBuyer } from '../../src/server/buyer'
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
let capturedBefore = false
let intents = 0
const fakeIntents = new Map<string, Record<string, unknown>>()
const fakeStripe = {
  charges: { retrieve: async () => null },
  paymentIntents: {
    cancel: async (id: string) => {
      calls.push(`cancel:${id}`)
      return { id, status: 'canceled' }
    },
    capture: async (id: string) => {
      calls.push(`capture:${id}`)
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
    create: async (params: {
      amount: number
      metadata?: Record<string, string>
      allowed_payment_method_types?: string[]
    }) => {
      const id = `pi_again_${stamp}_${++intents}`
      const intent = {
        amount: params.amount,
        metadata: params.metadata,
        allowed_payment_method_types: params.allowed_payment_method_types,
        client_secret: `${id}_secret`,
        id,
        status: 'requires_payment_method',
      }
      fakeIntents.set(id, intent)
      calls.push(`create:${id}`)
      return intent
    },
    retrieve: async (id: string) =>
      fakeIntents.get(id) ?? {
        id,
        latest_charge: null,
        status: captureUnanswered ? 'requires_capture' : 'succeeded',
      },
  },
  refunds: {
    create: async (params: { payment_intent: string }) => {
      calls.push(`refund:${params.payment_intent}`)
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
  // The suite reads the mail the flows send: the sink is named on the
  // options the plugin holds on the config.
  messagingOptions(payload).mail.sink = sinkDir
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

/** A hold placed for a customer: the transaction Stripe confirmed, recorded as an order. */
const placeHold = async (customer: User) => {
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
        subtotal: 2000,
        total: 2400,
        shipping: { label: 'Domestic', amount: 400, weight: 300 },
      },
      paymentMethod: 'stripe',
      shippingAddress: {
        addressLine1: '1 State St',
        city: 'Springfield',
        country: 'US',
        firstName: 'Ada',
        lastName: 'Customer',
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

    const [confirmation] = mailsTo(customer.email, before)
    expect(confirmation?.subject).toMatch(/confirmed/)
    expect(confirmation?.text).toMatch(/authorized/)
    const [placed] = mailsTo(admin.email, before)
    expect(placed?.subject).toMatch(/^New order/)
    expect(placed?.text).toContain('$24.00')
    expect(placed?.text).toContain(`/admin/collections/orders/${order.id}`)

    // The reminder job says its piece while the order is pending.
    const at = mails().length
    expect(await remindStaff(payload, String(order.id), 3)).toBe('reminded')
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
    expect(await captureByJob(payload, String(order.id))).toBe('skipped')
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
    const before = mails().length

    expect(await captureByJob(payload, String(order.id))).toBe('captured')
    expect(calls).toEqual([`capture:${intentId}`])
    const charged = await readOrder(order.id)
    expect(charged.payment?.status).toBe('paid')
    expect(charged.fulfillment?.status).toBe('pending')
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
    expect(mailsTo(customer.email, before)).toHaveLength(1)
    expect(mailsTo(admin.email, before)).toHaveLength(1)
  })

  it("tells the customer once when the job's capture and Stripe's word on it arrive together", async () => {
    const customer = await createUser(['member'])
    const { intentId, order } = await placeHold(customer)
    const before = mails().length

    await Promise.all([
      captureByJob(payload, String(order.id)),
      STORE_STRIPE_WEBHOOKS['payment_intent.succeeded']!({
        event: {
          data: { object: { id: intentId, status: 'succeeded' } },
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: fakeStripe,
      }),
    ])
    expect((await readOrder(order.id)).payment?.status).toBe('paid')
    expect(
      mailsTo(customer.email, before).filter((mail) =>
        /charged/.test(mail.subject),
      ),
    ).toHaveLength(1)
  })

  it('that declines leaves the order unpaid, refuses the shipment, and is paid again from the account', async () => {
    const customer = await createUser(['member'])
    const { intentId, order, transaction } = await placeHold(customer)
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
        (job) => job.taskSlug === LAPSE_ORDER_TASK,
      ),
    ).toBe(true)
    expect(mailsTo(customer.email, before)[0]?.subject).toMatch(/declined/)
    expect(mailsTo(admin.email, before)[0]?.subject).toMatch(/declined/)
    // Nothing to remind staff of, and nothing to give back.
    expect(await remindStaff(payload, String(order.id), 5)).toBe('skipped')
    await expect(cancelOrder({ order: declined, payload })).rejects.toThrow(
      /no longer/,
    )

    // Paying again: a new intent, charged at once, on a second transaction.
    const req = await createPayloadRequest({ user: customer as never, payload })
    const opened = await openPayAgain({ order: declined, req })
    expect(opened.paymentIntentID).toMatch(/^pi_again_/)
    expect(opened.paymentIntentID).not.toBe(intentId)
    // The payment says what it is and whose revenue, for the back office's
    // split: a shipped order is the main location's.
    const main = await mainLocationOf(payload)
    expect(fakeIntents.get(opened.paymentIntentID)?.metadata).toEqual({
      customer: expect.any(String),
      fulfillment: 'ship',
      orderID: String(order.id),
      paymentType: 'store',
      ...(main?.slug ? { location: main.slug } : {}),
    })
    // A card alone: a debit that settles days later would outlive the order.
    expect(
      fakeIntents.get(opened.paymentIntentID)?.allowed_payment_method_types,
    ).toEqual(['card'])
    // Opened again before it is paid, the same intent is shown.
    expect(
      (await openPayAgain({ order: await readOrder(order.id), req }))
        .paymentIntentID,
    ).toBe(opened.paymentIntentID)
    const withSecond = await readOrder(order.id)
    expect(withSecond.transactions).toHaveLength(2)

    fakeIntents.set(opened.paymentIntentID, {
      id: opened.paymentIntentID,
      latest_charge: null,
      status: 'succeeded',
    })
    const at = mails().length
    expect(
      await confirmPayAgain({
        order: withSecond,
        paymentIntentId: opened.paymentIntentID,
        req: await createPayloadRequest({ user: customer as never, payload }),
      }),
    ).toBe('paid')
    const paid = await readOrder(order.id)
    expect(paid.payment?.status).toBe('paid')
    expect(paid.payment?.payAgainBy).toBeFalsy()
    expect(mailsTo(customer.email, at)[0]?.subject).toMatch(/is paid/)
    expect(mailsTo(admin.email, at)[0]?.subject).toMatch(/paid again/)
    // The webhook for the same payment adds nothing.
    await STORE_STRIPE_WEBHOOKS['payment_intent.succeeded']!({
      event: {
        data: { object: { id: opened.paymentIntentID, status: 'succeeded' } },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    expect(mailsTo(customer.email, at)).toHaveLength(1)
    expect(mailsTo(admin.email, at)).toHaveLength(1)
    expect(await lapseOrder(payload, String(order.id))).toBe('skipped')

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
    const before = mails().length
    captureUnanswered = true
    try {
      await expect(captureByJob(payload, String(order.id))).rejects.toThrow(
        /timed out/,
      )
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

  it('that declines and is not paid again lapses the order', async () => {
    const customer = await createUser(['member'])
    const { order } = await placeHold(customer)
    declineCapture = true
    try {
      expect(await captureByJob(payload, String(order.id))).toBe('declined')
    } finally {
      declineCapture = false
    }
    // A payment opened to pay it again, and made: the order waits for its webhook.
    const req = await createPayloadRequest({ user: customer as never, payload })
    const opened = await openPayAgain({ order: await readOrder(order.id), req })
    const intent = fakeIntents.get(opened.paymentIntentID)!
    intent.status = 'succeeded'
    expect(await lapseOrder(payload, String(order.id))).toBe('skipped')
    expect((await readOrder(order.id)).status).not.toBe('cancelled')

    // Not made: it is cancelled before the order lapses.
    intent.status = 'requires_payment_method'
    calls.length = 0
    const before = mails().length
    expect(await lapseOrder(payload, String(order.id))).toBe('lapsed')
    expect(calls).toEqual([`cancel:${opened.paymentIntentID}`])
    const transactionId = (await readOrder(order.id)).transactions!.at(-1)!
    expect((await readTransaction(transactionId as never)).status).toBe(
      'cancelled',
    )
    expect((await readOrder(order.id)).status).toBe('cancelled')
    expect(mailsTo(customer.email, before)[0]?.subject).toMatch(/lapsed/)
    expect(await lapseOrder(payload, String(order.id))).toBe('skipped')

    // Money Stripe reports for it anyway is raised for staff, once.
    for (let delivery = 0; delivery < 2; delivery++) {
      await STORE_STRIPE_WEBHOOKS['payment_intent.succeeded']!({
        event: {
          data: {
            object: {
              amount: intent.amount,
              amount_received: intent.amount,
              currency: 'usd',
              id: opened.paymentIntentID,
              latest_charge: null,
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
      where: { reference: { equals: opened.paymentIntentID } },
    })
    expect(raised.docs).toMatchObject([{ amount: intent.amount }])
    expect((await readOrder(order.id)).status).toBe('cancelled')
  })
})

describe("an order's lines", () => {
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
    const before = mails().length

    expect(await cancelOrder({ order: held.order, payload })).toBe('released')
    expect(calls).toEqual([`cancel:${held.intentId}`])
    const released = await readOrder(held.order.id)
    expect(released.status).toBe('cancelled')
    expect(released.payment?.status).toBe('released')
    expect((await readTransaction(held.transaction.id)).status).toBe(
      'cancelled',
    )
    expect(mailsTo(customer.email, before)[0]?.text).toMatch(/released/)
    expect(mailsTo(admin.email, before)[0]?.subject).toMatch(/cancelled/)
    // Stripe's report of the cancel finds the order already cancelled.
    await STORE_STRIPE_WEBHOOKS['payment_intent.canceled']!({
      event: { data: { object: { id: held.intentId } } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    expect(mailsTo(customer.email, before)).toHaveLength(1)
    expect(mailsTo(admin.email, before)).toHaveLength(1)

    const charged = await placeHold(customer)
    await captureByJob(payload, String(charged.order.id))
    calls.length = 0
    expect(
      await cancelOrder({ order: await readOrder(charged.order.id), payload }),
    ).toBe('refunded')
    expect(calls).toEqual([`refund:${charged.intentId}`])
    const refunded = await readOrder(charged.order.id)
    expect(refunded.status).toBe('cancelled')
    expect(refunded.payment?.status).toBe('refunded')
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
    const before = mails().length

    const [first, second] = await Promise.allSettled([
      cancelOrder({ order: held.order, payload }),
      cancelOrder({ order: held.order, payload }),
    ])
    const outcomes = [first.status, second.status].sort()
    expect(outcomes).toEqual(['fulfilled', 'rejected'])
    expect(calls).toEqual([`cancel:${held.intentId}`])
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
    const before = mails().length
    await STORE_STRIPE_WEBHOOKS['payment_intent.canceled']!({
      event: { data: { object: { id: expired.intentId } } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    const cancelled = await readOrder(expired.order.id)
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.payment?.status).toBe('released')
    expect(mailsTo(customer.email, before)[0]?.subject).toMatch(/cancelled/)

    const charged = await placeHold(customer)
    await captureByJob(payload, String(charged.order.id))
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
    expect(mailsTo(customer.email, at)[0]?.subject).toMatch(/refunded/)
    // An intent that is not the store's is left alone.
    await STORE_STRIPE_WEBHOOKS['payment_intent.canceled']!({
      event: { data: { object: { id: 'pi_donation' } } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: fakeStripe,
    })
    expect(mailsTo(customer.email, at)).toHaveLength(1)
  })

  it('leaves an order a part of whose charge was refunded as it is, and raises the part in the payments inbox', async () => {
    const customer = await createUser(['member'])
    const charged = await placeHold(customer)
    await captureByJob(payload, String(charged.order.id))
    const before = await readOrder(charged.order.id)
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
    expect(after.payment?.status).toBe(before.payment?.status)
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
    const intentId = `pi_confirm_${stamp}_${++intents}`
    fakeIntents.set(intentId, {
      amount: 2400,
      currency: 'usd',
      id: intentId,
      latest_charge: null,
      status: 'requires_capture',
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
        stripe: { customerID: 'cus_test', paymentIntentID: intentId },
      } as never,
      overrideAccess: true,
    })) as Transaction

    const call = async (user: null | User) => {
      const req = await createPayloadRequest({
        user: (user ?? undefined) as never,
        payload,
      })
      req.data = { paymentIntentID: intentId }
      const response = (await route!.handler(req)) as Response
      return { body: await response.json(), status: response.status }
    }
    expect((await call(null)).status).toBe(404)
    expect((await call(other)).status).toBe(404)
    const confirmed = await call(customer)
    expect(confirmed.status).toBe(200)
    expect(String(confirmed.body.transactionID)).toBe(String(transaction.id))
    const order = await readOrder(confirmed.body.orderID)
    expect(order.payment?.status).toBe('authorized')
    expect((await readTransaction(transaction.id)).status).toBe('pending')
    // Confirmed again, the same order answers.
    expect(String((await call(customer)).body.orderID)).toBe(String(order.id))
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
    const intentId = `pi_guest_${stamp}_${++intents}`
    fakeIntents.set(intentId, {
      amount: 2400,
      currency: 'usd',
      id: intentId,
      latest_charge: null,
      status: 'requires_capture',
    })
    const guestEmail = `guest-${stamp}@example.test`
    await payload.create({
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
        stripe: { paymentIntentID: intentId },
      } as never,
      overrideAccess: true,
    })
    const confirm = async (secret?: string) => {
      const req = await createPayloadRequest({ payload })
      req.data = { paymentIntentID: intentId, ...(secret ? { secret } : {}) }
      const response = (await route.handler(req)) as Response
      return { body: await response.json(), status: response.status }
    }
    expect((await confirm()).status).toBe(404)
    expect((await confirm('not-it')).status).toBe(404)
    const placed = await confirm(cart.secret)
    expect(placed.status).toBe(200)
    expect(placed.body.orderKey).toEqual(expect.any(String))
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
    expect((await resolveBuyer(payload, order))?.timeZone).toBe('Asia/Kolkata')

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
    expect(body.customerEmail).toBe(guestEmail)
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

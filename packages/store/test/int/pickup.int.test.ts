import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { messagingOptions } from '@pravahaone/payload-messaging/server'
import {
  allocateIncomingPayment,
  recordIncomingPayments,
  reportPayment,
  suggestAllocations,
  voidIncomingPayment,
  type IncomingPaymentRow,
} from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { quoteEndpoint } from '../../src/endpoints/quote'
import { cancelOrder } from '../../src/payments/hold'
import { STORE_ORDERS_TARGET } from '../../src/payments/inbox-target'
import { pickupAdapter } from '../../src/payments/pickup'
import { COUPON_HOLD_MS } from '../../src/server/quote'
import type { Order, Transaction } from '../../src/types'

/**
 * An order paid when it is collected, against a
 * real database: offered only for a pickup, recorded as due with no hold
 * and no jobs, handed over only once the payments staff record cover it,
 * settled ahead from the payments inbox, and cancelled with nothing to
 * give back.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const sinkDir = mkdtempSync(join(tmpdir(), 'store-pickup-'))
const adapter = pickupAdapter('USD')

type User = { email: string; id: string }
type Mail = { subject: string; text: string; to: string }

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
let location: { id: string }

const mails = (): Mail[] =>
  readdirSync(sinkDir)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))

const readOrder = (id: number | string) =>
  payload.findByID({
    collection: 'orders',
    depth: 0,
    id,
    overrideAccess: true,
  }) as Promise<Order>

/** Place an order the way the checkout does: initiate, then confirm. */
const place = async (
  customer: User,
  fulfillment: Record<string, unknown> = {
    method: 'pickup',
    pickupLocationId: String(location.id),
  },
) => {
  const cart = await payload.create({
    collection: 'carts',
    data: {
      customer: customer.id,
      items: [{ product: product.id, quantity: 1 }],
    } as never,
    overrideAccess: true,
  })
  const req = await createPayloadRequest({ user: customer as never, payload })
  req.data = { fulfillment }
  const opened = (await adapter.initiatePayment({
    data: { cart },
    req,
    transactionsSlug: 'transactions',
  } as never)) as unknown as { transactionID: string }
  const placed = (await adapter.confirmOrder({
    data: { transactionID: opened.transactionID },
    req,
  } as never)) as unknown as { orderID: string; transactionID: string }
  return {
    order: await readOrder(placed.orderID),
    transactionId: placed.transactionID,
  }
}

beforeAll(async () => {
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
      slug: `counter-${stamp}`,
      title: `Counter ${stamp}`,
      weight: 300,
    } as never,
    overrideAccess: true,
  })
  location = await payload.create({
    collection: 'locations',
    data: {
      active: true,
      name: `Counter ${stamp}`,
      offersPickup: true,
    } as never,
    overrideAccess: true,
  })
  await payload.updateGlobal({
    slug: 'payment-instructions' as never,
    data: {
      methods: [{ handle: 'shop@example.test', method: 'zelle' }],
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('an order paid when collected', () => {
  it('is offered for a pickup and for nothing else', async () => {
    const customer = await createUser(['member'])
    await payload.create({
      collection: 'carts',
      data: {
        customer: customer.id,
        items: [{ product: product.id, quantity: 1 }],
      } as never,
      overrideAccess: true,
    })
    const quote = async (fulfillment: unknown) => {
      const req = await createPayloadRequest({
        user: customer as never,
        payload,
      })
      req.data = { fulfillment }
      return ((await quoteEndpoint('USD').handler(req)) as Response).json()
    }
    expect(
      (
        await quote({
          method: 'pickup',
          pickupLocationId: String(location.id),
        })
      ).payAtPickup,
    ).toBe(true)
    expect((await quote({ method: 'ship', country: 'US' })).payAtPickup).toBe(
      false,
    )
    // Whatever a page sent, a shipment is not placed unpaid.
    const address = await payload.create({
      collection: 'addresses',
      data: {
        addressLine1: '1 State St',
        city: 'Springfield',
        country: 'US',
        customer: customer.id,
        firstName: 'Ada',
        lastName: 'Customer',
        postalCode: '60601',
        state: 'IL',
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ user: customer as never, payload })
    req.data = {
      contactPhone: '+13125550100',
      fulfillment: { method: 'ship', addressId: String(address.id) },
    }
    await expect(
      adapter.initiatePayment({
        data: { cart: { id: 'unused', items: [] } },
        req,
        transactionsSlug: 'transactions',
      } as never),
    ).rejects.toThrow(/Only an order you collect/)
  })

  it('is recorded as due, with no hold and no jobs, and both sides told how it is paid', async () => {
    const customer = await createUser(['member'])
    const before = mails().length
    const { order, transactionId } = await place(customer)

    expect(order.payment).toMatchObject({ status: 'due' })
    expect(order.fulfillmentMethod).toBe('pickup')
    expect(order.lines?.total).toBe(2000)
    const transaction = (await payload.findByID({
      collection: 'transactions',
      depth: 0,
      id: transactionId,
      overrideAccess: true,
    })) as Transaction
    expect(transaction).toMatchObject({
      amount: 2000,
      paymentMethod: 'pickup',
      status: 'pending',
    })
    const jobs = await payload.find({
      collection: 'payload-jobs',
      where: { 'input.orderId': { equals: String(order.id) } },
      overrideAccess: true,
    })
    expect(jobs.docs).toHaveLength(0)

    const sent = mails().slice(before)
    const toCustomer = sent.find((mail) => mail.to === customer.email)!
    expect(toCustomer.text).toContain('Nothing has been charged')
    expect(toCustomer.text).toContain('Send by Zelle to shop@example.test.')
    const toStaff = sent.find((mail) => mail.to === admin.email)!
    expect(toStaff.subject).toContain('to pay at pickup')

    // Placing it twice writes one order.
    const req = await createPayloadRequest({ user: customer as never, payload })
    const again = (await adapter.confirmOrder({
      data: { transactionID: transactionId },
      req,
    } as never)) as unknown as { orderID: string }
    expect(again.orderID).toBe(order.id)
    // Another customer's transaction is not theirs to place.
    const other = await createPayloadRequest({
      user: (await createUser(['member'])) as never,
      payload,
    })
    await expect(
      adapter.confirmOrder({
        data: { transactionID: transactionId },
        req: other,
      } as never),
    ).rejects.toThrow(/No payment was started/)
  })

  it('is not handed over on trust: the payment is recorded before it is collected', async () => {
    const customer = await createUser(['member'])
    const { order, transactionId } = await place(customer)
    const save = (data: Record<string, unknown>) =>
      payload.update({
        collection: 'orders',
        data: data as never,
        id: order.id,
        user: admin as never,
        overrideAccess: true,
      })

    await expect(
      save({ fulfillment: { status: 'collected' } }),
    ).rejects.toThrow(/not paid yet/)
    // Half now does not cover it.
    await save({ payment: { entries: [{ amount: 1000, method: 'cash' }] } })
    expect((await readOrder(order.id)).payment?.status).toBe('due')
    await expect(
      save({ fulfillment: { status: 'collected' } }),
    ).rejects.toThrow(/not paid yet/)
    // A check carries its number, here as everywhere.
    const partial = (await readOrder(order.id)).payment!.entries!
    await expect(
      save({
        payment: { entries: [...partial, { amount: 1000, method: 'check' }] },
      }),
    ).rejects.toThrow()

    // The rest and the handing over, in one save.
    const collected = await save({
      fulfillment: { status: 'collected' },
      payment: {
        entries: [
          ...partial,
          { amount: 1000, method: 'check', reference: '1042' },
        ],
      },
    })
    expect(collected.payment).toMatchObject({ method: 'check', status: 'paid' })
    expect(collected.payment?.paidAt).toBeTruthy()
    expect((await readOrder(order.id)).payment?.entries?.[0]).toMatchObject({
      enteredBy: admin.id,
      source: 'staff',
    })
    expect(collected.fulfillment?.status).toBe('collected')
    expect(
      (
        (await payload.findByID({
          collection: 'transactions',
          depth: 0,
          id: transactionId,
          overrideAccess: true,
        })) as Transaction
      ).status,
    ).toBe('succeeded')
  })

  it('keeps how it is paid to the store: a save cannot mark it paid', async () => {
    const customer = await createUser(['member'])
    const { order } = await place(customer)
    await expect(
      payload.update({
        collection: 'orders',
        data: {
          fulfillment: { status: 'collected' },
          payment: { method: 'cash', status: 'paid' },
        } as never,
        id: order.id,
        overrideAccess: false,
        user: admin as never,
      }),
    ).rejects.toThrow(/not paid yet/)
    await payload.update({
      collection: 'orders',
      data: { payment: { status: 'paid' } } as never,
      id: order.id,
      overrideAccess: false,
      user: admin as never,
    })
    expect((await readOrder(order.id)).payment?.status).toBe('due')
  })

  it('takes a payment sent ahead from the payments inbox', async () => {
    const customer = await createUser(['member'])
    const { order } = await place(customer)
    await payload.create({
      collection: 'payer-pairings' as never,
      data: {
        identity: `zelle:shopper ${stamp}`,
        label: `SHOPPER ${stamp}`,
        member: customer.id,
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ user: admin as never, payload })
    const { created } = await recordIncomingPayments({
      payload,
      req,
      rows: [
        {
          amount: 2000,
          currency: 'usd',
          key: `pickup-${stamp}`,
          method: 'zelle',
          payer: { name: `Shopper ${stamp}` },
          receivedAt: new Date().toISOString(),
          reference: '30761847296',
        },
      ],
      source: 'test',
    })
    const payment = (await payload.findByID({
      collection: 'incoming-payments' as never,
      depth: 0,
      id: created[0]!,
      overrideAccess: true,
    })) as unknown as IncomingPaymentRow
    const offer = await suggestAllocations({ payload, payment, req })
    expect(offer.candidates).toEqual([
      expect.objectContaining({
        amount: 2000,
        doc: String(order.id),
        kind: 'settle',
        owing: 2000,
        target: STORE_ORDERS_TARGET,
      }),
    ])
    await allocateIncomingPayment({
      id: payment.id,
      member: customer.id,
      parts: [
        {
          amount: 2000,
          doc: String(order.id),
          kind: 'settle',
          target: STORE_ORDERS_TARGET,
        },
      ],
      payload,
      req,
    })
    const paid = await readOrder(order.id)
    expect(paid.payment).toMatchObject({ method: 'zelle', status: 'paid' })
    expect(paid.payment?.entries?.[0]).toMatchObject({
      reference: '30761847296',
      source: 'inbox',
    })
    // Paid, it can be handed over.
    const collected = await payload.update({
      collection: 'orders',
      data: { fulfillment: { status: 'collected' } } as never,
      id: order.id,
      user: admin as never,
      overrideAccess: true,
    })
    expect(collected.fulfillment?.status).toBe('collected')

    // The bank voids the Zelle: it comes off the order, which owes again,
    // and staff are told to let the customer know.
    expect(
      await voidIncomingPayment({
        key: `pickup-${stamp}`,
        payload,
        req,
        source: 'test',
      }),
    ).toBe('raised')
    const voided = await readOrder(order.id)
    expect(voided.payment).toMatchObject({
      method: null,
      paidAt: null,
      status: 'due',
    })
    expect(voided.payment?.entries ?? []).toEqual([])
    for (const transaction of voided.transactions ?? []) {
      const id =
        typeof transaction === 'object' && transaction
          ? transaction.id
          : transaction
      const read = await payload.findByID({
        collection: 'transactions',
        depth: 0,
        id: id!,
        overrideAccess: true,
      })
      expect(read.status).toBe('pending')
    }
  })

  it('keeps both payments settled onto one order at the same moment', async () => {
    const customer = await createUser(['member'])
    const { order } = await place(customer)
    const settle = async (half: string) => {
      const req = await createPayloadRequest({ user: admin as never, payload })
      const { created } = await recordIncomingPayments({
        payload,
        req,
        rows: [
          {
            amount: 1000,
            currency: 'usd',
            key: `half-${half}-${stamp}`,
            method: 'zelle',
            payer: { name: `Halves ${stamp}` },
            receivedAt: new Date().toISOString(),
            reference: `half-${half}`,
          },
        ],
        source: 'test',
      })
      await allocateIncomingPayment({
        id: created[0]!,
        member: customer.id,
        parts: [
          {
            amount: 1000,
            doc: String(order.id),
            kind: 'settle',
            target: STORE_ORDERS_TARGET,
          },
        ],
        payload,
        req: await createPayloadRequest({ user: admin as never, payload }),
      })
    }
    await Promise.all([settle('one'), settle('two')])
    const paid = await readOrder(order.id)
    expect(
      (paid.payment?.entries ?? []).map((entry) => entry.reference).sort(),
    ).toEqual(['half-one', 'half-two'])
    expect(paid.payment?.status).toBe('paid')
  })

  it('⚠️ never offers an order to a payment in another currency', async () => {
    const customer = await createUser(['member'])
    await place(customer)
    const req = await createPayloadRequest({ user: admin as never, payload })
    const { created } = await recordIncomingPayments({
      payload,
      req,
      rows: [
        {
          amount: 2000,
          currency: 'eur',
          key: `pickup-eur-${stamp}`,
          method: 'zelle',
          receivedAt: new Date().toISOString(),
          reference: '30761847297',
        },
      ],
      source: 'test',
    })
    const payment = (await payload.findByID({
      collection: 'incoming-payments' as never,
      depth: 0,
      id: created[0]!,
      overrideAccess: true,
    })) as unknown as IncomingPaymentRow
    const offer = await suggestAllocations({ payload, payment, req })
    expect(
      offer.candidates.filter(
        (candidate) => candidate.target === STORE_ORDERS_TARGET,
      ),
    ).toEqual([])
  })

  it('shows a Zelle its customer reports sending ahead, and is paid when the statement has it', async () => {
    const customer = await createUser(['member'])
    const { order } = await place(customer)
    const reference = `CTI${stamp}`.slice(0, 12).padEnd(12, 'q')
    const report = await reportPayment({
      input: {
        amount: 2000,
        doc: String(order.id),
        method: 'zelle',
        reference,
        target: STORE_ORDERS_TARGET,
      },
      req: await createPayloadRequest({ user: customer as never, payload }),
    })
    // A claim, not money: the order still owes, and shows the report.
    expect((await readOrder(order.id)).payment).toMatchObject({
      report: report.id,
      status: 'due',
    })
    // Money said to be on its way is a person's to send back: the order is
    // not cancelled here while the report is open.
    await expect(
      cancelOrder({ order: await readOrder(order.id), payload }),
    ).rejects.toThrow(/no longer be cancelled/)
    expect((await readOrder(order.id)).status).toBe('processing')
    // A check is not among the ways this store takes.
    await expect(
      reportPayment({
        input: {
          amount: 2000,
          check: {
            accountLast4: '6789',
            number: '1234',
            routing: '021000021',
            writtenOn: new Date().toISOString().slice(0, 10),
          },
          doc: String(order.id),
          method: 'check',
          target: STORE_ORDERS_TARGET,
        },
        req: await createPayloadRequest({ user: customer as never, payload }),
      }),
    ).rejects.toMatchObject({
      data: { refusal: { key: 'payment.refusals.methodNotTaken' } },
    })

    const { applied } = await recordIncomingPayments({
      payload,
      req: await createPayloadRequest({ payload }),
      rows: [
        {
          amount: 2000,
          currency: 'usd',
          key: `reported-${stamp}`,
          method: 'zelle',
          payer: { name: 'JANE Q PUBLIC' },
          receivedAt: new Date().toISOString(),
          reference: reference.toLowerCase(),
        },
      ],
      settlesReports: true,
      source: 'test-statement',
    })
    expect(applied).toHaveLength(1)
    const paid = await readOrder(order.id)
    expect(paid.payment).toMatchObject({
      report: null,
      status: 'paid',
    })
    expect(paid.payment?.entries?.at(-1)).toMatchObject({
      amount: 2000,
      method: 'zelle',
      source: 'inbox',
    })
  })

  it('is cancelled with nothing to give back, unless money was already taken', async () => {
    const customer = await createUser(['member'])
    const unpaid = await place(customer)
    const before = mails().length
    expect(await cancelOrder({ order: unpaid.order, payload })).toBe('none')
    const cancelled = await readOrder(unpaid.order.id)
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.payment?.status).toBe('released')
    expect(
      mails()
        .slice(before)
        .find((mail) => mail.to === customer.email)!.text,
    ).toContain('nothing was charged')

    const part = await place(customer)
    await payload.update({
      collection: 'orders',
      data: {
        payment: { entries: [{ amount: 500, method: 'cash' }] },
      } as never,
      id: part.order.id,
      user: admin as never,
      overrideAccess: true,
    })
    await expect(
      cancelOrder({ order: await readOrder(part.order.id), payload }),
    ).rejects.toThrow(/can no longer be cancelled here/)
  })
})

/** Open a checkout with a coupon the way the checkout does, and stop short of placing it. */
const open = async (customer: User, coupon: string) => {
  const cart = await payload.create({
    collection: 'carts',
    data: {
      customer: customer.id,
      items: [{ product: product.id, quantity: 1 }],
    } as never,
    overrideAccess: true,
  })
  const req = await createPayloadRequest({ user: customer as never, payload })
  req.data = {
    coupon,
    fulfillment: { method: 'pickup', pickupLocationId: String(location.id) },
  }
  return (await adapter.initiatePayment({
    data: { cart },
    req,
    transactionsSlug: 'transactions',
  } as never)) as unknown as { transactionID: string }
}

describe('a coupon with a limit', () => {
  it('is held by the checkout that opens with it, until that checkout ends or is left past the hold', async () => {
    const coupon = (await payload.create({
      collection: 'coupons',
      data: {
        active: true,
        code: `ONCE-${stamp}`,
        kind: 'fixed',
        maxRedemptions: 1,
        value: 100,
      } as never,
      overrideAccess: true,
    })) as { code: string }
    const [first, second, third] = await Promise.all([
      createUser([]),
      createUser([]),
      createUser([]),
    ])

    const held = await open(first, coupon.code)
    await expect(open(second, coupon.code)).rejects.toThrow(
      /used as many times/,
    )

    // A checkout that ends gives its use back.
    await payload.update({
      collection: 'transactions',
      data: { status: 'cancelled' } as never,
      id: held.transactionID,
      overrideAccess: true,
    })
    const next = await open(second, coupon.code)

    // So does one left longer than the hold.
    await payload.db.updateOne({
      collection: 'transactions',
      data: {
        updatedAt: new Date(Date.now() - COUPON_HOLD_MS - 1000).toISOString(),
      },
      id: next.transactionID,
      returning: false,
    })
    await expect(open(third, coupon.code)).resolves.toHaveProperty(
      'transactionID',
    )
  })
})

describe('a coupon with a limit, redeemed', () => {
  it('counts an order once: its use is spent, not also held', async () => {
    const coupon = (await payload.create({
      collection: 'coupons',
      data: {
        active: true,
        code: `TWICE-${stamp}`,
        kind: 'fixed',
        maxRedemptions: 2,
        value: 100,
      } as never,
      overrideAccess: true,
    })) as { code: string; id: string }
    const [first, second] = await Promise.all([createUser([]), createUser([])])
    const opened = await open(first, coupon.code)
    const req = await createPayloadRequest({ user: first as never, payload })
    await adapter.confirmOrder({
      data: { transactionID: opened.transactionID },
      req,
    } as never)
    expect(
      (
        (await payload.findByID({
          collection: 'coupons',
          id: coupon.id,
          overrideAccess: true,
        })) as { redemptions?: number }
      ).redemptions,
    ).toBe(1)
    // The order's transaction stays pending while the order is due.
    await expect(open(second, coupon.code)).resolves.toHaveProperty(
      'transactionID',
    )
  })
})

describe('a cart that changes while its checkout opens', () => {
  it('records what was priced, not what the plugin read first', async () => {
    const customer = await createUser([])
    const cart = await payload.create({
      collection: 'carts',
      data: {
        customer: customer.id,
        items: [{ product: product.id, quantity: 1 }],
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ user: customer as never, payload })
    req.data = {
      fulfillment: { method: 'pickup', pickupLocationId: String(location.id) },
    }
    // The plugin's read, taken before a second tab set the quantity to one.
    const stale = { ...cart, items: [{ product: product.id, quantity: 3 }] }
    const opened = (await adapter.initiatePayment({
      data: { cart: stale },
      req,
      transactionsSlug: 'transactions',
    } as never)) as unknown as { transactionID: string }
    const transaction = (await payload.findByID({
      collection: 'transactions',
      depth: 0,
      id: opened.transactionID,
      overrideAccess: true,
    })) as { amount?: number; items?: { quantity?: number }[] }
    expect(transaction.amount).toBe(2000)
    expect(transaction.items?.map((item) => item.quantity)).toEqual([1])
  })
})

import Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getPaymentOptions } from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { recordOrder } from '../../src/payments/confirm'
import { storeStripe } from '../../src/payments/hold'
import type { Transaction } from '../../src/types'

/**
 * `applyRefundsAndDisputes` reads the payment from Stripe. Recording a paid
 * order asks it after the transaction that records the order, so a slow
 * Stripe holds no row: with Stripe's read waiting on a gate, a second paid
 * order of the same product, and as many paid orders as the pool has
 * connections plus one, still go through, and an unrelated read is timed
 * while they wait.
 */

let payload: Payload
const stamp = Date.now().toString(36)

let gated = false
let openGate: () => void = () => {}
let gate = Promise.resolve()
let reads = 0
let readsInsideTransaction = 0

const inTransaction = () =>
  Object.keys((payload.db as unknown as { sessions: object }).sessions).length >
  0

const fakeStripe = {
  paymentIntents: {
    retrieve: async (id: string) => {
      reads += 1
      if (inTransaction()) readsInsideTransaction += 1
      if (gated) await gate
      // A charge with nothing refunded and no dispute.
      return {
        id,
        latest_charge: {
          amount_refunded: 0,
          disputed: false,
          id: `ch_${id}`,
        },
        status: 'succeeded',
      }
    },
  },
} as unknown as Stripe

type Pool = {
  idleCount: number
  options: { max?: number }
  totalCount: number
}

let product: { id: string }

beforeAll(async () => {
  storeStripe.client = () => fakeStripe
  payload = await getPayload({ config })
  getPaymentOptions(payload).processors[0]!.client = () => fakeStripe
  product = (await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 2400,
      priceInUSDEnabled: true,
      slug: `paid-order-${stamp}`,
      title: `Paid order ${stamp}`,
      weight: 300,
    } as never,
    overrideAccess: true,
  })) as never
})

afterAll(async () => {
  openGate()
  await payload.db.destroy?.()
})

let made = 0
/** A pending card transaction for its own cart, ready to be recorded as paid. */
const makeTransaction = async () => {
  // Each order its own customer: no two share the account's row.
  const customer = (await payload.create({
    collection: 'users',
    data: {
      email: `paid-order-${stamp}-${crypto.randomUUID()}@example.test`,
      name: 'Paid Order Payer',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as { id: string }
  const cart = await payload.create({
    collection: 'carts',
    data: {
      customer: customer.id,
      items: [{ product: product.id, quantity: 1 }],
    } as never,
    overrideAccess: true,
  })
  return (await payload.create({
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
}

const recordPaid = async (transaction: Transaction) =>
  recordOrder({
    payment: {
      method: 'card',
      paidAt: new Date().toISOString(),
      status: 'paid',
    },
    paymentIntent: {
      amount: 2400,
      currency: 'usd',
      id: `pi_paid_order_${stamp}_${++made}`,
    },
    req: await createPayloadRequest({ payload }),
    transaction,
  })

const waitFor = async (check: () => boolean, ms: number) => {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return check()
}

describe('a Stripe read when a paid order is recorded', () => {
  it('does not ask Stripe inside the transaction when nothing was refunded', async () => {
    const transaction = await makeTransaction()
    reads = 0
    readsInsideTransaction = 0
    const order = await recordPaid(transaction)
    expect(order.payment?.status).toBe('paid')
    expect
      .soft(
        readsInsideTransaction,
        `Stripe reads inside the recording transaction for one paid order with nothing refunded (all reads: ${reads})`,
      )
      .toBe(0)
  })

  it('records a second paid order of the same product while Stripe is slow to answer the first', async () => {
    const transactions = [await makeTransaction(), await makeTransaction()]
    const requests = await Promise.all(
      transactions.map(() => createPayloadRequest({ payload })),
    )
    reads = 0
    readsInsideTransaction = 0
    gate = new Promise<void>((resolve) => {
      openGate = resolve
    })
    gated = true
    const settled: string[] = []
    let first: Promise<string> | undefined
    let second: Promise<string> | undefined
    let readsWhileWaiting = 0
    try {
      first = recordOrder({
        payment: {
          method: 'card',
          paidAt: new Date().toISOString(),
          status: 'paid',
        },
        paymentIntent: {
          amount: 2400,
          currency: 'usd',
          id: `pi_paid_order_${stamp}_${++made}`,
        },
        req: requests[0]!,
        transaction: transactions[0]!,
      }).then(
        (order) => {
          settled.push('first')
          return order.payment?.status ?? 'none'
        },
        (error: Error) => `failed: ${error.message}`,
      )
      // The first order is at Stripe, its transaction already committed.
      expect(
        await waitFor(() => reads >= 1, 30_000),
        'first order at Stripe',
      ).toBe(true)
      expect(readsInsideTransaction, 'read inside a transaction').toBe(0)
      second = recordOrder({
        payment: {
          method: 'card',
          paidAt: new Date().toISOString(),
          status: 'paid',
        },
        paymentIntent: {
          amount: 2400,
          currency: 'usd',
          id: `pi_paid_order_${stamp}_${++made}`,
        },
        req: requests[1]!,
        transaction: transactions[1]!,
      }).then(
        (order) => {
          settled.push('second')
          return order.payment?.status ?? 'none'
        },
        (error: Error) => `failed: ${error.message}`,
      )
      // Correct: the second order is recorded (it reaches its own read, or
      // ends) while Stripe is still slow for the first.
      await waitFor(() => reads >= 2 || settled.includes('second'), 3_000)
      readsWhileWaiting = reads
    } finally {
      gated = false
      openGate()
    }
    expect([await first, await second]).toEqual(['paid', 'paid'])
    expect
      .soft(
        readsWhileWaiting >= 2 || settled.indexOf('second') === 0,
        `a second paid order of the same product moved on within 3 s while Stripe was slow for the first (Stripe reads by then: ${readsWhileWaiting}; finished in order: ${settled.join(', ')})`,
      )
      .toBe(true)
  })
  // Run last: when it fails, the pool it leaves stuck stops every later test.
  it('records a burst of paid orders at once, as many as the pool has connections plus one, when Stripe answers at once', async () => {
    const transactions: Transaction[] = []
    for (let index = 0; index <= 10; index += 1) {
      transactions.push(await makeTransaction())
    }
    const pool = (payload.db as unknown as { pool: Pool }).pool
    const all = Promise.all(
      transactions.map((transaction) =>
        recordPaid(transaction).then(
          (order) => order.payment?.status ?? 'none',
          (error: Error) => `failed: ${error.message}`,
        ),
      ),
    )
    const done = await Promise.race([
      all,
      new Promise<string>((resolve) =>
        setTimeout(
          () =>
            resolve(
              `not done after 20 s; pool ${pool.totalCount} open, ${pool.idleCount} idle, ${(pool as unknown as { waitingCount: number }).waitingCount} waiting; Stripe reads ${reads}`,
            ),
          20_000,
        ),
      ),
    ])
    // The pool is not given back here: a later test in this file would wait.
    expect
      .soft(done, '11 paid orders recorded at once, Stripe answering at once')
      .toEqual(transactions.map(() => 'paid'))
  })
})

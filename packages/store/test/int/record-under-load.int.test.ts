import Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getPaymentOptions } from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { recordOrder } from '../../src/payments/confirm'
import { storeStripe } from '../../src/payments/hold'
import type { Transaction } from '../../src/types'

/**
 * A burst of paid orders, as many as the database pool has connections plus
 * one, recorded at once with Stripe answering at once: each order is
 * recorded on its own transaction's connection and takes no second one, so
 * the burst finishes rather than holding every connection while it waits
 * for another.
 */

let payload: Payload
const stamp = Date.now().toString(36)

let reads = 0

const fakeStripe = {
  paymentIntents: {
    retrieve: async (id: string) => {
      reads += 1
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
      slug: `record-load-${stamp}`,
      title: `Record load ${stamp}`,
      weight: 300,
    } as never,
    overrideAccess: true,
  })) as never
})

afterAll(async () => {
  await payload.db.destroy?.()
})

let made = 0
/** A pending card transaction for its own cart, ready to be recorded as paid. */
const makeTransaction = async () => {
  // Each order its own customer: no two share the account's row.
  const customer = (await payload.create({
    collection: 'users',
    data: {
      email: `record-load-${stamp}-${crypto.randomUUID()}@example.test`,
      name: 'Load Payer',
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
      id: `pi_record_load_${stamp}_${++made}`,
    },
    req: await createPayloadRequest({ payload }),
    transaction,
  })

describe('recording paid orders under load', () => {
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

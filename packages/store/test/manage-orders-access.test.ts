import { describe, expect, it } from 'vitest'

import type { Config, PayloadRequest } from 'payload'

import { resolveStoreOptions, storeOptionsStore } from '../src/options'
import { storeOrdersTarget } from '../src/payments/inbox-target'
import { refundOrderEndpoint } from '../src/payments/refund'

// Who works the orders from outside the orders collection: settling one from
// the payments inbox and refunding one from the admin panel.

const holdsOrders = ({ req }: { req: Pick<PayloadRequest, 'user'> }) =>
  Boolean((req.user as { orders?: boolean } | null)?.orders)

const config = { custom: {} } as unknown as Config
storeOptionsStore.remember(
  config,
  resolveStoreOptions({
    access: {
      manageInventory: () => false,
      manageOrders: holdsOrders,
      manageProducts: () => false,
      manageStoreSettings: () => false,
    },
    notify: { orders: () => [] },
  }),
)

const request = (user: null | { id: number; orders?: boolean }) =>
  ({ payload: { config }, routeParams: {}, user }) as unknown as PayloadRequest

const clerk = request({ id: 7, orders: true })
const customer = request({ id: 3 })

describe('working the orders outside their collection', () => {
  it('lets whoever manages orders settle one from the payments inbox', () => {
    expect(storeOrdersTarget.allowed(clerk)).toBe(true)
    expect(storeOrdersTarget.allowed(customer)).toBe(false)
    expect(storeOrdersTarget.allowed(request(null))).toBe(false)
  })

  it('refuses a refund to anyone who does not manage orders', async () => {
    for (const req of [request(null), customer]) {
      await expect(refundOrderEndpoint.handler(req)).rejects.toMatchObject({
        message: 'Only staff who manage orders may refund one.',
        status: 403,
      })
    }
    // Past the check, the next question is which order.
    await expect(refundOrderEndpoint.handler(clerk)).rejects.toMatchObject({
      message: 'Which order?',
      status: 400,
    })
  })
})

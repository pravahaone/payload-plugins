import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { isCustomerFieldLevel } from '../src/access/is-customer'
import { resolveStoreOptions, storeOptionsStore } from '../src/options'

// The plugin's addresses collection calls this to decide whether a new
// address is the requesting person's own: wrong, and a customer's address
// never gains an owner, or one typed in for someone else lands on whoever
// typed it. The predicate alone is exercised here, over a site whose
// administrator and superuser keep the store's rules; the plugin's wiring
// is the int test's.

const KEEPERS = ['store:administrator', 'superuser']
const userWith = (role: string) => ({ grants: [{ role }] })
const no = () => false

const config = { custom: {} } as unknown as Config
storeOptionsStore.remember(
  config,
  resolveStoreOptions({
    access: {
      manageProducts: no,
      manageInventory: no,
      manageStoreSettings: ({ req }) =>
        (
          (req.user as { grants?: { role: string }[] } | null)?.grants ?? []
        ).some(({ role }) => KEEPERS.includes(role)),
      manageOrders: no,
    },
    notify: { orders: () => [] },
  }),
)

const asked = (user: unknown, data: Record<string, unknown> = {}) =>
  ({ data, req: { payload: { config }, user } }) as unknown as Parameters<
    typeof isCustomerFieldLevel
  >[0]

describe('isCustomerFieldLevel', () => {
  it('is false for an anonymous request', () => {
    expect(isCustomerFieldLevel(asked(null))).toBe(false)
  })

  it('is true for a member, with grants or none, whatever customer they name', () => {
    expect(isCustomerFieldLevel(asked({ grants: [] }))).toBe(true)
    expect(isCustomerFieldLevel(asked({}))).toBe(true)
    expect(isCustomerFieldLevel(asked({}, { customer: 'someone-else' }))).toBe(
      true,
    )
  })

  it('is true for staff when they shop: every role short of keeping the store’s rules', () => {
    for (const role of [
      'content:author',
      'store:fulfillment',
      'store:merchandiser',
    ]) {
      expect(
        isCustomerFieldLevel(asked(userWith(role), { customer: 'x' })),
        role,
      ).toBe(true)
    }
  })

  it('lets whoever keeps the store’s rules say whose address it is, and takes their own for theirs', () => {
    for (const role of KEEPERS) {
      expect(
        isCustomerFieldLevel(asked(userWith(role), { customer: 'x' })),
        role,
      ).toBe(false)
      // Shopping themselves: nobody named, so it is theirs.
      expect(isCustomerFieldLevel(asked(userWith(role))), role).toBe(true)
    }
  })
})

import { describe, expect, it } from 'vitest'

import {
  assertPermissionsGiven,
  assertRecipientsGiven,
} from '../src/payload/assert-permissions-given'

describe('assertPermissionsGiven()', () => {
  const PERMISSIONS = {
    manageOrders: 'shop.orders',
    manageInventory: 'shop.stock',
  }

  it('refuses an access without a function answering at once for each permission, naming them', () => {
    expect(() =>
      assertPermissionsGiven('shop', PERMISSIONS, { manageOrders: () => true }),
    ).toThrow(
      'shop: `access` needs a permission, answered at once, for `manageInventory`.',
    )
    expect(() =>
      assertPermissionsGiven('shop', PERMISSIONS, {
        manageOrders: () => true,
        manageInventory: async () => false,
      }),
    ).toThrow('for `manageInventory`.')
    expect(() =>
      assertPermissionsGiven('shop', PERMISSIONS, undefined),
    ).toThrow('`manageOrders`, `manageInventory`')
    expect(() =>
      assertPermissionsGiven('shop', PERMISSIONS, {
        manageOrders: () => true,
        manageInventory: () => false,
      }),
    ).not.toThrow()
  })
})

describe('assertRecipientsGiven()', () => {
  it('refuses a notify without a function for each kind, naming them', () => {
    expect(() =>
      assertRecipientsGiven('inn', ['stays', 'rooms'], { stays: () => [] }),
    ).toThrow('inn: `notify` needs who is told of `rooms`.')
    expect(() => assertRecipientsGiven('inn', ['stays'], undefined)).toThrow(
      '`stays`',
    )
    expect(() =>
      assertRecipientsGiven('inn', ['stays'], { stays: () => [] }),
    ).not.toThrow()
  })
})

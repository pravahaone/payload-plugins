import { describe, expect, it } from 'vitest'

import {
  requirePermissions,
  requireRecipients,
} from '../src/payload/require-permissions'

describe('requirePermissions()', () => {
  const PERMISSIONS = {
    manageOrders: 'shop.orders',
    manageInventory: 'shop.stock',
  }

  it('refuses an access without a function answering at once for each permission, naming them', () => {
    expect(() =>
      requirePermissions('shop', PERMISSIONS, { manageOrders: () => true }),
    ).toThrow(
      'shop: `access` needs a permission, answered at once, for `manageInventory`.',
    )
    expect(() =>
      requirePermissions('shop', PERMISSIONS, {
        manageOrders: () => true,
        manageInventory: async () => false,
      }),
    ).toThrow('for `manageInventory`.')
    expect(() => requirePermissions('shop', PERMISSIONS, undefined)).toThrow(
      '`manageOrders`, `manageInventory`',
    )
    expect(() =>
      requirePermissions('shop', PERMISSIONS, {
        manageOrders: () => true,
        manageInventory: () => false,
      }),
    ).not.toThrow()
  })
})

describe('requireRecipients()', () => {
  it('refuses a notify without a function for each kind, naming them', () => {
    expect(() =>
      requireRecipients('inn', ['stays', 'rooms'], { stays: () => [] }),
    ).toThrow('inn: `notify` needs who is told of `rooms`.')
    expect(() => requireRecipients('inn', ['stays'], undefined)).toThrow(
      '`stays`',
    )
    expect(() =>
      requireRecipients('inn', ['stays'], { stays: () => [] }),
    ).not.toThrow()
  })
})

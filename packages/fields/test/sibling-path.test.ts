import { describe, expect, it } from 'vitest'

import { siblingPath } from '../src/client/address/sibling-path'

describe('a sibling’s path', () => {
  it('is beside the field in a row, in a group, and at the top of the form', () => {
    expect(siblingPath('addresses.0.addressSearch', 'city')).toBe(
      'addresses.0.city',
    )
    expect(siblingPath('address.addressSearch', 'city')).toBe('address.city')
    expect(siblingPath('addressSearch', 'city')).toBe('city')
  })
})

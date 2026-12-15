import { describe, expect, it } from 'vitest'

import { buildSiblingPath } from '../src/client/address/build-sibling-path'

describe('a sibling’s path', () => {
  it('is beside the field in a row, in a group, and at the top of the form', () => {
    expect(buildSiblingPath('addresses.0.addressSearch', 'locality')).toBe(
      'addresses.0.locality',
    )
    expect(buildSiblingPath('address.addressSearch', 'locality')).toBe(
      'address.locality',
    )
    expect(buildSiblingPath('addressSearch', 'locality')).toBe('locality')
  })
})

import { describe, expect, it } from 'vitest'

import { getLetterDonor } from '../src/lib'

describe('the donor a letter names', () => {
  it('is the account’s name and its primary address, else its first', () => {
    const first = { locality: 'Springfield', isPrimary: false }
    const primary = { locality: 'Shelbyville', isPrimary: true }
    expect(
      getLetterDonor({ addresses: [first, primary], name: 'Jane Doe' }),
    ).toEqual({ address: primary, name: 'Jane Doe' })
    expect(getLetterDonor({ addresses: [first] })).toEqual({
      address: first,
      name: null,
    })
  })

  it('has no name or address for an account without them', () => {
    expect(getLetterDonor({ addresses: null, name: '' })).toEqual({
      address: null,
      name: null,
    })
    expect(getLetterDonor(null)).toEqual({ address: null, name: null })
  })
})

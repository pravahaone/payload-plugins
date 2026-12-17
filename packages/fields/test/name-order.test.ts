import { describe, expect, it } from 'vitest'

import { formatFullName } from '../src/name'

describe('a full name built from its parts', () => {
  it('puts the family name first where the name is written family first', () => {
    // Control: a Western name, given then family.
    expect(formatFullName({ familyName: 'Smith', givenName: 'Jane' })).toBe(
      'Jane Smith',
    )
    // 山田 (family) 太郎 (given): Japanese, Chinese and Korean names are
    // written family first. The profile plugin's set-name-from-parts hook
    // stores this as the member's `name`, shown on the account and in mail.
    expect(formatFullName({ familyName: '山田', givenName: '太郎' })).toMatch(
      /^山田\s?太郎$/,
    )
    expect(formatFullName({ familyName: '김', givenName: '민준' })).toMatch(
      /^김\s?민준$/,
    )
  })
})

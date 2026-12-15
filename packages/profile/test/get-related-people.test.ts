import { describe, expect, it } from 'vitest'

import { getDisplayName } from '../src/account/get-related-people'
import { isMemberRelationshipType } from '../src/lib/relationship-types'

describe('a related person', () => {
  it('reads by name, else by a masked address', () => {
    expect(getDisplayName({ email: 'ana@example.test', name: ' Ana ' })).toBe(
      'Ana',
    )
    expect(getDisplayName({ email: 'ana@example.test', name: '' })).toBe(
      'a•••@example.test',
    )
  })

  it('is of a member’s type only for the five family types', () => {
    expect(isMemberRelationshipType('children')).toBe(true)
    for (const staffs of ['colleague', 'knows', 'handles-affairs', 'x']) {
      expect(isMemberRelationshipType(staffs)).toBe(false)
    }
  })
})

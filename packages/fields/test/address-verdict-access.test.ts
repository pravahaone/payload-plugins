import { describe, expect, it } from 'vitest'

import { googleAddressValidation } from '../src/address'

describe('the address verdict columns', () => {
  it('are written by staff on another record, never by the account on its own', () => {
    for (const column of googleAddressValidation({}).columns) {
      const { update } = (
        column as { access: { update: (args: unknown) => boolean } }
      ).access
      const asked = (userId: string | undefined, id: string) =>
        update({ id, req: { user: userId ? { id: userId } : null } })
      expect(asked('staff-1', 'member-1')).toBe(true)
      expect(asked('member-1', 'member-1')).toBe(false)
      expect(asked(undefined, 'member-1')).toBe(false)
    }
  })
})

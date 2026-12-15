import { describe, expect, it } from 'vitest'

import {
  requirePermissionAnswer,
  createPermissionChecks,
} from '../src/payload/permissions'

type Name = 'manageThings' | 'readThings'

const checks = (access: Record<Name, () => unknown>) =>
  createPermissionChecks<Name>('things', () => access as never)

const req = { payload: {}, user: { id: 1 } } as never

describe("a module's permission checks", () => {
  it('hold when any named permission answers yes', () => {
    const { can, canFieldLevel, hasAnyPermission } = checks({
      manageThings: () => false,
      readThings: () => true,
    })
    expect(hasAnyPermission(req, 'manageThings')).toBe(false)
    expect(hasAnyPermission(req, 'manageThings', 'readThings')).toBe(true)
    expect(can('readThings')({ req } as never)).toBe(true)
    expect(canFieldLevel('manageThings')({ req } as never)).toBe(false)
  })

  it('refuse an answer that is not true or false, naming the module and the permission', () => {
    const { hasAnyPermission } = checks({
      manageThings: () => Promise.resolve(true),
      readThings: () => ({ id: { equals: 1 } }),
    })
    expect(() => hasAnyPermission(req, 'manageThings')).toThrow(
      'things: `manageThings` must answer true or false at once, not a promise.',
    )
    expect(() => hasAnyPermission(req, 'readThings')).toThrow(
      'things: `readThings` must answer true or false at once, not object.',
    )
    expect(() => requirePermissionAnswer('access', '`x`', 'yes')).toThrow(
      'access: `x` must answer true or false at once, not string.',
    )
  })
})

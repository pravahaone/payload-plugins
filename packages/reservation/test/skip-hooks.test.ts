import { describe, expect, it } from 'vitest'

import {
  buildSkipHooksContext,
  shouldSkipHooks,
} from '../src/server/skip-hooks'

describe('buildSkipHooksContext', () => {
  it('passes a registration by its own hooks and never sets the stays plugin’s flag', () => {
    expect(buildSkipHooksContext('registrations')).toEqual({
      skipRegistrationHooks: true,
    })
    expect(
      shouldSkipHooks(buildSkipHooksContext('registrations'), 'reservations'),
    ).toBe(false)
  })

  it('passes a stay by the stays plugin’s flag, which a registration’s hooks do not read', () => {
    expect(buildSkipHooksContext('reservations')).toEqual({
      skipReservationHooks: true,
    })
    expect(
      shouldSkipHooks(buildSkipHooksContext('reservations'), 'registrations'),
    ).toBe(false)
    expect(
      shouldSkipHooks(buildSkipHooksContext('reservations'), 'reservations'),
    ).toBe(true)
    expect(shouldSkipHooks(undefined, 'registrations')).toBe(false)
  })
})

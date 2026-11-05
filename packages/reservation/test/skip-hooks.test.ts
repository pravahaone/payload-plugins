import { describe, expect, it } from 'vitest'

import { skippingHooksOf, skipsHooks } from '../src/server/skip-hooks'

describe('skippingHooksOf', () => {
  it('passes a registration by its own hooks and never sets the stays plugin’s flag', () => {
    expect(skippingHooksOf('registrations')).toEqual({
      skipRegistrationHooks: true,
    })
    expect(skipsHooks(skippingHooksOf('registrations'), 'reservations')).toBe(
      false,
    )
  })

  it('passes a stay by the stays plugin’s flag, which a registration’s hooks do not read', () => {
    expect(skippingHooksOf('reservations')).toEqual({
      skipReservationHooks: true,
    })
    expect(skipsHooks(skippingHooksOf('reservations'), 'registrations')).toBe(
      false,
    )
    expect(skipsHooks(skippingHooksOf('reservations'), 'reservations')).toBe(
      true,
    )
    expect(skipsHooks(undefined, 'registrations')).toBe(false)
  })
})

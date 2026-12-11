import { describe, expect, it } from 'vitest'

import { paymentStatusOf } from '../src/hooks/derive-payment-status'
import {
  acceptedGift,
  awaitsVouch,
  nightsBetween,
  PricingError,
  quote,
  stayValue,
  unitMultiplier,
} from '../src/lib/pricing'

describe('quote', () => {
  it('is zero for a free price and multiplies a fixed one by its unit', () => {
    expect(quote({ mode: 'free' }, { guestCount: 3 })).toBe(0)
    expect(quote(null, { guestCount: 3 })).toBe(0)
    const fixed = { amount: 2500, mode: 'fixed' as const }
    expect(quote({ ...fixed, unit: 'per-person' }, { guestCount: 3 })).toBe(
      7500,
    )
    expect(quote({ ...fixed, unit: 'per-party' }, { guestCount: 3 })).toBe(2500)
    expect(
      quote(
        { ...fixed, unit: 'per-person-per-night' },
        { guestCount: 2, nights: 3 },
      ),
    ).toBe(15000)
    expect(
      quote(
        { ...fixed, unit: 'per-party-per-night' },
        { guestCount: 2, nights: 3 },
      ),
    ).toBe(7500)
  })

  it('takes a gift only where the price invites one and is paid now', () => {
    const invited = {
      amount: 1000,
      invitesGift: true,
      mode: 'fixed' as const,
      settlement: 'now' as const,
    }
    const on = { amountAgreed: 3000, gifts: true, pricing: invited }
    expect(acceptedGift(1500, on)).toBe(1500)
    // No gift, a part of a cent, a negative, or not a number: none.
    for (const raw of [0, 12.5, -100, '1500', null, undefined]) {
      expect(acceptedGift(raw, on)).toBe(0)
    }
    // A site that records no gifts, a price that does not invite one,
    // one settled on arrival, and a free booking: none.
    expect(acceptedGift(1500, { ...on, gifts: false })).toBe(0)
    expect(
      acceptedGift(1500, {
        ...on,
        pricing: { ...invited, invitesGift: false },
      }),
    ).toBe(0)
    expect(
      acceptedGift(1500, {
        ...on,
        pricing: { ...invited, settlement: 'on-arrival' },
      }),
    ).toBe(0)
    expect(acceptedGift(1500, { ...on, amountAgreed: 0 })).toBe(0)
    // More than one payment may carry: none.
    expect(acceptedGift(99_999_000, on)).toBe(0)
  })

  it('refuses a chosen amount or a gift in ISK that is not a whole number of krónur', () => {
    // Stripe counts ISK in hundredths but refuses any that are not 00.
    const sliding = {
      currency: 'isk',
      invitesGift: true,
      minimum: 100000,
      mode: 'sliding' as const,
      settlement: 'now' as const,
      unit: 'per-party' as const,
    }
    expect(quote(sliding, { chosen: 150000, guestCount: 1 })).toBe(150000)
    expect(() => quote(sliding, { chosen: 150050, guestCount: 1 })).toThrow(
      expect.objectContaining({ problem: 'wholeUnits' }),
    )
    expect(() =>
      quote(
        { ...sliding, mode: 'donation' },
        { chosen: 150050, guestCount: 1 },
      ),
    ).toThrow(expect.objectContaining({ problem: 'wholeUnits' }))
    const on = { amountAgreed: 150000, gifts: true, pricing: sliding }
    expect(acceptedGift(50000, on)).toBe(50000)
    expect(acceptedGift(50050, on)).toBe(0)
    expect(
      quote({ ...sliding, currency: 'usd' }, { chosen: 150050, guestCount: 1 }),
    ).toBe(150050)
  })

  it('multiplies a price per session by the sessions a registration holds', () => {
    const fixed = { amount: 1000, mode: 'fixed' as const }
    // Two people at two of an event's sessions.
    expect(
      quote(
        { ...fixed, unit: 'per-person-per-session' },
        { guestCount: 2, sessions: 2 },
      ),
    ).toBe(4000)
    expect(
      quote(
        { ...fixed, unit: 'per-party-per-session' },
        { guestCount: 2, sessions: 3 },
      ),
    ).toBe(3000)
    // A registration holds at least one session; nights play no part.
    expect(
      unitMultiplier('per-person-per-session', {
        guestCount: 3,
        nights: 4,
        sessions: 0,
      }),
    ).toBe(3)
    expect(
      unitMultiplier('per-person-per-night', {
        guestCount: 3,
        nights: 2,
        sessions: 5,
      }),
    ).toBe(6)
    // An open price per session is chosen per person per session.
    expect(
      quote(
        {
          minimum: 1000,
          mode: 'sliding' as const,
          unit: 'per-person-per-session',
        },
        { chosen: 1500, guestCount: 2, sessions: 2 },
      ),
    ).toBe(6000)
  })

  it('holds a sliding scale between its bounds and a donation above its floor', () => {
    const sliding = {
      maximum: 5000,
      minimum: 1000,
      mode: 'sliding' as const,
      unit: 'per-person' as const,
    }
    expect(quote(sliding, { chosen: 2000, guestCount: 2 })).toBe(4000)
    expect(() => quote(sliding, { chosen: 500, guestCount: 1 })).toThrow(
      /at least 1000/,
    )
    expect(() => quote(sliding, { chosen: 6000, guestCount: 1 })).toThrow(
      /at most 5000/,
    )
    expect(() => quote(sliding, { guestCount: 1 })).toThrow(/Choose an amount/)

    const donation = {
      amount: 1000,
      mode: 'donation' as const,
      unit: 'per-party' as const,
    }
    expect(quote(donation, { chosen: 0, guestCount: 4 })).toBe(0)
    expect(
      quote({ ...donation, minimum: 500 }, { chosen: 700, guestCount: 4 }),
    ).toBe(700)
    expect(() =>
      quote({ ...donation, minimum: 500 }, { chosen: 100, guestCount: 1 }),
    ).toThrow(/at least 500/)
    expect(() => quote({ mode: 'fixed' }, { guestCount: 1 })).toThrow(
      /no amount/,
    )
  })

  it('names what is wrong with a choice, and the bound it missed', () => {
    const sliding = {
      maximum: 5000,
      minimum: 1000,
      mode: 'sliding' as const,
      unit: 'per-party' as const,
    }
    const problemOf = (chosen?: number, pricing: object = sliding) => {
      try {
        quote(pricing as never, { chosen, guestCount: 1 })
      } catch (error) {
        if (error instanceof PricingError) {
          return { amount: error.amount, problem: error.problem }
        }
      }
      return null
    }

    expect(problemOf(500)).toEqual({ amount: 1000, problem: 'belowMinimum' })
    expect(problemOf(6000)).toEqual({ amount: 5000, problem: 'aboveMaximum' })
    expect(problemOf()).toEqual({ amount: undefined, problem: 'amountNeeded' })
    expect(problemOf(100, { mode: 'fixed' })).toEqual({
      amount: undefined,
      problem: 'notSet',
    })
    expect(problemOf(100, { mode: 'inherit' })).toEqual({
      amount: undefined,
      problem: 'notSet',
    })
  })

  it("holds a chosen amount paid now to Stripe's least charge, but nothing stays nothing", () => {
    const yen = (settlement: 'now' | 'on-arrival') => ({
      currency: 'jpy',
      mode: 'donation' as const,
      settlement,
      unit: 'per-person' as const,
    })
    expect(() => quote(yen('now'), { chosen: 20, guestCount: 2 })).toThrow(
      /at least 25/,
    )
    expect(quote(yen('now'), { chosen: 25, guestCount: 2 })).toBe(50)
    expect(quote(yen('now'), { chosen: 0, guestCount: 2 })).toBe(0)
    expect(quote(yen('on-arrival'), { chosen: 20, guestCount: 2 })).toBe(40)
  })

  it('counts nights and units, never below one', () => {
    expect(nightsBetween('2026-10-01T00:00:00Z', '2026-10-04T00:00:00Z')).toBe(
      3,
    )
    expect(nightsBetween('2026-10-01T00:00:00Z', '2026-10-01T06:00:00Z')).toBe(
      1,
    )
    expect(unitMultiplier('per-person', { guestCount: 0, nights: 0 })).toBe(1)
    expect(unitMultiplier(undefined, { guestCount: 5, nights: 5 })).toBe(1)
  })
})

describe('paymentStatusOf', () => {
  it('reads the amounts', () => {
    expect(paymentStatusOf(null)).toBe('none')
    expect(paymentStatusOf({ amountAgreed: 0 })).toBe('none')
    expect(paymentStatusOf({ amountAgreed: 0, amountPaid: 1800 })).toBe('paid')
    expect(paymentStatusOf({ amountAgreed: 100, amountPaid: 0 })).toBe('due')
    expect(paymentStatusOf({ amountAgreed: 100, amountPaid: 100 })).toBe('paid')
    expect(paymentStatusOf({ amountAgreed: 100, amountPaid: 150 })).toBe('paid')
  })
})

describe('awaitsVouch', () => {
  const asks = { requiresStaffConfirmation: true }
  const owing = { amountAgreed: 2500, amountPaid: 0, settlement: 'on-arrival' }

  it('waits where the price asks, the booking is settled on arrival, and something is owing', () => {
    expect(awaitsVouch(asks, owing)).toBe(true)
    expect(awaitsVouch(asks, { ...owing, amountPaid: 1000 })).toBe(true)
  })

  it('does not wait once paid, when nothing is charged, on another settlement, or unasked', () => {
    expect(awaitsVouch(asks, { ...owing, amountPaid: 2500 })).toBe(false)
    expect(awaitsVouch(asks, { ...owing, amountAgreed: 0 })).toBe(false)
    expect(awaitsVouch(asks, { ...owing, settlement: 'now' })).toBe(false)
    expect(awaitsVouch(asks, { ...owing, settlement: null })).toBe(false)
    expect(awaitsVouch({ requiresStaffConfirmation: false }, owing)).toBe(false)
    expect(awaitsVouch(null, owing)).toBe(false)
  })
})

describe('the value of a stay', () => {
  it('is the value of a night over the nights, per person when the price is', () => {
    const nights = { guestCount: 3, nights: 2 }
    expect(stayValue(4000, 'per-party-per-night', nights)).toBe(8000)
    expect(stayValue(4000, 'per-person-per-night', nights)).toBe(24000)
    expect(stayValue(4000, null, nights)).toBe(8000)
    expect(stayValue(null, 'per-party-per-night', nights)).toBeNull()
    expect(stayValue(0, 'per-party-per-night', nights)).toBeNull()
  })
})

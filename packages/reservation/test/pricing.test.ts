import { describe, expect, it } from 'vitest'

import { getPaymentStatus } from '../src/hooks/set-payment-status'
import {
  getAcceptedDonationAmount,
  isAwaitingVouch,
  countNights,
  PricingError,
  quoteBooking,
  getStayValue,
  getUnitMultiplier,
} from '../src/lib/pricing'

describe('quote', () => {
  it('is zero for a free price and multiplies a fixed one by its unit', () => {
    expect(quoteBooking({ mode: 'free' }, { guestCount: 3 })).toBe(0)
    expect(quoteBooking(null, { guestCount: 3 })).toBe(0)
    const fixed = { amount: 2500, mode: 'fixed' as const }
    expect(
      quoteBooking({ ...fixed, unit: 'per-person' }, { guestCount: 3 }),
    ).toBe(7500)
    expect(
      quoteBooking({ ...fixed, unit: 'per-party' }, { guestCount: 3 }),
    ).toBe(2500)
    expect(
      quoteBooking(
        { ...fixed, unit: 'per-person-per-night' },
        { guestCount: 2, nights: 3 },
      ),
    ).toBe(15000)
    expect(
      quoteBooking(
        { ...fixed, unit: 'per-party-per-night' },
        { guestCount: 2, nights: 3 },
      ),
    ).toBe(7500)
  })

  it('takes a donation only where the price invites one and is paid now', () => {
    const invited = {
      amount: 1000,
      invitesDonation: true,
      mode: 'fixed' as const,
      settlement: 'now' as const,
    }
    const on = {
      amountAgreed: 3000,
      donationsWithBookings: true,
      pricing: invited,
    }
    expect(getAcceptedDonationAmount(1500, on)).toBe(1500)
    // No donation, a part of a cent, a negative, or not a number: none.
    for (const raw of [0, 12.5, -100, '1500', null, undefined]) {
      expect(getAcceptedDonationAmount(raw, on)).toBe(0)
    }
    // A site that records no donations, a price that does not invite one,
    // one settled on arrival, and a free booking: none.
    expect(
      getAcceptedDonationAmount(1500, { ...on, donationsWithBookings: false }),
    ).toBe(0)
    expect(
      getAcceptedDonationAmount(1500, {
        ...on,
        pricing: { ...invited, invitesDonation: false },
      }),
    ).toBe(0)
    expect(
      getAcceptedDonationAmount(1500, {
        ...on,
        pricing: { ...invited, settlement: 'on-arrival' },
      }),
    ).toBe(0)
    expect(getAcceptedDonationAmount(1500, { ...on, amountAgreed: 0 })).toBe(0)
    // More than one payment may carry: none.
    expect(getAcceptedDonationAmount(99_999_000, on)).toBe(0)
  })

  it('refuses a chosen amount or a donation in ISK that is not a whole number of krónur', () => {
    // Stripe counts ISK in hundredths but refuses any that are not 00.
    const sliding = {
      currency: 'isk',
      invitesDonation: true,
      minimum: 100000,
      mode: 'sliding' as const,
      settlement: 'now' as const,
      unit: 'per-party' as const,
    }
    expect(quoteBooking(sliding, { chosen: 150000, guestCount: 1 })).toBe(
      150000,
    )
    expect(() =>
      quoteBooking(sliding, { chosen: 150050, guestCount: 1 }),
    ).toThrow(expect.objectContaining({ problem: 'wholeUnits' }))
    expect(() =>
      quoteBooking(
        { ...sliding, mode: 'suggested' },
        { chosen: 150050, guestCount: 1 },
      ),
    ).toThrow(expect.objectContaining({ problem: 'wholeUnits' }))
    const on = {
      amountAgreed: 150000,
      donationsWithBookings: true,
      pricing: sliding,
    }
    expect(getAcceptedDonationAmount(50000, on)).toBe(50000)
    expect(getAcceptedDonationAmount(50050, on)).toBe(0)
    expect(
      quoteBooking(
        { ...sliding, currency: 'usd' },
        { chosen: 150050, guestCount: 1 },
      ),
    ).toBe(150050)
  })

  it('multiplies a price per session by the sessions a registration holds', () => {
    const fixed = { amount: 1000, mode: 'fixed' as const }
    // Two people at two of an event's sessions.
    expect(
      quoteBooking(
        { ...fixed, unit: 'per-person-per-session' },
        { guestCount: 2, sessions: 2 },
      ),
    ).toBe(4000)
    expect(
      quoteBooking(
        { ...fixed, unit: 'per-party-per-session' },
        { guestCount: 2, sessions: 3 },
      ),
    ).toBe(3000)
    // A registration holds at least one session; nights play no part.
    expect(
      getUnitMultiplier('per-person-per-session', {
        guestCount: 3,
        nights: 4,
        sessions: 0,
      }),
    ).toBe(3)
    expect(
      getUnitMultiplier('per-person-per-night', {
        guestCount: 3,
        nights: 2,
        sessions: 5,
      }),
    ).toBe(6)
    // An open price per session is chosen per person per session.
    expect(
      quoteBooking(
        {
          minimum: 1000,
          mode: 'sliding' as const,
          unit: 'per-person-per-session',
        },
        { chosen: 1500, guestCount: 2, sessions: 2 },
      ),
    ).toBe(6000)
  })

  it('holds a sliding scale between its bounds and a suggested amount above its minimum', () => {
    const sliding = {
      maximum: 5000,
      minimum: 1000,
      mode: 'sliding' as const,
      unit: 'per-person' as const,
    }
    expect(quoteBooking(sliding, { chosen: 2000, guestCount: 2 })).toBe(4000)
    expect(() => quoteBooking(sliding, { chosen: 500, guestCount: 1 })).toThrow(
      /at least 1000/,
    )
    expect(() =>
      quoteBooking(sliding, { chosen: 6000, guestCount: 1 }),
    ).toThrow(/at most 5000/)
    expect(() => quoteBooking(sliding, { guestCount: 1 })).toThrow(
      /Choose an amount/,
    )

    const suggested = {
      amount: 1000,
      mode: 'suggested' as const,
      unit: 'per-party' as const,
    }
    expect(quoteBooking(suggested, { chosen: 0, guestCount: 4 })).toBe(0)
    expect(
      quoteBooking(
        { ...suggested, minimum: 500 },
        { chosen: 700, guestCount: 4 },
      ),
    ).toBe(700)
    expect(() =>
      quoteBooking(
        { ...suggested, minimum: 500 },
        { chosen: 100, guestCount: 1 },
      ),
    ).toThrow(/at least 500/)
    expect(() => quoteBooking({ mode: 'fixed' }, { guestCount: 1 })).toThrow(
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
    const getProblem = (chosen?: number, pricing: object = sliding) => {
      try {
        quoteBooking(pricing as never, { chosen, guestCount: 1 })
      } catch (error) {
        if (error instanceof PricingError) {
          return { amount: error.amount, problem: error.problem }
        }
      }
      return null
    }

    expect(getProblem(500)).toEqual({ amount: 1000, problem: 'belowMinimum' })
    expect(getProblem(6000)).toEqual({ amount: 5000, problem: 'aboveMaximum' })
    expect(getProblem()).toEqual({ amount: undefined, problem: 'amountNeeded' })
    expect(getProblem(100, { mode: 'fixed' })).toEqual({
      amount: undefined,
      problem: 'notSet',
    })
    expect(getProblem(100, { mode: 'inherit' })).toEqual({
      amount: undefined,
      problem: 'notSet',
    })
  })

  it("holds a chosen amount paid now to Stripe's least charge, but nothing stays nothing", () => {
    const yen = (settlement: 'now' | 'on-arrival') => ({
      currency: 'jpy',
      mode: 'suggested' as const,
      settlement,
      unit: 'per-person' as const,
    })
    expect(() =>
      quoteBooking(yen('now'), { chosen: 20, guestCount: 2 }),
    ).toThrow(/at least 25/)
    expect(quoteBooking(yen('now'), { chosen: 25, guestCount: 2 })).toBe(50)
    expect(quoteBooking(yen('now'), { chosen: 0, guestCount: 2 })).toBe(0)
    expect(quoteBooking(yen('on-arrival'), { chosen: 20, guestCount: 2 })).toBe(
      40,
    )
  })

  it('counts nights and units, never below one', () => {
    expect(countNights('2026-10-01T00:00:00Z', '2026-10-04T00:00:00Z')).toBe(3)
    expect(countNights('2026-10-01T00:00:00Z', '2026-10-01T06:00:00Z')).toBe(1)
    expect(getUnitMultiplier('per-person', { guestCount: 0, nights: 0 })).toBe(
      1,
    )
    expect(getUnitMultiplier(undefined, { guestCount: 5, nights: 5 })).toBe(1)
  })
})

describe('the nights of a stay asked by clock time', () => {
  const perNight = {
    amount: 5000,
    mode: 'fixed' as const,
    unit: 'per-person-per-night' as const,
  }

  it('counts two nights from 22:00 Monday to 08:00 Wednesday, and prices two', () => {
    const nights = countNights('2027-01-04T22:00:00Z', '2027-01-06T08:00:00Z')
    expect(nights).toBe(2)
    expect(quoteBooking(perNight, { guestCount: 1, nights })).toBe(10000)
  })

  it('counts one night from 08:00 Monday to 22:00 Tuesday, and prices one', () => {
    const nights = countNights('2027-01-04T08:00:00Z', '2027-01-05T22:00:00Z')
    expect(nights).toBe(1)
    expect(quoteBooking(perNight, { guestCount: 1, nights })).toBe(5000)
  })

  it('counts the days on the house’s clock, not in UTC', () => {
    // 17:00 Monday to 10:00 Wednesday in Los Angeles is Tuesday to Wednesday in UTC.
    expect(
      countNights(
        '2027-01-05T01:00:00Z',
        '2027-01-06T18:00:00Z',
        'America/Los_Angeles',
      ),
    ).toBe(2)
  })

  it('counts two nights across the night the clocks change', () => {
    // Chicago moves to summer time on 14 March 2027.
    expect(
      countNights(
        '2027-03-14T04:00:00Z',
        '2027-03-15T13:00:00Z',
        'America/Chicago',
      ),
    ).toBe(2)
  })

  it('takes a calendar day as it stands, in any zone', () => {
    expect(countNights('2027-01-04', '2027-01-06', 'Pacific/Kiritimati')).toBe(
      2,
    )
    expect(countNights('2027-01-04', '2027-01-06', 'Pacific/Honolulu')).toBe(2)
  })
})

describe('getPaymentStatus', () => {
  it('reads the amounts', () => {
    expect(getPaymentStatus(null)).toBe('none')
    expect(getPaymentStatus({ amountAgreed: 0 })).toBe('none')
    expect(getPaymentStatus({ amountAgreed: 0, amountPaid: 1800 })).toBe('paid')
    expect(getPaymentStatus({ amountAgreed: 100, amountPaid: 0 })).toBe('due')
    expect(getPaymentStatus({ amountAgreed: 100, amountPaid: 100 })).toBe(
      'paid',
    )
    expect(getPaymentStatus({ amountAgreed: 100, amountPaid: 150 })).toBe(
      'paid',
    )
  })
})

describe('isAwaitingVouch', () => {
  const asks = { requiresStaffConfirmation: true }
  const owing = { amountAgreed: 2500, amountPaid: 0, settlement: 'on-arrival' }

  it('waits where the price asks, the booking is settled on arrival, and something is owing', () => {
    expect(isAwaitingVouch(asks, owing)).toBe(true)
    expect(isAwaitingVouch(asks, { ...owing, amountPaid: 1000 })).toBe(true)
  })

  it('does not wait once paid, when nothing is charged, on another settlement, or unasked', () => {
    expect(isAwaitingVouch(asks, { ...owing, amountPaid: 2500 })).toBe(false)
    expect(isAwaitingVouch(asks, { ...owing, amountAgreed: 0 })).toBe(false)
    expect(isAwaitingVouch(asks, { ...owing, settlement: 'now' })).toBe(false)
    expect(isAwaitingVouch(asks, { ...owing, settlement: null })).toBe(false)
    expect(isAwaitingVouch({ requiresStaffConfirmation: false }, owing)).toBe(
      false,
    )
    expect(isAwaitingVouch(null, owing)).toBe(false)
  })
})

describe('the value of a stay', () => {
  it('is the value of a night over the nights, per person when the price is', () => {
    const nights = { guestCount: 3, nights: 2 }
    expect(getStayValue(4000, 'per-party-per-night', nights)).toBe(8000)
    expect(getStayValue(4000, 'per-person-per-night', nights)).toBe(24000)
    expect(getStayValue(4000, null, nights)).toBe(8000)
    expect(getStayValue(null, 'per-party-per-night', nights)).toBeNull()
    expect(getStayValue(0, 'per-party-per-night', nights)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'

import { getDayInZone } from '@pravahaone/shared/zones'

import { getEventNights, getStayDayBounds } from '../src/lib'
import {
  getFollowingNights,
  getLodgingNights,
  resolveLodging,
} from '../src/server/lodging'

const fixed = { lodging: { nights: 'fixed' } } as never

// Two evening sessions, 19:00 to 21:00 on the location's clock.
const evenings = (first: string, second: string, offsetHours: number) =>
  [first, second].map((day) => {
    const start =
      new Date(`${day}T19:00:00Z`).getTime() - offsetHours * 3_600_000
    return {
      endTime: new Date(start + 2 * 3_600_000).toISOString(),
      startTime: new Date(start).toISOString(),
    }
  })

describe('getLodgingNights', () => {
  it.each([
    // West of UTC: 19:00 in Chicago is past midnight in UTC.
    ['America/Chicago', -6],
    // East of UTC: noon in Kolkata is the morning in UTC.
    ['Asia/Kolkata', 5.5],
  ])("holds the nights on %s's calendar, noon to noon", (zone, offset) => {
    const nights = getLodgingNights(
      fixed,
      evenings('2026-12-10', '2026-12-11', offset),
      {},
      zone,
    )
    expect(getDayInZone(nights.checkIn, zone)).toBe('2026-12-10')
    expect(getDayInZone(nights.checkOut, zone)).toBe('2026-12-12')
    expect(
      new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: zone,
      }).format(new Date(nights.checkIn)),
    ).toBe('12:00')
    // A guest arriving the evening of the last night meets the bed held.
    const lastEvening = new Date(
      new Date('2026-12-11T19:00:00Z').getTime() - offset * 3_600_000,
    )
    expect(lastEvening.getTime()).toBeLessThan(Date.parse(nights.checkOut))
    // A guest leaving the morning of the first day does not.
    const firstMorning = new Date(
      new Date('2026-12-10T10:00:00Z').getTime() - offset * 3_600_000,
    )
    expect(firstMorning.getTime()).toBeLessThan(Date.parse(nights.checkIn))
  })

  it("takes a guest's own dates as days on the location's calendar", () => {
    const nights = getLodgingNights(
      { lodging: { nights: 'extendable' } } as never,
      evenings('2026-12-10', '2026-12-11', -6),
      { checkIn: '2026-12-09', checkOut: '2026-12-13' },
      'America/Chicago',
    )
    expect(getDayInZone(nights.checkIn, 'America/Chicago')).toBe('2026-12-09')
    expect(getDayInZone(nights.checkOut, 'America/Chicago')).toBe('2026-12-13')
  })
})

describe('getEventNights', () => {
  it('gives the days getLodgingNights books, for the date inputs', () => {
    const sessions = evenings('2026-12-10', '2026-12-11', -6)
    const nights = getLodgingNights(fixed, sessions, {}, 'America/Chicago')
    expect(getEventNights(sessions, 'America/Chicago')).toEqual({
      checkIn: getDayInZone(nights.checkIn, 'America/Chicago'),
      checkOut: getDayInZone(nights.checkOut, 'America/Chicago'),
    })
  })

  it('runs from the first session to the day after the last, in any order', () => {
    // Sessions a week apart, the later listed first, across the change to
    // daylight saving time in Chicago on 14 March 2027.
    const sessions = evenings('2027-03-17', '2027-03-10', -6)
    expect(getEventNights(sessions, 'America/Chicago')).toEqual({
      checkIn: '2027-03-10',
      checkOut: '2027-03-18',
    })
  })

  it('gives an all-day session the nights of the same days with hours', () => {
    // As an all-day session's moments are kept: the start of 10 December and
    // the end of 11 December in Chicago.
    const until = (endTime: string) => [
      { endTime, startTime: '2026-12-10T06:00:00.000Z' },
    ]
    for (const end of ['2026-12-12T05:59:59.999Z', '2026-12-12T05:59:00.000Z'])
      expect(getEventNights(until(end), 'America/Chicago')).toEqual({
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
      })
  })

  it('is empty with no session', () => {
    expect(getEventNights([], 'UTC')).toEqual({ checkIn: '', checkOut: '' })
  })
})

describe('resolveLodging', () => {
  const extendable = {
    lodging: { nights: 'extendable', offer: 'optional' },
  } as never
  const sessions = evenings('2030-06-10', '2030-06-11', -6)
  const ask = (checkIn: string, checkOut: string) =>
    resolveLodging(
      extendable,
      sessions,
      { checkIn, checkOut, requested: true },
      'America/Chicago',
    )
  const refusal = (run: () => unknown) => {
    try {
      run()
    } catch (error) {
      return (error as { data?: { refusal?: { key: string } } }).data?.refusal
        ?.key
    }
    return undefined
  }

  it("takes a guest's own dates within a month", () => {
    expect(getDayInZone(ask('2030-05-20', '2030-06-12').checkIn!, 'UTC')).toBe(
      '2030-05-20',
    )
  })

  it('refuses dates that are not days, that have passed, or that run past a month', () => {
    expect(refusal(() => ask('soon', '2030-06-12'))).toBe(
      'reservation.refusals.lodgingNeeded',
    )
    expect(refusal(() => ask('2030-06-10', '2030-02-31'))).toBe(
      'reservation.refusals.lodgingNeeded',
    )
    expect(refusal(() => ask('2020-01-01', '2030-06-12'))).toBe(
      'reservation.refusals.checkInPast',
    )
    expect(refusal(() => ask('2030-06-10', '2032-12-31'))).toBe(
      'reservation.refusals.stayTooLong',
    )
  })

  it("keeps an event's own nights when they run past a month", () => {
    const long = evenings('2030-06-01', '2030-07-20', -6)
    const nights = resolveLodging(
      extendable,
      long,
      { checkIn: '2030-06-01', checkOut: '2030-07-21', requested: true },
      'America/Chicago',
    )
    expect(getDayInZone(nights.checkOut!, 'America/Chicago')).toBe('2030-07-21')
  })
})

describe('an event whose bed ends on its last day', () => {
  // Friday 18:00 to Sunday 13:30 on the location's clock.
  const weekend = [
    { endTime: '2027-01-15T23:00:00Z', startTime: '2027-01-15T18:00:00Z' },
    { endTime: '2027-01-17T13:30:00Z', startTime: '2027-01-17T09:00:00Z' },
  ]

  it('checks out on the last day, so a weekend is two nights', () => {
    expect(getEventNights(weekend, 'UTC', 'before')).toEqual({
      checkIn: '2027-01-15',
      checkOut: '2027-01-17',
    })
    // The rule as before: the day after the last.
    expect(getEventNights(weekend, 'UTC').checkOut).toBe('2027-01-18')
  })

  it('keeps the one night of an event held on one day', () => {
    const day = [weekend[0]!]
    expect(getEventNights(day, 'UTC', 'before')).toEqual({
      checkIn: '2027-01-15',
      checkOut: '2027-01-16',
    })
  })

  it('books the same nights for the stay', () => {
    const event = { lodging: { lastNight: 'before', nights: 'fixed' } } as never
    const nights = getLodgingNights(event, weekend, {}, 'UTC')
    expect(getDayInZone(nights.checkOut, 'UTC')).toBe('2027-01-17')
  })
})

describe('a guest who may change the dates of the bed', () => {
  // Friday 18:00 to Sunday 13:30 on the location's clock.
  const weekend = [
    { endTime: '2027-01-15T23:00:00Z', startTime: '2027-01-15T18:00:00Z' },
    { endTime: '2027-01-17T13:30:00Z', startTime: '2027-01-17T09:00:00Z' },
  ]
  const event = { lodging: { nights: 'extendable' } } as never
  const days = (request: { checkIn?: string; checkOut?: string }) => {
    const nights = getLodgingNights(event, weekend, request, 'UTC')
    return [nights.checkIn, nights.checkOut].map((time) =>
      getDayInZone(time, 'UTC'),
    )
  }
  const refusal = (request: { checkIn?: string; checkOut?: string }) => {
    try {
      days(request)
    } catch (error) {
      return (error as { data?: { refusal?: { key: string } } }).data?.refusal
        ?.key
    }
    return undefined
  }

  it('starts from the event’s own nights', () => {
    expect(days({})).toEqual(['2027-01-15', '2027-01-18'])
  })

  it('may leave before the event ends, arrive after it starts, or stay days either side', () => {
    expect(days({ checkOut: '2027-01-16' })).toEqual([
      '2027-01-15',
      '2027-01-16',
    ])
    expect(days({ checkIn: '2027-01-16' })).toEqual([
      '2027-01-16',
      '2027-01-18',
    ])
    expect(days({ checkIn: '2027-01-12', checkOut: '2027-01-21' })).toEqual([
      '2027-01-12',
      '2027-01-21',
    ])
  })

  it('is refused a stay of no night', () => {
    expect(refusal({ checkIn: '2027-01-16', checkOut: '2027-01-16' })).toBe(
      'reservation.refusals.checkOutBeforeCheckIn',
    )
    expect(refusal({ checkOut: '2027-01-14' })).toBe(
      'reservation.refusals.checkOutBeforeCheckIn',
    )
  })

  it('is refused a stay that shares no day with the sessions attended', () => {
    expect(refusal({ checkIn: '2027-01-18', checkOut: '2027-01-20' })).toBe(
      'reservation.refusals.stayOutsideEvent',
    )
    expect(refusal({ checkIn: '2027-01-10', checkOut: '2027-01-14' })).toBe(
      'reservation.refusals.stayOutsideEvent',
    )
    // The day of the first session, and the day of the last, are shared.
    expect(days({ checkIn: '2027-01-13', checkOut: '2027-01-15' })).toEqual([
      '2027-01-13',
      '2027-01-15',
    ])
    expect(days({ checkIn: '2027-01-17', checkOut: '2027-01-19' })).toEqual([
      '2027-01-17',
      '2027-01-19',
    ])
  })
})

describe('a bed when its sessions move', () => {
  // Friday 18:00 to Sunday 13:30, then the whole event a week later.
  const weekend = [
    { endTime: '2027-01-15T23:00:00Z', startTime: '2027-01-15T18:00:00Z' },
    { endTime: '2027-01-17T13:30:00Z', startTime: '2027-01-17T09:00:00Z' },
  ]
  const later = weekend.map(({ endTime, startTime }) => ({
    endTime: new Date(Date.parse(endTime) + 7 * 86_400_000).toISOString(),
    startTime: new Date(Date.parse(startTime) + 7 * 86_400_000).toISOString(),
  }))
  const noon = (day: string) => `${day}T12:00:00.000Z`
  const follow = (
    held: [string, string],
    event: object = { lodging: { nights: 'fixed' } },
    sessions = later,
  ) =>
    getFollowingNights({
      event: event as never,
      held: { checkIn: noon(held[0]), checkOut: noon(held[1]) },
      previous: weekend,
      sessions,
      timeZone: 'UTC',
    })
  // The Friday session given up, so the weekend starts on Sunday.
  const sunday = weekend.slice(1)

  it('follows them while it is on the event’s own nights', () => {
    expect(follow(['2027-01-15', '2027-01-18'])).toEqual({
      checkIn: noon('2027-01-22'),
      checkOut: noon('2027-01-25'),
    })
  })

  it('keeps dates the guest chose or staff changed', () => {
    const { lodging } = { lodging: { nights: 'extendable' } }
    expect(follow(['2027-01-13', '2027-01-18'], { lodging }, sunday)).toBeNull()
    // Gone on the day the sessions now start, as a guest may ask for.
    expect(follow(['2027-01-13', '2027-01-17'], { lodging }, sunday)).toBeNull()
  })

  it('is refused where the dates the guest chose or staff changed share no day with the sessions any more', () => {
    for (const held of [
      ['2027-01-15', '2027-01-16'],
      ['2027-01-13', '2027-01-18'],
    ] as [string, string][]) {
      expect(() => follow(held)).toThrow(
        expect.objectContaining({
          message:
            'The stay cannot end before the first session or start after the last one.',
          status: 409,
        }),
      )
    }
  })

  it('stays where staff put it off the event’s days before the sessions moved', () => {
    expect(follow(['2027-01-02', '2027-01-04'])).toBeNull()
  })

  it('keeps the nights it was booked for when the event’s check-out rule has changed since', () => {
    expect(
      follow(
        ['2027-01-15', '2027-01-18'],
        { lodging: { lastNight: 'before', nights: 'fixed' } },
        sunday,
      ),
    ).toBeNull()
  })

  it('follows a corrected time zone, its days read on the clock they were written in', () => {
    // 08:00 to 10:00 on 15 January in Chicago, then the same clock in Tokyo.
    const chicago = [
      { endTime: '2027-01-15T16:00:00Z', startTime: '2027-01-15T14:00:00Z' },
    ]
    const tokyo = [
      { endTime: '2027-01-15T01:00:00Z', startTime: '2027-01-14T23:00:00Z' },
    ]
    expect(
      getFollowingNights({
        event: { lodging: { nights: 'fixed' } } as never,
        // Noon to noon in Chicago.
        held: {
          checkIn: '2027-01-15T18:00:00.000Z',
          checkOut: '2027-01-16T18:00:00.000Z',
        },
        previous: chicago,
        previousZone: 'America/Chicago',
        sessions: tokyo,
        timeZone: 'Asia/Tokyo',
      }),
    ).toEqual({
      checkIn: '2027-01-15T03:00:00.000Z',
      checkOut: '2027-01-16T03:00:00.000Z',
    })
  })
})

describe('the days a form offers for a guest’s own dates', () => {
  const HOUR = 3_600_000
  // Two sessions, ten and eleven days from now, each two hours at noon UTC.
  const noon = (days: number) => {
    const at = new Date(Date.now() + days * 24 * HOUR)
    at.setUTCHours(12, 0, 0, 0)
    return at.getTime()
  }
  const sessions = [10, 11].map((days) => ({
    endTime: new Date(noon(days) + 2 * HOUR).toISOString(),
    startTime: new Date(noon(days)).toISOString(),
  }))
  const day = (days: number) =>
    getDayInZone(new Date(noon(days)).toISOString(), 'UTC')
  const event = {
    lodging: { nights: 'extendable', offer: 'optional' },
  } as never
  const refusal = (checkIn: string, checkOut: string) => {
    try {
      resolveLodging(
        event,
        sessions,
        { checkIn, checkOut, requested: true },
        'UTC',
      )
    } catch (error) {
      return (error as { data?: { refusal?: { key: string } } }).data?.refusal
        ?.key
    }
    return null
  }
  const bounds = (checkIn?: string) =>
    getStayDayBounds({ checkIn, sessions, timeZone: 'UTC', today: day(0) })!

  it('are the event’s days, today, and the longest stay', () => {
    expect(bounds()).toEqual({
      checkIn: { max: day(11), min: day(0) },
      checkOut: { max: day(40), min: day(11) },
    })
    // An earlier arrival: the departure is not before the first session's day.
    expect(bounds(day(2)).checkOut).toEqual({ max: day(32), min: day(10) })
    expect(
      getStayDayBounds({ sessions: [], timeZone: 'UTC', today: day(0) }),
    ).toBeNull()
  })

  it('offer no arrival so early that every departure is refused', () => {
    const early = getStayDayBounds({
      sessions,
      timeZone: 'UTC',
      today: day(-50),
    })!
    // The longest stay before the first session's day, `day(10)`.
    expect(early.checkIn).toEqual({ max: day(11), min: day(-20) })
    const { checkOut } = getStayDayBounds({
      checkIn: early.checkIn.min,
      sessions,
      timeZone: 'UTC',
      today: day(-50),
    })!
    expect(checkOut.min <= checkOut.max).toBe(true)
  })

  it('are the days the server takes, and a day past each is refused', () => {
    const { checkIn, checkOut } = bounds(day(2))
    // The earliest arrival is today; the day before is in the past.
    expect(refusal(checkIn.min, day(10))).toBeNull()
    expect(refusal(day(-1), day(10))).toBe('reservation.refusals.checkInPast')
    // The latest arrival is the day of the last session.
    expect(refusal(checkIn.max, day(12))).toBeNull()
    expect(refusal(day(12), day(13))).toBe(
      'reservation.refusals.stayOutsideEvent',
    )
    // The earliest departure, for an arrival of day 2, and the day before it.
    expect(refusal(day(2), checkOut.min)).toBeNull()
    expect(refusal(day(2), day(9))).toBe(
      'reservation.refusals.stayOutsideEvent',
    )
    // The latest departure, and the day after it.
    expect(refusal(day(2), checkOut.max)).toBeNull()
    expect(refusal(day(2), day(33))).toBe('reservation.refusals.stayTooLong')
    // After the arrival: the day itself is no night.
    expect(bounds(day(10)).checkOut.min).toBe(day(11))
    expect(refusal(day(10), day(10))).toBe(
      'reservation.refusals.checkOutBeforeCheckIn',
    )
  })
})

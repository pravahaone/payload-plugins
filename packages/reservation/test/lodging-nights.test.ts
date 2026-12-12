import { describe, expect, it } from 'vitest'

import { dayInZone } from '@pravahaone/shared/zones'

import { eventNights } from '../src/lib'
import { lodgingFor, lodgingNights } from '../src/server/lodging'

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

describe('lodgingNights', () => {
  it.each([
    // West of UTC: 19:00 in Chicago is past midnight in UTC.
    ['America/Chicago', -6],
    // East of UTC: noon in Kolkata is the morning in UTC.
    ['Asia/Kolkata', 5.5],
  ])("holds the nights on %s's calendar, noon to noon", (zone, offset) => {
    const nights = lodgingNights(
      fixed,
      evenings('2026-12-10', '2026-12-11', offset),
      {},
      zone,
    )
    expect(dayInZone(nights.checkIn, zone)).toBe('2026-12-10')
    expect(dayInZone(nights.checkOut, zone)).toBe('2026-12-12')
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

  it("takes a guest's extended dates as days on the location's calendar", () => {
    const nights = lodgingNights(
      { lodging: { nights: 'extendable' } } as never,
      evenings('2026-12-10', '2026-12-11', -6),
      { checkIn: '2026-12-09', checkOut: '2026-12-13' },
      'America/Chicago',
    )
    expect(dayInZone(nights.checkIn, 'America/Chicago')).toBe('2026-12-09')
    expect(dayInZone(nights.checkOut, 'America/Chicago')).toBe('2026-12-13')
  })
})

describe('eventNights', () => {
  it('gives the days lodgingNights books, for the date inputs', () => {
    const sessions = evenings('2026-12-10', '2026-12-11', -6)
    const nights = lodgingNights(fixed, sessions, {}, 'America/Chicago')
    expect(eventNights(sessions, 'America/Chicago')).toEqual({
      checkIn: dayInZone(nights.checkIn, 'America/Chicago'),
      checkOut: dayInZone(nights.checkOut, 'America/Chicago'),
    })
  })

  it('runs from the first session to the day after the last, in any order', () => {
    // Sessions a week apart, the later listed first, across the change to
    // daylight saving time in Chicago on 14 March 2027.
    const sessions = evenings('2027-03-17', '2027-03-10', -6)
    expect(eventNights(sessions, 'America/Chicago')).toEqual({
      checkIn: '2027-03-10',
      checkOut: '2027-03-18',
    })
  })

  it('is empty with no session', () => {
    expect(eventNights([], 'UTC')).toEqual({ checkIn: '', checkOut: '' })
  })
})

describe('lodgingFor', () => {
  const extendable = {
    lodging: { nights: 'extendable', offer: 'optional' },
  } as never
  const sessions = evenings('2030-06-10', '2030-06-11', -6)
  const ask = (checkIn: string, checkOut: string) =>
    lodgingFor(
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
    expect(dayInZone(ask('2030-05-20', '2030-06-12').checkIn!, 'UTC')).toBe(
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
    const nights = lodgingFor(
      extendable,
      long,
      { checkIn: '2030-06-01', checkOut: '2030-07-21', requested: true },
      'America/Chicago',
    )
    expect(dayInZone(nights.checkOut!, 'America/Chicago')).toBe('2030-07-21')
  })
})

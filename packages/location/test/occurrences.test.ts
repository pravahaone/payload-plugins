import { describe, expect, it } from 'vitest'

import {
  getCalendarDay,
  isOccurrenceDay,
  isActiveInMonth,
  getInstantOnDay,
  getOccurrences,
} from '../src/lib/occurrences'

const CHICAGO = 'America/Chicago'

describe('an activity’s times', () => {
  it('fall at the clock time of the place, through a change of the clocks', () => {
    // Daylight time in July, standard time in December.
    expect(
      getInstantOnDay(
        { day: 1, month: 7, year: 2026 },
        '19:00',
        CHICAGO,
      ).toISOString(),
    ).toBe('2026-07-02T00:00:00.000Z')
    expect(
      getInstantOnDay(
        { day: 1, month: 12, year: 2026 },
        '18:00',
        CHICAGO,
      ).toISOString(),
    ).toBe('2026-12-02T00:00:00.000Z')
    // The morning the clocks go back.
    expect(
      getInstantOnDay(
        { day: 1, month: 11, year: 2026 },
        '07:30',
        CHICAGO,
      ).toISOString(),
    ).toBe('2026-11-01T13:30:00.000Z')
    expect(
      getInstantOnDay({ day: 1, month: 11, year: 2026 }, '07:30').toISOString(),
    ).toBe('2026-11-01T07:30:00.000Z')
    expect(
      getCalendarDay(new Date('2026-10-04T03:00:00.000Z'), CHICAGO),
    ).toEqual({
      day: 3,
      month: 10,
      year: 2026,
    })
  })

  it('repeat on the days of the week, or on one weekday of the month', () => {
    const saturday = { day: 10, month: 10, year: 2026 }
    expect(
      isOccurrenceDay({ days: ['Saturday'], every: 'week' }, saturday),
    ).toBe(true)
    expect(isOccurrenceDay({ days: ['Sunday'], every: 'week' }, saturday)).toBe(
      false,
    )
    expect(
      isOccurrenceDay(
        { day: 'Saturday', every: 'month', week: 'second' },
        saturday,
      ),
    ).toBe(true)
    expect(
      isOccurrenceDay(
        { day: 'Saturday', every: 'month', week: 'first' },
        saturday,
      ),
    ).toBe(false)
    expect(
      isOccurrenceDay(
        { day: 'Saturday', every: 'month', week: 'last' },
        { day: 31, month: 10, year: 2026 },
      ),
    ).toBe(true)
    expect(
      isOccurrenceDay(
        { day: 'Saturday', every: 'month', week: 'last' },
        { day: 24, month: 10, year: 2026 },
      ),
    ).toBe(false)
  })

  it('hold in the months a row names, a span coming round the new year', () => {
    const winter = { from: 11, start: '18:00', until: 4 }
    const summer = { from: 5, start: '19:00', until: 10 }
    expect(
      [1, 4, 5, 10, 11, 12].map((month) => isActiveInMonth(winter, month)),
    ).toEqual([true, true, false, false, true, true])
    expect(
      [4, 5, 10, 11].map((month) => isActiveInMonth(summer, month)),
    ).toEqual([false, true, true, false])
    expect(isActiveInMonth({ start: '07:30' }, 3)).toBe(true)
  })

  it('lay out the whole days of the place, an evening class at its season’s time, soonest first', () => {
    const evening = {
      repeats: { days: ['Saturday', 'Sunday'], every: 'week' as const },
      times: [
        { from: 11, start: '18:00', until: 4 },
        { from: 5, start: '19:00', until: 10 },
        { end: '08:15', start: '07:30' },
      ],
    }
    // From noon on Saturday 31 October to Sunday 1 November, Chicago time:
    // October's evening at seven, November's at six, and Saturday's
    // morning kept although it has passed.
    expect(
      getOccurrences(
        evening,
        {
          from: new Date('2026-10-31T17:00:00.000Z'),
          until: new Date('2026-11-01T17:00:00.000Z'),
        },
        CHICAGO,
      ),
    ).toEqual([
      { end: '2026-10-31T13:15:00.000Z', start: '2026-10-31T12:30:00.000Z' },
      { start: '2026-11-01T00:00:00.000Z' },
      { end: '2026-11-01T14:15:00.000Z', start: '2026-11-01T13:30:00.000Z' },
      { start: '2026-11-02T00:00:00.000Z' },
    ])
  })

  it('end the next day when they run past midnight', () => {
    expect(
      getOccurrences(
        {
          repeats: { days: ['Friday'], every: 'week' },
          times: [{ end: '00:30', start: '21:00' }],
        },
        {
          from: new Date('2026-12-04T12:00:00.000Z'),
          until: new Date('2026-12-04T12:00:00.000Z'),
        },
        CHICAGO,
      ),
    ).toEqual([
      { end: '2026-12-05T06:30:00.000Z', start: '2026-12-05T03:00:00.000Z' },
    ])
  })
})

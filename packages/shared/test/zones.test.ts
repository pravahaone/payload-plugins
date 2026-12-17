import { describe, expect, it } from 'vitest'

import {
  getReaderTimezone,
  getSiteTimezone,
  isZoneName,
  resolveReaderZone,
} from '../src'
import {
  getDayInZone,
  getInstantInZone,
  changeZoneKeepingClock,
} from '../src/zones'

describe('a day and an instant in a zone', () => {
  it('reads an evening in Chicago as that day there, the next in UTC', () => {
    const evening = '2026-10-07T01:30:00.000Z'
    expect(getDayInZone(evening, 'America/Chicago')).toBe('2026-10-06')
    expect(getDayInZone(evening)).toBe('2026-10-07')
  })

  it('places a clock time on its day, across a change of the clocks', () => {
    // 02:30 does not exist in Chicago on the spring change: it is 03:30 CDT.
    expect(
      getInstantInZone('2026-03-08', '02:30', 'America/Chicago').toISOString(),
    ).toBe('2026-03-08T08:30:00.000Z')
    expect(
      getInstantInZone('2026-07-01', '19:00', 'America/Chicago').toISOString(),
    ).toBe('2026-07-02T00:00:00.000Z')
  })

  it('keeps a clock time when its zone is corrected', () => {
    // 19:00 in Chicago is 19:00 in New York an hour earlier.
    expect(
      changeZoneKeepingClock(
        '2026-07-02T00:00:00.000Z',
        'America/Chicago',
        'America/New_York',
      ).toISOString(),
    ).toBe('2026-07-01T23:00:00.000Z')
  })

  it('keeps a clock time across a change of the clocks, and moves one the new zone skips', () => {
    // Between the American and the British spring changes London is four
    // hours ahead of New York, not five: 19:00 GMT is 19:00 EDT.
    expect(
      changeZoneKeepingClock(
        '2027-03-20T19:00:00.000Z',
        'Europe/London',
        'America/New_York',
      ).toISOString(),
    ).toBe('2027-03-20T23:00:00.000Z')
    // 02:30 in Kolkata on Chicago's spring change does not exist in Chicago: 03:30 CDT.
    expect(
      changeZoneKeepingClock(
        '2027-03-13T21:00:00.000Z',
        'Asia/Calcutta',
        'America/Chicago',
      ).toISOString(),
    ).toBe('2027-03-14T08:30:00.000Z')
  })
})

describe('a raw offset', () => {
  it.each(['+23:59', '-23:59', '+14:01', '-13:30', '+05:30'])(
    'is no IANA zone: %s',
    (offset) => {
      expect(isZoneName(offset)).toBe(false)
    },
  )

  it('leaves the zones named for an offset', () => {
    expect(isZoneName('Etc/GMT+5')).toBe(true)
    expect(isZoneName('UTC')).toBe(true)
  })
})

describe('a zone the runtime does not know', () => {
  it('is refused, never read as a date that is not one', () => {
    expect(() => getDayInZone('2026-12-12T12:00:00Z', 'Mars/Olympus')).toThrow(
      RangeError,
    )
    expect(() =>
      getInstantInZone('2026-12-12', '09:00', 'Mars/Olympus'),
    ).toThrow(RangeError)
  })
})

describe("the reader's zone", () => {
  it("is the account's, else the browser's", () => {
    expect(
      resolveReaderZone({
        account: 'Europe/London',
        browser: 'Asia/Tokyo',
        site: 'America/Chicago',
      }),
    ).toBe('Europe/London')
    expect(resolveReaderZone({ account: 'auto', browser: 'Asia/Tokyo' })).toBe(
      'Asia/Tokyo',
    )
  })

  it("falls back to the site's, and to UTC without one", () => {
    expect(resolveReaderZone({ site: 'America/Chicago' })).toBe(
      'America/Chicago',
    )
    expect(resolveReaderZone({})).toBe('UTC')
  })

  it('ignores a value that is no zone', () => {
    expect(
      resolveReaderZone({
        account: 'Mars/Olympus',
        browser: '',
        site: 'nowhere',
      }),
    ).toBe('UTC')
  })
})

describe("a mail's reader zone", () => {
  const payload = (defaultTimezone?: string) =>
    ({ config: { admin: { timezones: { defaultTimezone } } } }) as never

  it("is the account's, else the device's it last reported, else the site's", () => {
    expect(
      getReaderTimezone(payload('America/Chicago'), {
        deviceTimezone: 'Asia/Tokyo',
        timezone: 'Europe/London',
      }),
    ).toBe('Europe/London')
    expect(
      getReaderTimezone(payload('America/Chicago'), {
        deviceTimezone: 'Asia/Tokyo',
        timezone: 'auto',
      }),
    ).toBe('Asia/Tokyo')
    expect(getReaderTimezone(payload('America/Chicago'), null)).toBe(
      'America/Chicago',
    )
  })
})

describe("the site's zone", () => {
  it('is what the app set, and UTC in an app that set none', () => {
    const payload = (defaultTimezone?: string) =>
      ({ config: { admin: { timezones: { defaultTimezone } } } }) as never
    expect(getSiteTimezone(payload('America/Chicago'))).toBe('America/Chicago')
    expect(getSiteTimezone(payload())).toBe('UTC')
  })
})

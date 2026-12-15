import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  expandToWholeDays,
  buildListingWhere,
} from '../src/blocks/listing/items'

describe("a listing's window", () => {
  it('runs from the start of its first day to the end of its last, on the site’s clock', () => {
    // Days picked in the panel, kept at 12:00 UTC.
    const window = expandToWholeDays(
      {
        from: '2026-12-01T12:00:00.000Z',
        until: '2026-12-31T12:00:00.000Z',
      },
      'America/Chicago',
    )
    expect(window.from).toBe('2026-12-01T06:00:00.000Z')
    // 7 PM on 31 December in Chicago is inside it.
    expect(
      new Date('2027-01-01T01:00:00.000Z') <= new Date(window.until!),
    ).toBe(true)
    expect(window.until).toBe('2027-01-01T05:59:59.999Z')
  })

  it('opens at the start of the first day east of UTC too', () => {
    expect(
      expandToWholeDays(
        { from: '2026-12-01T12:00:00.000Z' },
        'Australia/Sydney',
      ).from,
    ).toBe('2026-11-30T13:00:00.000Z')
  })

  it('keeps a side given as an exact time, as a caller with a clock gives it', () => {
    const exact = {
      from: '2026-10-30T17:00:00.000Z',
      until: '2026-11-02T17:00:00.000Z',
    }
    expect(expandToWholeDays(exact, 'America/Chicago')).toEqual(exact)
  })

  it('leaves an empty side empty', () => {
    expect(expandToWholeDays({}, 'UTC')).toEqual({})
  })
})

describe("a listing's anniversaries this month", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('are this month on the site’s clock', () => {
    // 7 PM on 31 December in Chicago: January in UTC.
    vi.useFakeTimers({ now: new Date('2027-01-01T01:00:00.000Z') })
    const where = buildListingWhere(
      { collection: 'biographies', fields: { dated: 'born' } } as never,
      { window: { thisMonth: true } },
      'America/Chicago',
    )
    expect(where).toEqual({ and: [{ 'born.month': { equals: 12 } }] })
  })
})

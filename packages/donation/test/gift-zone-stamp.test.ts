import { describe, expect, it, vi } from 'vitest'

import {
  readZoneWhereGiven,
  zoneWhereGiven,
} from '../src/collections/donation-location'

// A gift's day is read in one stored zone: the signed-in donor's browser's
// at checkout, else its place's; one stored without reads as its place's.

const reqWith = (places: Record<string, null | string>) => {
  const findByID = vi.fn(async ({ id }: { id: string }) =>
    id in places ? { timeZone: places[id] } : null,
  )
  return {
    findByID,
    req: {
      context: {},
      payload: {
        config: {
          admin: { timezones: { defaultTimezone: 'America/Chicago' } },
        },
        findByID,
      },
    } as never,
  }
}

const stamp = (data: object, req: never, operation = 'create') =>
  zoneWhereGiven({ data, operation, req } as never) as Promise<{
    timeZone?: string
  }>

const read = (value: unknown, siblingData: object, req: never) =>
  readZoneWhereGiven({ req, siblingData, value } as never)

describe("a gift's zone", () => {
  it("keeps the browser's, else stamps its location's, else the site's", async () => {
    const { req } = reqWith({ hall: 'Asia/Kolkata', annex: null })
    expect(
      (await stamp({ location: 'hall', timeZone: 'Europe/Paris' }, req))
        .timeZone,
    ).toBe('Europe/Paris')
    expect((await stamp({ location: 'hall' }, req)).timeZone).toBe(
      'Asia/Kolkata',
    )
    // A location stored without a zone reads as the site's.
    expect((await stamp({ location: 'annex' }, req)).timeZone).toBe(
      'America/Chicago',
    )
    expect((await stamp({}, req)).timeZone).toBe('America/Chicago')
  })

  it("reads one stored without a zone as its place's, asking once per place", async () => {
    const { findByID, req } = reqWith({ hall: 'Asia/Kolkata' })
    expect(await read('Europe/Paris', { location: 'hall' }, req)).toBe(
      'Europe/Paris',
    )
    expect(await read(null, { location: 'hall' }, req)).toBe('Asia/Kolkata')
    expect(await read(undefined, { location: { id: 'hall' } }, req)).toBe(
      'Asia/Kolkata',
    )
    expect(findByID).toHaveBeenCalledOnce()
  })
})

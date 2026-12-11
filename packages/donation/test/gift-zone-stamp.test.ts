import { describe, expect, it, vi } from 'vitest'

import {
  dayWhereGiven,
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

const anchor = (
  data: object,
  req: never,
  {
    operation = 'create',
    originalDoc,
  }: { operation?: string; originalDoc?: object } = {},
) =>
  dayWhereGiven({ data, operation, originalDoc, req } as never) as Promise<{
    donatedAt?: string
  }>

describe("a gift's written day", () => {
  it('is a date the day picker or a bank export writes, and no other time', async () => {
    const { req } = reqWith({})
    const where = async (donatedAt: unknown) =>
      (await anchor({ donatedAt, timeZone: 'Pacific/Auckland' }, req)).donatedAt
    // Noon UTC, or 11:30 and 11:15 UTC from a browser off the hour.
    for (const day of [
      '2026-12-31T12:00:00.000Z',
      '2026-12-31T11:30:00.000Z',
      '2026-12-31T11:15:00.000Z',
    ]) {
      expect(await where(day)).toBe('2026-12-30T23:00:00.000Z')
    }
    // A time of day is kept, and so is a value that is not a date.
    for (const time of [
      '2026-12-31T12:00:01.000Z',
      '2026-12-31T20:00:00.000Z',
      'not a date',
      undefined,
    ]) {
      expect(await where(time)).toBe(time)
    }
  })

  it('is kept at noon where the gift was given', async () => {
    const { req } = reqWith({ hall: 'Pacific/Auckland' })
    expect(
      (
        await anchor(
          {
            donatedAt: '2026-12-31T12:00:00.000Z',
            timeZone: 'Pacific/Auckland',
          },
          req,
        )
      ).donatedAt,
    ).toBe('2026-12-30T23:00:00.000Z')
    // An update that names no zone reads the stored one, else the place's.
    expect(
      (
        await anchor({ donatedAt: '2026-12-31T12:00:00.000Z' }, req, {
          operation: 'update',
          originalDoc: {
            donatedAt: '2026-06-01T00:00:00.000Z',
            location: 'hall',
          },
        })
      ).donatedAt,
    ).toBe('2026-12-30T23:00:00.000Z')
  })

  it('leaves the processor’s charge and a day saved again unchanged', async () => {
    const { req } = reqWith({ hall: 'Pacific/Auckland' })
    const charge = {
      donatedAt: '2026-12-31T12:00:00.000Z',
      processorReference: 'pi_1',
      timeZone: 'Pacific/Auckland',
    }
    expect((await anchor(charge, req)).donatedAt).toBe(charge.donatedAt)
    const stored = {
      donatedAt: '2026-12-31T12:00:00.000Z',
      timeZone: 'Pacific/Auckland',
    }
    expect(
      (
        await anchor(stored, req, {
          operation: 'update',
          originalDoc: stored,
        })
      ).donatedAt,
    ).toBe(stored.donatedAt)
  })
})

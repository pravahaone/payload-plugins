import { describe, expect, it, vi } from 'vitest'

import {
  normalizeDonationDate,
  getTimezoneWhereDonated,
  setDonationTimezone,
} from '../src/collections/donation-location'

// A donation's day is read in one stored zone: the signed-in donor's browser's
// at checkout, else its place's; one stored without reads as its place's.

const reqWith = (places: Record<string, null | string>) => {
  const findByID = vi.fn(async ({ id }: { id: string }) =>
    id in places ? { timezone: places[id] } : null,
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

const runSetDonationTimezone = (
  data: object,
  req: never,
  operation = 'create',
) =>
  setDonationTimezone({ data, operation, req } as never) as Promise<{
    timezone?: string
  }>

const read = (value: unknown, siblingData: object, req: never) =>
  getTimezoneWhereDonated({ req, siblingData, value } as never)

describe("a donation's zone", () => {
  it("keeps the browser's, else stamps its location's, else the site's", async () => {
    const { req } = reqWith({ hall: 'Asia/Kolkata', annex: null })
    expect(
      (
        await runSetDonationTimezone(
          { location: 'hall', timezone: 'Europe/Paris' },
          req,
        )
      ).timezone,
    ).toBe('Europe/Paris')
    expect(
      (await runSetDonationTimezone({ location: 'hall' }, req)).timezone,
    ).toBe('Asia/Kolkata')
    // A location stored without a zone reads as the site's.
    expect(
      (await runSetDonationTimezone({ location: 'annex' }, req)).timezone,
    ).toBe('America/Chicago')
    expect((await runSetDonationTimezone({}, req)).timezone).toBe(
      'America/Chicago',
    )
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
  normalizeDonationDate({
    data,
    operation,
    originalDoc,
    req,
  } as never) as Promise<{
    donatedAt?: string
  }>

describe("a donation's written day", () => {
  it('is a date the day picker or a bank export writes, and no other time', async () => {
    const { req } = reqWith({})
    const where = async (donatedAt: unknown) =>
      (await anchor({ donatedAt, timezone: 'Pacific/Auckland' }, req)).donatedAt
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

  it('is kept at noon where the donation was made', async () => {
    const { req } = reqWith({ hall: 'Pacific/Auckland' })
    expect(
      (
        await anchor(
          {
            donatedAt: '2026-12-31T12:00:00.000Z',
            timezone: 'Pacific/Auckland',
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
      timezone: 'Pacific/Auckland',
    }
    expect((await anchor(charge, req)).donatedAt).toBe(charge.donatedAt)
    const stored = {
      donatedAt: '2026-12-31T12:00:00.000Z',
      timezone: 'Pacific/Auckland',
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

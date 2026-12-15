import { describe, expect, it } from 'vitest'

import type { Access, Config } from 'payload'

import { createRegistrationAccess } from '../src/access/predicates'
import {
  reservationOptionsStore,
  resolveReservationOptions,
  type ReservationAccess,
} from '../src/options'

// Who reads a registration through the collection: its owner, whoever looks
// after bookings, and an event coordinator at the locations of their grant.

type Person = {
  bookings?: boolean
  /** Where the person coordinates events: everywhere, or these locations. */
  events?: string[] | true
  id: number
}

const config = { custom: {} } as unknown as Config
reservationOptionsStore.remember(
  config,
  resolveReservationOptions({
    access: {
      coordinateEventsAt: ({ req }) =>
        ((req.user as Person | null)?.events ?? false) as boolean,
      manageBookings: ({ req }) =>
        Boolean((req.user as Person | null)?.bookings),
    } as Partial<ReservationAccess> as ReservationAccess,
  }),
)

const asking = (user: null | Person) =>
  ({ req: { payload: { config }, user } }) as Parameters<Access>[0]

const access = createRegistrationAccess('owner')

describe("a registration's read rule", () => {
  it('is the access key `read`, beside the other three', () => {
    expect(Object.keys(access).sort()).toEqual([
      'create',
      'delete',
      'read',
      'update',
    ])
  })

  it('lets nobody in, an owner their own, and whoever looks after bookings every one', async () => {
    const read = access.read!
    expect(await read(asking(null))).toBe(false)
    expect(await read(asking({ id: 3 }))).toEqual({ owner: { equals: 3 } })
    expect(await read(asking({ bookings: true, id: 5 }))).toBe(true)
  })

  it("adds the events at a coordinator's locations to their own", async () => {
    const read = access.read!
    expect(await read(asking({ events: true, id: 7 }))).toBe(true)
    expect(await read(asking({ events: [], id: 7 }))).toEqual({
      owner: { equals: 7 },
    })
    expect(await read(asking({ events: ['loc-1', 'loc-2'], id: 7 }))).toEqual({
      or: [
        { owner: { equals: 7 } },
        { 'event.location': { in: ['loc-1', 'loc-2'] } },
      ],
    })
  })
})

import { describe, expect, it } from 'vitest'

import { applyCollectionOverride } from '@pravahaone/shared/payload'

import {
  getReservationOptions,
  resolveReservationOptions,
  STAYS_ONLY_PERMISSIONS,
} from '../src/options'

describe('the two hours', () => {
  it('default to 48 and 48', () => {
    const { deadlines } = resolveReservationOptions()
    expect(deadlines).toEqual({
      pendingStayHours: null,
      reminderHoursBefore: 48,
      selfServiceHours: 48,
    })
  })

  it('are the app’s where it gives them', () => {
    const options = {
      deadlines: { reminderHoursBefore: 72, selfServiceHours: 6 },
    }
    const { deadlines } = resolveReservationOptions(options)
    expect(deadlines).toEqual({
      pendingStayHours: null,
      reminderHoursBefore: 72,
      selfServiceHours: 6,
    })
  })

  it('are the defaults where the plugin has not run', () => {
    expect(
      getReservationOptions({ custom: {} } as never).deadlines.selfServiceHours,
    ).toBe(48)
  })
})

describe('the largest party', () => {
  it('is ten unless the app says, no limit for null, and a whole number of people above zero', () => {
    expect(resolveReservationOptions().largestParty).toBe(10)
    expect(
      resolveReservationOptions({ largestParty: null }).largestParty,
    ).toBeNull()
    expect(resolveReservationOptions({ largestParty: 6 }).largestParty).toBe(6)
    for (const people of [0, -1, 2.5]) {
      expect(() => resolveReservationOptions({ largestParty: people })).toThrow(
        /largestParty/,
      )
    }
  })
})

describe('the check-in window', () => {
  it('opens an hour before a session unless the app says, in whole minutes, zero or more', () => {
    expect(resolveReservationOptions().checkInOpensMinutesBefore).toBe(60)
    expect(
      resolveReservationOptions({ checkInOpensMinutesBefore: 0 })
        .checkInOpensMinutesBefore,
    ).toBe(0)
    for (const minutes of [-5, 1.5, Number.NaN]) {
      expect(() =>
        resolveReservationOptions({ checkInOpensMinutesBefore: minutes }),
      ).toThrow(/checkInOpensMinutesBefore/)
    }
  })
})

describe('the currency', () => {
  it('is usd unless the app says, a three-letter code in either case, kept lowercase', () => {
    expect(resolveReservationOptions().currency).toBe('usd')
    expect(resolveReservationOptions({ currency: 'EUR' }).currency).toBe('eur')
    for (const currency of ['', 'us', 'dollars', 'U$D', 'xyz']) {
      expect(() => resolveReservationOptions({ currency })).toThrow(/currency/)
    }
  })
})

describe('an app’s override', () => {
  const rooms = { slug: 'stay-rooms', fields: [] }

  it('hands back the collection as the app has it, slug kept', async () => {
    const overridden = await applyCollectionOverride(
      'reservation',
      rooms,
      ({ defaultCollection }) => ({
        ...defaultCollection,
        fields: [{ name: 'appField', type: 'text' }],
      }),
    )
    expect(overridden.slug).toBe('stay-rooms')
    expect(overridden.fields).toHaveLength(1)
    await expect(
      applyCollectionOverride('reservation', rooms, undefined),
    ).resolves.toBe(rooms)
  })

  it('refuses one that renames the collection, naming both slugs', async () => {
    await expect(
      applyCollectionOverride(
        'reservation',
        rooms,
        ({ defaultCollection }) => ({
          ...defaultCollection,
          slug: 'rooms',
        }),
      ),
    ).rejects.toThrow(/"stay-rooms" renames it "rooms"/)
  })
})

describe('an app without stays', () => {
  const yes = () => true

  it('holds the permissions only stays ask nobody’s, and tells nobody of a stay', async () => {
    const { access, notify, stays } = resolveReservationOptions({
      access: {
        manageBookings: yes,
        coordinateEventsAt: yes,
        manageEvents: yes,
        checkInGuestsAt: yes,
      },
      notify: { bookings: () => ['desk@example.test'] },
    })
    expect(stays).toBe(false)
    const req = {} as never
    expect(access.manageEvents({ req })).toBe(true)
    for (const name of STAYS_ONLY_PERMISSIONS) {
      expect(access[name]({ req }), name).toBe(false)
    }
    expect(await notify.stays({ payload: {} as never })).toEqual([])
    expect(await notify.bookings({ payload: {} as never })).toEqual([
      'desk@example.test',
    ])
  })

  it('is any app that does not ask for them', () => {
    expect(resolveReservationOptions().stays).toBe(false)
    expect(
      resolveReservationOptions({
        access: {
          manageBookings: yes,
          confirmStays: yes,
          coordinateEventsAt: yes,
          coordinateStaysAt: yes,
          manageEvents: yes,
          manageLocations: yes,
          manageStaySetup: yes,
          stayWithoutCharge: yes,
          checkInGuestsAt: yes,
        },
        notify: { bookings: () => [], stays: () => [] },
        stays: true,
      }).stays,
    ).toBe(true)
  })
})

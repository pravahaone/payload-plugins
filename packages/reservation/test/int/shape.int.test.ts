import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, getLocalI18n, getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config from '../../dev/payload.config'
import { reservationOptions } from '../../src/options'
import { reservationPlugin } from '../../src/plugin'

/**
 * The plugin's shape: the options it was given held on the
 * config with the site's roles answering its permissions, and the refusal to
 * boot without the payment plugin, which holds the card processor and the
 * inbox.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('reservationPlugin()', () => {
  it('holds the options it was given, the roles answering the app’s permissions', () => {
    const options = reservationOptions(payload)
    // Pravaha's roles answer the site's permissions: the superuser works the
    // desk, an account with no grant does not.
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    const superuser = { grants: [{ role: 'superuser' }] }
    expect(options.access.checkInGuestsAt(asking(superuser))).toBe(true)
    expect(options.access.stayWithoutCharge(asking({ grants: [] }))).toBe(false)
    expect(options.deadlines).toEqual({
      pendingStayHours: null,
      reminderHoursBefore: 48,
      selfServiceHours: 48,
    })
    // The site's member policy, read off `pravaha()`.
    expect(options.ageOfMajority).toBe(18)
    expect(options.slugs).toEqual({
      albums: 'albums',
      legalDocuments: 'legal-documents',
      media: 'media',
      posts: 'posts',
      users: 'users',
    })
  })

  it('words the panel from its namespace, the stays plugin’s strings included, each option by its stored value', async () => {
    const i18n = await getLocalI18n({ config: payload.config, language: 'en' })
    const t = i18n.t as (key: string) => string
    expect(t('reservation:events.tabEvent')).toBe('Event')
    expect(t('reservation:statuses.waitlisted')).toBe('Waitlisted')
    expect(t('reservation:pricing.settlements.onArrival')).toMatch(
      /^On arrival/,
    )
    // The stays plugin's own word for who books, as this platform says it.
    expect(t('reservation:fieldCustomer')).toBe('Member')
    // A select's options carry the stored values, worded at render time.
    const registrations = payload.collections.registrations.config
    const status = registrations.fields.find(
      (field) => fieldAffectsData(field) && field.name === 'status',
    )
    expect(
      status && 'options' in status
        ? status.options.map((option) =>
            typeof option === 'string' ? option : option.value,
          )
        : [],
    ).toEqual(['pending', 'confirmed', 'waitlisted', 'cancelled', 'attended'])
    // The group is a per-language record, the one label Payload takes as one,
    // in the languages Payload's panel has.
    expect(registrations.admin.group).toEqual({
      'bn-BD': 'অনুষ্ঠান',
      'bn-IN': 'অনুষ্ঠান',
      en: 'Events',
      es: 'Eventos',
      fr: 'Événements',
    })
  })

  it('refuses to boot without the payment plugin, naming the card processor as the reason', async () => {
    await expect(
      buildConfig({
        collections: [{ slug: 'users', auth: true, fields: [] }],
        db: postgresAdapter({ pool: { connectionString: 'postgres://x' } }),
        plugins: [
          reservationPlugin({
            access: {
              manageBookings: () => true,
              confirmStays: () => true,
              coordinateEventsAt: () => true,
              coordinateStaysAt: () => true,
              manageEvents: () => true,
              manageLocations: () => true,
              manageStaySetup: () => true,
              stayWithoutCharge: () => true,
              checkInGuestsAt: () => true,
            },
            notify: { bookings: () => [], stays: () => [] },
          }),
        ],
        secret: 'standalone',
      }),
    ).rejects.toThrow(/needs `paymentPlugin`/)
  })
})

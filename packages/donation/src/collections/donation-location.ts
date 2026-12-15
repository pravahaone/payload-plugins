import {
  APIError,
  type CollectionBeforeValidateHook,
  type FieldHook,
  type PayloadRequest,
  type RelationshipField,
} from 'payload'

import { getId, isZoneName, getSiteTimezone } from '@pravahaone/shared'
import { getInstantInZone } from '@pravahaone/shared/zones'

import { getDonationOptions } from '../options'
import { getMainLocation } from '../server/locations'
import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import type { Donation, RecurringDonation } from '../types'
import type { Location } from '../types.fallback'

/**
 * The `location` field: the location a donation is for. Revenue is counted by
 * location and a receipt prints the location's legal entity, so every
 * donation and recurring donation names one.
 */
export const donationLocationField = (): RelationshipField => ({
  name: 'location',
  type: 'relationship',
  relationTo: LOCATIONS_SLUG,
  required: true,
  index: true,
  admin: {
    description: tr('donation:location.description'),
    position: 'sidebar',
  },
})

/**
 * Sets a donation with no location to the main location: a card donation
 * whose form named none, a payment confirmed from the payments inbox, or a
 * donation entered without one. In an app with no location, the save is
 * refused as incomplete; the plugin warns of that at start-up.
 */
export const setDefaultLocation: CollectionBeforeValidateHook<
  Donation | RecurringDonation
> = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  const given =
    operation === 'create'
      ? data.location
      : (data.location ?? originalDoc?.location)
  if (given) return data
  const main = await getMainLocation(req.payload, req)
  return main ? { ...data, location: main.id } : data
}

/** A location's id as the app's database keeps it. */
type LocationId = Extract<Donation['location'], number | string>

/**
 * Returns the location of a donation the plugin records itself, from the
 * Stripe webhook or the payments inbox: the one given, else the main one.
 * Throws when the app has no location, so that Stripe retries the webhook.
 * Without the location plugin it returns `undefined`, and the write leaves the
 * field out.
 */
export const resolveDonationLocation = async (
  req: PayloadRequest,
  given?: Location['id'] | null,
): Promise<LocationId> => {
  if (!getDonationOptions(req.payload).places) return undefined as never
  if (given) return given as LocationId
  const main = await getMainLocation(req.payload, req)
  if (!main) {
    // server-string: staff at the counter and the processor's retry log read it, never a member
    throw new APIError(
      'donation: a donation cannot be recorded because the site has no location. Create one; the first is the main location.',
      409,
    )
  }
  return main.id as LocationId
}

/**
 * Returns the time zone of a donation's location, else the app's, which a
 * location stored without one reads as. Reads each location once per request.
 */
export const zoneOfPlace = async (
  req: PayloadRequest,
  location: unknown,
): Promise<string> => {
  const id = getId(location as Parameters<typeof getId>[0])
  if (id === undefined) return getSiteTimezone(req.payload)
  const asked = (req.context.donationPlaceZones ??= new Map()) as Map<
    unknown,
    Promise<string>
  >
  if (!asked.has(id)) {
    asked.set(
      id,
      req.payload
        .findByID({
          collection: LOCATIONS_SLUG,
          depth: 0,
          disableErrors: true,
          id,
          overrideAccess: true,
          req,
          select: { timezone: true },
        })
        .then(
          (place) =>
            (place as Location | null)?.timezone ||
            getSiteTimezone(req.payload),
        ),
    )
  }
  return asked.get(id)!
}

/**
 * Sets the time zone a donation's day is read in: the one given, as the
 * donor's browser gave it at checkout; else, on create or when it is cleared,
 * its location's (`zoneOfPlace`). A value that is not a time zone is replaced.
 */
export const setDonationTimezone: CollectionBeforeValidateHook<
  Donation
> = async ({ data, operation, originalDoc, req }) => {
  if (!data || isZoneName(data.timezone)) return data
  if (operation !== 'create' && data.timezone === undefined) return data
  return {
    ...data,
    timezone: await zoneOfPlace(req, data.location ?? originalDoc?.location),
  }
}

/**
 * A date that stands for a day with no time of its own: Payload's day
 * picker sends the picked day at 12:00 UTC, or at 11:30 or 11:15 UTC from
 * a browser on a half- or quarter-hour zone (it drops the fraction of the
 * hour), and a bank export's posting day arrives at 12:00 UTC.
 */
const NOON_UTC_DAY = /^(\d{4}-\d{2}-\d{2})T(?:12:00|11:30|11:15):00\.000Z$/

/** Returns the day a date entered as a day stands for; `null` for a time. */
const parseWrittenDay = (value: unknown): null | string => {
  if (typeof value !== 'string' && !(value instanceof Date)) return null
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return null
  return NOON_UTC_DAY.exec(at.toISOString())?.[1] ?? null
}

/**
 * Stores a day entered for a donation, in the panel or from a bank export, as
 * noon on that day in the donation's time zone (set first by
 * `setDonationTimezone`). At noon UTC it would be the next day east of UTC+12,
 * and the next tax year on 31 December. An unchanged date and a Stripe
 * donation's date are not moved.
 */
export const normalizeDonationDate: CollectionBeforeValidateHook<
  Donation
> = async ({ data, operation, originalDoc, req }) => {
  if (!data || (operation === 'create' && data.processorReference)) return data
  const day = parseWrittenDay(data.donatedAt)
  if (!day) return data
  if (
    originalDoc?.donatedAt &&
    new Date(originalDoc.donatedAt).getTime() ===
      new Date(data.donatedAt!).getTime()
  ) {
    return data
  }
  const zone = isZoneName(data.timezone)
    ? data.timezone
    : isZoneName(originalDoc?.timezone)
      ? originalDoc.timezone
      : await zoneOfPlace(req, data.location ?? originalDoc?.location)
  return {
    ...data,
    donatedAt: getInstantInZone(day, '12:00', zone).toISOString(),
  }
}

/**
 * Returns a donation's time zone, or for one stored without it, its
 * location's, as `setDonationTimezone` would set it now, so the receipt, the
 * annual letter, the verification page and the account page agree.
 */
export const getTimezoneWhereDonated: FieldHook<Donation> = async ({
  req,
  siblingData,
  value,
}) => (isZoneName(value) ? value : zoneOfPlace(req, siblingData?.location))

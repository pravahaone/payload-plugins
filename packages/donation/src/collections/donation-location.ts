import {
  APIError,
  type CollectionBeforeValidateHook,
  type FieldHook,
  type PayloadRequest,
  type RelationshipField,
} from 'payload'

import { idOf, isZoneName, siteZoneOf } from '@pravahaone/shared'
import { instantInZone } from '@pravahaone/shared/zones'

import { donationOptions } from '../options'
import { readMainLocation } from '../server/places'
import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import type { Donation, RecurringDonation } from '../types'
import type { Location } from '../types.fallback'

/**
 * The location a donation is for. Revenue is counted by location,
 * and a receipt prints the location's legal entity, so every donation and
 * every recurring donation names one. Not the donor's to write: only
 * `donation.manageDonations` and the card processor's webhook write a row at all.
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
 * A donation with no location assigned goes to the main location:
 * a card donation whose form named none, a payment confirmed from the inbox,
 * a typed-in row left at its default. On a site with no location at all the
 * row is refused as incomplete, which the plugin's `onInit` warns of at boot.
 */
export const defaultToMainLocation: CollectionBeforeValidateHook<
  Donation | RecurringDonation
> = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  const given =
    operation === 'create'
      ? data.location
      : (data.location ?? originalDoc?.location)
  if (given) return data
  const main = await readMainLocation(req.payload, req)
  return main ? { ...data, location: main.id } : data
}

/** A location's id as the site's database keeps it, which a row's `location` takes. */
type LocationId = Extract<Donation['location'], number | string>

/**
 * The same default for the writes this module makes itself (the card
 * processor's webhook, a donation confirmed from the payments inbox): the
 * location given, or the main one. With no location on the site at all it
 * throws, and says why: better a webhook the processor retries, and a line
 * in the log, than a donation recorded for nowhere. A site without the
 * location plugin has no `location` field, and the write leaves it out.
 */
export const donationLocationOrMain = async (
  req: PayloadRequest,
  given?: Location['id'] | null,
): Promise<LocationId> => {
  if (!donationOptions(req.payload).places) return undefined as never
  if (given) return given as LocationId
  const main = await readMainLocation(req.payload, req)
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
 * The zone of the place a gift was given at: its location's, else the
 * site's, the zone a location stored without one reads as. Asked once per
 * location in a request.
 */
export const zoneOfPlace = async (
  req: PayloadRequest,
  location: unknown,
): Promise<string> => {
  const id = idOf(location as Parameters<typeof idOf>[0])
  if (id === undefined) return siteZoneOf(req.payload)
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
          select: { timeZone: true },
        })
        .then(
          (place) =>
            (place as Location | null)?.timeZone || siteZoneOf(req.payload),
        ),
    )
  }
  return asked.get(id)!
}

/**
 * The zone a donation's day is read in: the one it was given with when
 * that is a zone, as the donor's browser says it at checkout; else, on
 * creation or when it is cleared, its place's (`zoneOfPlace`), for a gift
 * taken in person, reported or typed in. A value naming no zone is dropped.
 */
export const zoneWhereGiven: CollectionBeforeValidateHook<Donation> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data || isZoneName(data.timeZone)) return data
  if (operation !== 'create' && data.timeZone === undefined) return data
  return {
    ...data,
    timeZone: await zoneOfPlace(req, data.location ?? originalDoc?.location),
  }
}

/**
 * A date that stands for a day with no time of its own: Payload's day
 * picker sends the picked day at 12:00 UTC, or at 11:30 or 11:15 UTC from
 * a browser on a half- or quarter-hour zone (it drops the fraction of the
 * hour), and a bank export's posting day arrives at 12:00 UTC.
 */
const NOON_UTC_DAY = /^(\d{4}-\d{2}-\d{2})T(?:12:00|11:30|11:15):00\.000Z$/

/** The day a date written as a day stands for; nothing for a time of day. */
const writtenDayOf = (value: unknown): null | string => {
  if (typeof value !== 'string' && !(value instanceof Date)) return null
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return null
  return NOON_UTC_DAY.exec(at.toISOString())?.[1] ?? null
}

/**
 * A day written for a gift, typed in the panel or posted in a bank export,
 * is stored as noon on that day in the gift's zone (`zoneWhereGiven`, which
 * runs first). Kept at noon UTC, it is already the next day east of
 * UTC+12, and the next tax year on 31 December. A day left as it was, and
 * the processor's own record of a charge, are not moved.
 */
export const dayWhereGiven: CollectionBeforeValidateHook<Donation> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data || (operation === 'create' && data.processorReference)) return data
  const day = writtenDayOf(data.donatedAt)
  if (!day) return data
  if (
    originalDoc?.donatedAt &&
    new Date(originalDoc.donatedAt).getTime() ===
      new Date(data.donatedAt!).getTime()
  ) {
    return data
  }
  const zone = isZoneName(data.timeZone)
    ? data.timeZone
    : isZoneName(originalDoc?.timeZone)
      ? originalDoc.timeZone
      : await zoneOfPlace(req, data.location ?? originalDoc?.location)
  return {
    ...data,
    donatedAt: instantInZone(day, '12:00', zone).toISOString(),
  }
}

/**
 * A gift stored without a zone reads as its place's, the zone
 * `zoneWhereGiven` would stamp it with now, so its receipt, the annual
 * letter, the verify page and the account page read one zone.
 */
export const readZoneWhereGiven: FieldHook<Donation> = async ({
  req,
  siblingData,
  value,
}) => (isZoneName(value) ? value : zoneOfPlace(req, siblingData?.location))

import {
  isolateObjectProperty,
  type PayloadRequest,
  type TypedLocale,
} from 'payload'

import { getId } from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import type { SessionDays } from '../lib/session-days'
import {
  EVENTS_SLUG,
  LOCATIONS_SLUG,
  REGISTRATIONS_SLUG,
  type RESERVATIONS_SLUG,
} from '../slugs'

type Collection = typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG

/**
 * Returns the name of who made the booking: the member, or the guest staff
 * booked it for.
 */
export const getBookerName = async (
  req: PayloadRequest,
  collection: Collection,
  id: number | string,
): Promise<string> => {
  const booking = (await req.payload.findByID({
    collection,
    depth: 1,
    id,
    overrideAccess: true,
    populate: { users: { familyName: true, givenName: true, name: true } },
    req,
    select: { customer: true, guest: true } as never,
  })) as {
    customer?: null | {
      familyName?: null | string
      givenName?: null | string
      name?: null | string
    }
    guest?: null | { name?: null | string }
  }
  const member = typeof booking.customer === 'object' ? booking.customer : null
  return (
    member?.name?.trim() ||
    [member?.givenName, member?.familyName].filter(Boolean).join(' ') ||
    booking.guest?.name?.trim() ||
    ''
  )
}

/**
 * A location as the linked view names it: its name in the request's language
 * and its time zone.
 */
type Place = { id: number | string; name: string; timezone: null | string }

const placeOf = (value: unknown): null | Place => {
  if (!value || typeof value !== 'object') return null
  const place = value as {
    id: number | string
    name?: unknown
    timezone?: unknown
  }
  return {
    id: place.id,
    name: typeof place.name === 'string' ? place.name : '',
    timezone: typeof place.timezone === 'string' ? place.timezone : null,
  }
}

type Row = {
  account?: unknown
  ageGroup?: null | string
  gender?: null | string
  id?: null | string
  name?: null | string
  needsBed?: boolean | null
}

type Session = SessionDays & {
  endTime?: null | string
  label?: null | string
  session?: null | string
  startTime?: null | string
}

type Stored = {
  endTime?: null | string
  event?: unknown
  id: number | string
  location?: unknown
  party?: null | Row[]
  sessions?: null | Session[]
  startTime?: null | string
  status?: null | string
}

/**
 * The fields a linked view is read from, at depth 0. The booking is read with
 * `overrideAccess`, so this list is all it reads: the money, the ticket, the
 * codes and the notes stay in the database, and the party members that are not
 * the reader are dropped below.
 */
const REGISTRATION_SELECT = {
  endTime: true,
  event: true,
  party: true,
  sessions: true,
  startTime: true,
  status: true,
} as const
const STAY_SELECT = {
  endTime: true,
  location: true,
  party: true,
  startTime: true,
  status: true,
} as const

/** Returns a session the registration covers, as the linked view shows it. */
const getLinkedSessionView = (session: Session) => ({
  endTime: session.endTime ?? null,
  firstDay: session.firstDay ?? null,
  label: session.label ?? null,
  lastDay: session.lastDay ?? null,
  session: session.session ?? null,
  startTime: session.startTime ?? null,
})

/** Returns the reader's own party member, as the linked view shows it. */
const getLinkedPartyRow = (row: Row) => ({
  account: getId(row.account) ?? null,
  ageGroup: row.ageGroup ?? '',
  gender: row.gender ?? '',
  id: row.id ?? null,
  name: row.name ?? '',
  ...(typeof row.needsBed === 'boolean' ? { needsBed: row.needsBed } : {}),
})

/**
 * Returns the named locations by id, with their names and time zones; none
 * where the app has no locations.
 */
const getPlacesById = async (
  req: PayloadRequest,
  ids: unknown[],
  locale: string,
): Promise<Map<string, Place>> => {
  const wanted = [
    ...new Set(ids.map((id) => getId(id)).filter((id) => id != null)),
  ]
  if (wanted.length === 0 || !req.payload.collections[LOCATIONS_SLUG]) {
    return new Map()
  }
  const { docs } = (await req.payload.find({
    collection: LOCATIONS_SLUG,
    depth: 0,
    locale: locale as TypedLocale,
    overrideAccess: true,
    pagination: false,
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    select: { name: true, timezone: true } as never,
    where: { id: { in: wanted } },
  })) as unknown as { docs: { id: number | string }[] }
  return new Map(docs.map((doc) => [String(doc.id), placeOf(doc) as Place]))
}

/** Returns the named events by id, with their titles and locations. */
const getEventsById = async (
  req: PayloadRequest,
  ids: unknown[],
  locale: string,
) => {
  const wanted = [
    ...new Set(ids.map((id) => getId(id)).filter((id) => id != null)),
  ]
  if (wanted.length === 0) return new Map<string, LinkedEvent>()
  const { docs } = (await req.payload.find({
    collection: EVENTS_SLUG,
    depth: 0,
    locale: locale as TypedLocale,
    overrideAccess: true,
    pagination: false,
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    select: { location: true, title: true },
    where: { id: { in: wanted } },
  })) as unknown as {
    docs: { id: number | string; location?: unknown; title?: unknown }[]
  }
  const places = await getPlacesById(
    req,
    docs.map((doc) => doc.location),
    locale,
  )
  return new Map<string, LinkedEvent>(
    docs.map((doc) => [
      String(doc.id),
      {
        id: doc.id,
        location: places.get(String(getId(doc.location))) ?? null,
        title: typeof doc.title === 'string' ? doc.title : '',
      },
    ]),
  )
}

/** An event as the linked view names it: its title and its location. */
type LinkedEvent = {
  id: number | string
  location: null | Place
  title: string
}

/**
 * Returns the bookings others made with `userId` as a linked guest, latest
 * first, as that person may see them: the event or the location, the times, the
 * sessions a registration covers, the status, their own party entries, and who
 * made it (`registeredBy`), named in `locale`. Read with `overrideAccess` and a
 * fixed `select` and `where`, so nothing the caller sends can reach a field the
 * view leaves out. Their own bookings are not included.
 */
export const getLinkedBookings = async (
  req: PayloadRequest,
  collection: Collection,
  userId: number | string,
  locale: string,
) => {
  const { docs } = (await req.payload.find({
    collection,
    depth: 0,
    locale: locale as TypedLocale,
    overrideAccess: true,
    pagination: false,
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    select: (collection === REGISTRATIONS_SLUG
      ? REGISTRATION_SELECT
      : STAY_SELECT) as never,
    sort: '-startTime',
    where: {
      and: [
        { 'party.account': { equals: userId } },
        { customer: { not_equals: userId } },
      ],
    },
  })) as unknown as { docs: Stored[] }
  const me = String(userId)
  const events =
    collection === REGISTRATIONS_SLUG
      ? await getEventsById(
          req,
          docs.map((doc) => doc.event),
          locale,
        )
      : null
  const places =
    collection === REGISTRATIONS_SLUG
      ? null
      : await getPlacesById(
          req,
          docs.map((doc) => doc.location),
          locale,
        )
  return Promise.all(
    docs.map(async (doc) => ({
      endTime: doc.endTime ?? null,
      id: doc.id,
      ...(events
        ? {
            event: events.get(String(getId(doc.event))) ?? null,
            sessions: (doc.sessions ?? []).map(getLinkedSessionView),
          }
        : { location: places?.get(String(getId(doc.location))) ?? null }),
      party: (doc.party ?? [])
        .filter((row) => String(getId(row.account)) === me)
        .map(getLinkedPartyRow),
      registeredBy: await getBookerName(req, collection, doc.id),
      startTime: doc.startTime ?? null,
      status: doc.status ?? null,
    })),
  )
}

/**
 * Returns the reader of one collection's linked bookings for a person's data
 * export, in the request's language: what `custom.exportWith` on a party
 * member's `account` reads instead of the collection's own read access.
 */
export const createLinkedBookingsExport =
  (collection: Collection) =>
  ({ req, userId }: { req: PayloadRequest; userId: number | string }) =>
    getLinkedBookings(
      req,
      collection,
      userId,
      isSiteLocale(req.payload, req.locale)
        ? req.locale
        : getDefaultLocale(req.payload),
    )

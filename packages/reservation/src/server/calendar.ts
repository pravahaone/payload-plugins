import { APIError, type Payload, type TypedLocale } from 'payload'

import {
  formatMessage,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'

import { buildIcsCalendar, type CalendarEntry } from '../lib/ics'
import { buildEventPath } from '../lib/routes'
import { getReservationMessages, type ReservationMessages } from '../messages'
import { LOCATIONS_SLUG } from '../slugs'
import { createEventServer } from './events'
import { getLocationTimezone } from './time-zone'

/** A calendar file as a route answers with it: the text and its name. */
export type Calendar = {
  entries: readonly CalendarEntry[]
  /** The iCalendar text. */
  ics: string
  /** What the subscriber's calendar shows for it; one event's file omits it. */
  name: string
}

/**
 * Returns the app's published events as a calendar, or one location's, or one
 * event's, read as an anonymous visitor would, so the response may be cached.
 * It is named after the app (as the emails print it) and the location, or after
 * the one event. An unpublished event has no entries, which its route answers
 * as not found. Throws a 404 for a location a visitor finds no page of, which
 * a subscriber's calendar reports, where an empty one would drop every event.
 */
export const getCalendar = async (
  payload: Payload,
  {
    event,
    locale,
    location,
  }: {
    /** One event's slug, for its own file. */
    event?: string
    locale: string
    /** A location's slug, for its calendar. */
    location?: string
  },
): Promise<Calendar> => {
  const place = location
    ? await payload.findOne({
        collection: LOCATIONS_SLUG,
        depth: 0,
        locale: locale as TypedLocale,
        overrideAccess: false,
        where: { slug: { equals: location } },
      })
    : undefined
  if (location && !place) {
    // server-string: a calendar client fetches the file; no page shows it
    throw new APIError('No such location.', 404)
  }
  const entries = await createEventServer(() =>
    Promise.resolve(payload),
  ).getCalendarEntries({
    event,
    locale,
    location,
    pageUrl: (slug) =>
      `${payload.config.serverURL}${buildEventPath(locale, slug)}`,
  })
  const { site } = await buildSiteEmailContext(payload, locale)
  const strings = (
    (await getReservationMessages(locale)) as ReservationMessages
  ).reservation.calendar
  const name = event
    ? (entries[0]?.summary ?? site.name)
    : place
      ? formatMessage(locale, strings.nameLocation, {
          location: place.name as string,
          site: site.name,
        })
      : formatMessage(locale, strings.name, { site: site.name })
  // Outlook opens a file with a calendar's name as a calendar of its own, not
  // as an event to save.
  const ics = buildIcsCalendar({
    // Some calendars give no other sign of an event's cancellation.
    entries: entries.map((entry) =>
      entry.cancelled
        ? {
            ...entry,
            summary: formatMessage(locale, strings.cancelled, {
              event: entry.summary,
            }),
          }
        : entry,
    ),
    name: event ? undefined : name,
    timezone: getLocationTimezone(payload, place),
  })
  return { entries, ics, name }
}

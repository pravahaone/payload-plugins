import type { Payload } from 'payload'

import {
  formatMessage,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'

import { buildIcsCalendar, type CalendarEntry } from '../lib/ics'
import { buildEventPath } from '../lib/routes'
import { getReservationMessages, type ReservationMessages } from '../messages'
import { createEventServer } from './events'

/** A calendar file as a route answers with it: the text and its name. */
export type Calendar = {
  entries: readonly CalendarEntry[]
  /** The iCalendar text. */
  ics: string
  /** What the subscriber's calendar shows for it. */
  name: string
}

/**
 * Returns the app's published events as a calendar, or one location's, or one
 * event's, read as an anonymous visitor would, so the response may be cached.
 * It is named after the app (as the emails print it) and the location, or after
 * the one event. An unpublished event has no entries, which its route answers
 * as not found.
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
    : location
      ? formatMessage(locale, strings.nameLocation, {
          location: entries[0]?.location ?? location,
          site: site.name,
        })
      : formatMessage(locale, strings.name, { site: site.name })
  return { entries, ics: buildIcsCalendar({ entries, name }), name }
}

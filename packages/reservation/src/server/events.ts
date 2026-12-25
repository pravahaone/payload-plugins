import type { Payload, TypedLocale, Where } from 'payload'

import { buildEntryDescription } from '../lib/entry-description'
import { getEventVenue } from '../lib/get-event-venue'
import type { CalendarEntry } from '../lib/ics'
import { EVENTS_SLUG } from '../slugs'
import type { Event, EventSession } from '../types'
import { getLocationTimezone } from './time-zone'

/**
 * Builds the calendar entry of one session of an event, for the published
 * calendars and for the file in a registration's email. Its `uid` stays the
 * same when the session moves, so a calendar updates the entry it has.
 */
export const buildSessionEntry = (
  payload: Payload,
  event: Event,
  session: Pick<
    EventSession,
    'endTime' | 'firstDay' | 'id' | 'label' | 'lastDay' | 'place' | 'startTime'
  >,
  { locale, url }: { locale: string; url: string },
): CalendarEntry => ({
  cancelled: Boolean(event.cancelled),
  description: buildEntryDescription(event.description as never, url, locale),
  end: session.endTime,
  firstDay: session.firstDay,
  lastDay: session.lastDay,
  location:
    [session.place, getEventVenue(event).heldAt].filter(Boolean).join(', ') ||
    undefined,
  modified: event.updatedAt,
  start: session.startTime,
  summary: session.label ? `${event.title}: ${session.label}` : event.title,
  timezone: getLocationTimezone(payload, event.location),
  // A day nobody registers for, such as a holiday, blocks no one's time.
  transparent: Boolean(session.firstDay) && event.registrationOpen === false,
  uid: `event-${event.id}-${session.id ?? session.startTime}@pravaha`,
  url,
})

/**
 * Creates the public event readers, bound once to the app's Payload. Every
 * reader sees published events only, as an anonymous visitor would; the pages
 * that use them are dynamic, since the seats left change with every
 * registration.
 */
export const createEventServer = (getPayload: () => Promise<Payload>) => {
  /**
   * Returns every published event with a session still to come, soonest
   * first.
   */
  const getUpcomingEvents = async (locale: string): Promise<Event[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: EVENTS_SLUG,
      locale: locale as TypedLocale,
      depth: 1,
      draft: false,
      limit: 0,
      overrideAccess: false,
      pagination: false,
      where: { 'sessions.endTime': { greater_than: new Date().toISOString() } },
    })
    return (result.docs as Event[]).sort(
      (a, b) => firstStart(a).getTime() - firstStart(b).getTime(),
    )
  }

  /** Returns one published event by slug, or `null`. */
  const getEventBySlug = async ({
    locale,
    slug,
  }: {
    locale: string
    slug: string
  }): Promise<Event | null> => {
    const payload = await getPayload()
    const result = await payload.findOne({
      collection: EVENTS_SLUG,
      locale: locale as TypedLocale,
      depth: 1,
      draft: false,
      overrideAccess: false,
      where: { slug: { equals: slug } },
    })
    return result as Event | null
  }

  /**
   * Returns the calendar entries a phone or a computer subscribes to: every
   * published event with a session still to come or ended within the last
   * month, or one location's, or one event's for "Add to calendar". Each
   * session is an entry; a cancelled event's sessions are sent as cancelled
   * (`STATUS:CANCELLED`), which each calendar shows in its own way.
   */
  const getCalendarEntries = async ({
    event,
    locale,
    location,
    pageUrl,
  }: {
    /** One event's slug, for its own file. */
    event?: string
    locale: string
    /** A location's slug, for its calendar. */
    location?: string
    /** The absolute URL of an event's page, from its slug. */
    pageUrl: (slug: string) => string
  }): Promise<CalendarEntry[]> => {
    const payload = await getPayload()
    const since = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString()
    const conditions: Where[] = [{ endTime: { greater_than: since } }]
    if (event) conditions.push({ slug: { equals: event } })
    if (location) conditions.push({ 'location.slug': { equals: location } })
    const result = await payload.find({
      collection: EVENTS_SLUG,
      locale: locale as TypedLocale,
      depth: 1,
      draft: false,
      limit: 0,
      overrideAccess: false,
      pagination: false,
      sort: 'startTime',
      where: { and: conditions },
    })
    return (result.docs as Event[]).flatMap((doc) =>
      (doc.sessions ?? []).map((session) =>
        buildSessionEntry(payload, doc, session, {
          locale,
          url: pageUrl(doc.slug),
        }),
      ),
    )
  }

  return {
    getCalendarEntries,
    getEventBySlug,
    getUpcomingEvents,
  }
}

/** Returns the start of an event's earliest session. */
const firstStart = (event: Pick<Event, 'sessions'>): Date =>
  new Date(
    Math.min(
      ...(event.sessions ?? []).map((session) =>
        new Date(session.startTime).getTime(),
      ),
    ),
  )

import type { Payload, TypedLocale, Where } from 'payload'

import type { CalendarEntry } from '../lib/ics'
import { defaultLocaleOf } from '../locales'
import { EVENTS_SLUG } from '../slugs'
import type { Event } from '../types'
import { placeZone } from './time-zone'

/**
 * Creates the public event readers, bound once to the app's Payload. Every
 * reader sees published events only, as an anonymous visitor would; the pages
 * that use them are dynamic, since the seats left change with every
 * registration.
 */
export const eventServer = (getPayload: () => Promise<Payload>) => {
  const localeArgs = (payload: Payload, locale: string) => ({
    fallbackLocale: defaultLocaleOf(payload) as TypedLocale,
    locale: locale as TypedLocale,
  })

  /** Published events with a session still to come, soonest first. */
  const getUpcomingEvents = async (locale: string): Promise<Event[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: EVENTS_SLUG,
      ...localeArgs(payload, locale),
      depth: 1,
      draft: false,
      limit: 100,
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
    const result = await payload.find({
      collection: EVENTS_SLUG,
      ...localeArgs(payload, locale),
      depth: 1,
      draft: false,
      limit: 1,
      overrideAccess: false,
      pagination: false,
      where: { slug: { equals: slug } },
    })
    return (result.docs[0] as Event | undefined) ?? null
  }

  /**
   * Returns the calendar entries a phone or a computer subscribes to: every
   * published event with a session still to come or ended within the last
   * month, or one location's, or one event's for "Add to calendar". Each
   * session is an entry; a cancelled event's sessions are sent as cancelled,
   * not dropped, or the subscriber's calendar keeps them.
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
      ...localeArgs(payload, locale),
      depth: 1,
      draft: false,
      limit: 500,
      overrideAccess: false,
      pagination: false,
      sort: 'startTime',
      where: { and: conditions },
    })
    return (result.docs as Event[]).flatMap((doc) => {
      const where =
        (doc.location && typeof doc.location === 'object'
          ? doc.location.name
          : undefined) ??
        doc.venue ??
        undefined
      return (doc.sessions ?? []).map((session) => ({
        cancelled: Boolean(doc.cancelled),
        end: session.endTime,
        location:
          [session.place, where].filter(Boolean).join(', ') || undefined,
        modified: doc.updatedAt,
        start: session.startTime,
        summary: session.label ? `${doc.title}: ${session.label}` : doc.title,
        timeZone: placeZone(payload, doc.location),
        uid: `event-${doc.id}-${session.id ?? session.startTime}@pravaha`,
        url: pageUrl(doc.slug),
      }))
    })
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

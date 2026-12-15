import ical, {
  ICalCalendarMethod,
  ICalEventStatus,
  type ICalTimezone,
} from 'ical-generator'
import { tzlib_get_ical_block } from 'timezones-ical-library'

import { toZonedTime } from '@pravahaone/shared/zones'

/** One entry of a calendar: a session of an event. */
export type CalendarEntry = {
  /**
   * Written as `STATUS:CANCELLED`, so a subscribed calendar drops it rather
   * than keeping it.
   */
  cancelled?: boolean
  description?: string
  end: string
  location?: string
  /**
   * When the entry last changed, for `LAST-MODIFIED`; the calendar's own time
   * where not given.
   */
  modified?: string
  start: string
  summary: string
  /** The IANA time zone of the location it happens at. */
  timezone?: null | string
  uid: string
  /** The event page's absolute URL. */
  url?: string
}

/**
 * The time zone generator that writes each zone's VTIMEZONE
 * (`timezones-ical-library`, current rules) under the name the events give it:
 * the library answers an old alias (`Asia/Calcutta`) with its current name, and
 * a `TZID` must match. The calendar has no zone of its own, so an entry without
 * one stays in UTC.
 */
const ZONES: ICalTimezone = {
  generator: (zone) => {
    const [block] = tzlib_get_ical_block(zone)
    return block
      ? block.replace(/^(TZID|X-LIC-LOCATION):.*$/gm, `$1:${zone}`)
      : null
  },
  name: null,
}

/**
 * Returns an instant as the calendar writes it: in its time zone, or in UTC.
 */
const at = (instant: string, timezone?: null | string): Date =>
  timezone ? toZonedTime(instant, timezone) : new Date(instant)

/**
 * Builds an iCalendar file of entries, for a subscription or one event's "Add
 * to calendar"; `name` is what the subscriber's calendar shows. Built with
 * `ical-generator`, which folds lines and escapes text as RFC 5545 requires.
 *
 * A time is written in its location's zone with `TZID`, so a calendar keeps a
 * session at 7 pm in Lisbon when the clocks change; with no zone, in UTC. Each
 * zone named carries its VTIMEZONE, without which Outlook reads no IANA name.
 */
export const buildIcsCalendar = ({
  entries,
  name,
  now = new Date().toISOString(),
}: {
  entries: readonly CalendarEntry[]
  name: string
  now?: string
}): string => {
  const calendar = ical({
    method: ICalCalendarMethod.PUBLISH,
    name,
    scale: 'GREGORIAN',
    timezone: ZONES,
  })
  for (const entry of entries) {
    calendar.createEvent({
      description: entry.description,
      end: at(entry.end, entry.timezone),
      id: entry.uid,
      lastModified: entry.modified ? new Date(entry.modified) : null,
      location: entry.location,
      stamp: new Date(now),
      start: at(entry.start, entry.timezone),
      status: entry.cancelled
        ? ICalEventStatus.CANCELLED
        : ICalEventStatus.CONFIRMED,
      summary: entry.summary,
      timezone: entry.timezone || null,
      url: entry.url,
    })
  }
  return calendar.toString()
}

/**
 * Builds one calendar event as an iCalendar file, for the confirmation a guest
 * receives. Times are written as in {@link buildIcsCalendar}.
 */
export const buildIcsEvent = ({
  description,
  end,
  location,
  start,
  summary,
  timezone,
  uid,
}: {
  description?: string
  end: string
  location?: string
  start: string
  summary: string
  /** The IANA time zone of the location it happens at. */
  timezone?: null | string
  uid: string
}): string => {
  const calendar = ical({
    timezone: ZONES,
  })
  calendar.createEvent({
    description,
    end: at(end, timezone),
    id: uid,
    location,
    start: at(start, timezone),
    summary,
    timezone: timezone || null,
  })
  return calendar.toString()
}

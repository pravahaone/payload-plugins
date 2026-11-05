import ical, {
  ICalCalendarMethod,
  ICalEventStatus,
  type ICalTimezone,
} from 'ical-generator'
import { tzlib_get_ical_block } from 'timezones-ical-library'

import { onZoneClock } from '@pravahaone/shared/zones'

/*
 * iCalendar through `ical-generator`, which folds lines by the octets
 * RFC 5545 counts and escapes text: one event for the confirmation a guest
 * receives (`icsEvent`), a calendar of many for a subscription (`icsCalendar`).
 * A time at a place is written on that place's clock, `TZID` naming its
 * zone, so a calendar keeps a session at 7 pm in
 * Lisbon when its clocks change; with no zone, in UTC. Each zone named
 * carries its VTIMEZONE, the rules RFC 5545 asks for beside a `TZID`:
 * Outlook reads no IANA name without them.
 */

/** One entry of a calendar: a session of an event. */
export type CalendarEntry = {
  /** Said as `STATUS:CANCELLED`, so a subscribed calendar drops it rather than keeping it. */
  cancelled?: boolean
  description?: string
  end: string
  location?: string
  /** When the entry last changed, for `LAST-MODIFIED`; the calendar's own time where unsaid. */
  modified?: string
  start: string
  summary: string
  /** The zone of the place it happens at, an IANA name. */
  timeZone?: null | string
  uid: string
  /** Absolute, the event's page. */
  url?: string
}

/**
 * Writes each zone's VTIMEZONE (`timezones-ical-library`, current rules)
 * under the name the events give it: the library answers an old alias
 * (`Asia/Calcutta`) with its current name, and a `TZID` must match. No
 * zone of the calendar's own, so an entry without one stays in UTC.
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

/** An instant as the calendar writes it: on its zone's clock, or in UTC. */
const at = (instant: string, timeZone?: null | string): Date =>
  timeZone ? onZoneClock(instant, timeZone) : new Date(instant)

/**
 * A calendar of entries, for a subscription or one event's "Add to
 * calendar". `name` is what the subscriber's calendar shows for it.
 */
export const icsCalendar = ({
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
      end: at(entry.end, entry.timeZone),
      id: entry.uid,
      lastModified: entry.modified ? new Date(entry.modified) : null,
      location: entry.location,
      stamp: new Date(now),
      start: at(entry.start, entry.timeZone),
      status: entry.cancelled
        ? ICalEventStatus.CANCELLED
        : ICalEventStatus.CONFIRMED,
      summary: entry.summary,
      timezone: entry.timeZone || null,
      url: entry.url,
    })
  }
  return calendar.toString()
}

/**
 * Builds one calendar event as an iCalendar file, for the confirmation a guest
 * receives. Times are written as in {@link buildIcsCalendar}.
 */
export const icsEvent = ({
  description,
  end,
  location,
  start,
  summary,
  timeZone,
  uid,
}: {
  description?: string
  end: string
  location?: string
  start: string
  summary: string
  /** The IANA time zone of the location it happens at. */
  timeZone?: null | string
  uid: string
}): string => {
  const calendar = ical({
    timezone: ZONES,
  })
  calendar.createEvent({
    description,
    end: at(end, timeZone),
    id: uid,
    location,
    start: at(start, timeZone),
    summary,
    timezone: timeZone || null,
  })
  return calendar.toString()
}

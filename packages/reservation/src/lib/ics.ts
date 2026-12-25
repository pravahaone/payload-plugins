import ical, {
  type ICalEventData,
  ICalEventStatus,
  ICalEventTransparency,
  type ICalTimezone,
} from 'ical-generator'
import { tzlib_get_ical_block } from 'timezones-ical-library'

import { toZonedTime } from '@pravahaone/shared/zones'

import { getSessionDays, type SessionDays } from './session-days'

/** One entry of a calendar: a session of an event. */
export type CalendarEntry = SessionDays & {
  /**
   * Written as `STATUS:CANCELLED`. A calendar may strike the entry through,
   * hide it or show no sign of it.
   */
  cancelled?: boolean
  description?: string
  end: string
  location?: string
  /**
   * When the entry last changed, for `LAST-MODIFIED` and `DTSTAMP`; `DTSTAMP`
   * is `now` where not given.
   */
  modified?: string
  start: string
  summary: string
  /** The IANA time zone of the location it happens at. */
  timezone?: null | string
  /** Written as free time (`TRANSP:TRANSPARENT`), which blocks nobody's day. */
  transparent?: boolean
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

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Returns an entry's start and end as the calendar writes them: both times, or
 * for an all-day one its dates (RFC 5545, 3.6.1), the end being the day after
 * the last. `ical-generator` reads a date in UTC.
 */
const buildSpan = ({
  end,
  firstDay,
  lastDay,
  start,
  timezone,
}: Pick<
  CalendarEntry,
  'end' | 'firstDay' | 'lastDay' | 'start' | 'timezone'
>): Pick<ICalEventData, 'allDay' | 'end' | 'start' | 'timezone'> => {
  const days = getSessionDays([{ firstDay, lastDay }])
  return days
    ? {
        allDay: true,
        end: new Date(Date.parse(days.last) + DAY_MS),
        start: new Date(days.first),
      }
    : {
        end: at(end, timezone),
        start: at(start, timezone),
        timezone: timezone || null,
      }
}

/**
 * Builds an iCalendar file of entries, for a subscription, one event's "Add
 * to calendar" or a registration's email; `name` is what the subscriber's calendar shows, and one
 * event's file has none. A named calendar asks to be read again every hour.
 * Built with `ical-generator`, which folds lines and escapes text as RFC 5545
 * requires.
 *
 * A time is written in its location's zone with `TZID`, so a calendar keeps a
 * session at 7 pm in Lisbon when the clocks change; with no zone, in UTC. An
 * all-day session is written as dates, which have no zone. Each zone named
 * carries its VTIMEZONE, without which Outlook reads no IANA name.
 */
export const buildIcsCalendar = ({
  entries,
  name,
  now = new Date().toISOString(),
  timezone,
}: {
  entries: readonly CalendarEntry[]
  name?: string
  now?: string
  /** The zone a calendar without entries names, since it may not be empty. */
  timezone?: string
}): string => {
  const calendar = ical({
    ...(name ? { name, ttl: 60 * 60 } : {}),
    scale: 'GREGORIAN',
    timezone:
      entries.length === 0 && timezone ? { ...ZONES, name: timezone } : ZONES,
  })
  for (const entry of entries) {
    calendar.createEvent({
      description: entry.description,
      ...buildSpan(entry),
      id: entry.uid,
      lastModified: entry.modified ? new Date(entry.modified) : null,
      location: entry.location,
      stamp: new Date(entry.modified ?? now),
      status: entry.cancelled
        ? ICalEventStatus.CANCELLED
        : ICalEventStatus.CONFIRMED,
      summary: entry.summary,
      transparency: entry.transparent
        ? ICalEventTransparency.TRANSPARENT
        : null,
      url: entry.url,
    })
  }
  return calendar.toString()
}

/**
 * Builds one calendar event as an iCalendar file, for the confirmation of a
 * stay. Times are written as in {@link buildIcsCalendar}.
 */
export const buildIcsEvent = ({
  description,
  location,
  summary,
  uid,
  ...span
}: SessionDays & {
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
    ...buildSpan(span),
    id: uid,
    location,
    summary,
  })
  return calendar.toString()
}

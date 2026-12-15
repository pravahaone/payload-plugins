import { getDayInZone } from '@pravahaone/shared/zones'

const DAY = 24 * 60 * 60 * 1000

/**
 * Returns the nights an event's lodging covers for the sessions attended,
 * as calendar days (`YYYY-MM-DD`): from the day of the first session to
 * the day after the last, each in `timeZone`, so an evening session books
 * the night of its own day. Both are empty when no session
 * is given. The caller passes the zone the server reads the event in: its
 * location's, else the app's `admin.timezones.defaultTimezone`; without
 * one the days are read in UTC.
 */
export const getEventNights = (
  sessions: readonly { endTime: string; startTime: string }[],
  timeZone?: null | string,
): { checkIn: string; checkOut: string } => {
  if (sessions.length === 0) return { checkIn: '', checkOut: '' }
  const starts = sessions.map(({ startTime }) =>
    getDayInZone(startTime, timeZone),
  )
  const ends = sessions.map(({ endTime }) => getDayInZone(endTime, timeZone))
  const lastDay = Date.parse(`${ends.sort().at(-1)}T00:00:00Z`)
  return {
    checkIn: starts.sort()[0]!,
    checkOut: new Date(lastDay + DAY).toISOString().slice(0, 10),
  }
}

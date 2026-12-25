import { getDayInZone } from '@pravahaone/shared/zones'

const DAY = 24 * 60 * 60 * 1000

/** Returns the first and last calendar day of the sessions in `timeZone`. */
export const getEventDays = (
  sessions: readonly { endTime: string; startTime: string }[],
  timeZone?: null | string,
): { first: string; last: string } => ({
  first:
    sessions
      .map(({ startTime }) => getDayInZone(startTime, timeZone))
      .sort()[0] ?? '',
  last:
    sessions
      .map(({ endTime }) => getDayInZone(endTime, timeZone))
      .sort()
      .at(-1) ?? '',
})

/**
 * Returns the nights an event's lodging covers for the sessions attended,
 * as calendar days (`YYYY-MM-DD`): from the day of the first session to
 * the day after the last, each in `timeZone`, so an evening session books
 * the night of its own day; with `lastNight` `'before'`, to the last day
 * itself where the sessions span more than one day. Both are empty when no
 * session is given. The caller passes the zone the server reads the event
 * in: its location's, else the app's `admin.timezones.defaultTimezone`;
 * without one the days are read in UTC.
 */
export const getEventNights = (
  sessions: readonly { endTime: string; startTime: string }[],
  timeZone?: null | string,
  lastNight?: 'after' | 'before' | null,
): { checkIn: string; checkOut: string } => {
  if (sessions.length === 0) return { checkIn: '', checkOut: '' }
  const { first: checkIn, last } = getEventDays(sessions, timeZone)
  if (lastNight === 'before' && last > checkIn)
    return { checkIn, checkOut: last }
  const lastDay = Date.parse(`${last}T00:00:00Z`)
  return {
    checkIn,
    checkOut: new Date(lastDay + DAY).toISOString().slice(0, 10),
  }
}

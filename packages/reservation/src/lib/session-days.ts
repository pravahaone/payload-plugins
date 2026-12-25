import { formatDateTime, formatDateTimeRange } from '@pravahaone/shared'

/** A session's days, which an all-day one alone has. */
export type SessionDays = {
  firstDay?: null | string
  lastDay?: null | string
}

/**
 * Returns the first and the last calendar day (`YYYY-MM-DD`) of all-day
 * sessions; undefined where one has hours, or none is given. They are days,
 * not moments, so no time zone moves them.
 */
export const getSessionDays = (
  sessions: readonly SessionDays[],
): undefined | { first: string; last: string } => {
  const first: string[] = []
  const last: string[] = []
  for (const { firstDay, lastDay } of sessions) {
    if (!firstDay) return undefined
    first.push(firstDay.slice(0, 10))
    last.push((lastDay || firstDay).slice(0, 10))
  }
  return first.length > 0
    ? { first: first.sort()[0]!, last: last.sort().at(-1)! }
    : undefined
}

/**
 * Returns when a session is, for a person to read: its start on the clock of
 * `timeZone`, written as `formatDateTime` does; for an all-day one the day or
 * the days, with no hours.
 */
export const formatSessionTime = (
  session: SessionDays & { startTime: string },
  locale: string,
  timeZone: string,
  options?: Intl.DateTimeFormatOptions,
): string => {
  const days = getSessionDays([session])
  return days
    ? formatDateTimeRange(days.first, days.last, locale, 'UTC', {
        dateStyle: options?.dateStyle ?? 'long',
      })
    : formatDateTime(session.startTime, locale, timeZone, options)
}

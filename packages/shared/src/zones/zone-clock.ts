import { TZDate, tzOffset } from '@date-fns/tz'

const pad = (value: number): string => String(value).padStart(2, '0')

const known = new Set<string>()

/** Returns the zone, or UTC for none; an unknown name throws a `RangeError`. */
const resolveTimezone = (timeZone?: null | string): string => {
  const zone = timeZone || 'UTC'
  if (!known.has(zone)) {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    known.add(zone)
  }
  return zone
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Returns the instant a zone's clock reads the given time (the clock fields
 * given as UTC milliseconds), the same on every host. A time the clocks pass
 * twice is the earlier pass; one they skip is read with the offset before
 * the change, so 02:30 on a spring-forward day is 03:30 after it.
 */
const getInstantOfClock = (clock: number, zone: string): number => {
  const before = tzOffset(zone, new Date(clock - DAY_MS))
  const after = tzOffset(zone, new Date(clock + DAY_MS))
  const readings = [before, after]
    .map((offset) => clock - offset * 60_000)
    .filter((at) => clock - tzOffset(zone, new Date(at)) * 60_000 === at)
  return readings.length ? Math.min(...readings) : clock - before * 60_000
}

/**
 * Returns the calendar day an instant falls on in a zone, as `YYYY-MM-DD`;
 * in UTC without one. A session at 20:00 in Toronto is that day there,
 * though it is past midnight in UTC.
 */
export const getDayInZone = (
  instant: Date | string,
  timeZone?: null | string,
): string => {
  const at = new TZDate(new Date(instant).getTime(), resolveTimezone(timeZone))
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

/**
 * Returns the instant a clock time on a calendar day (`YYYY-MM-DD`,
 * `HH:mm`) falls at in a zone, a day the clocks change on included; in UTC
 * without one.
 */
export const getInstantInZone = (
  day: string,
  time: string,
  timeZone?: null | string,
): Date => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  return new Date(
    getInstantOfClock(
      Date.UTC(year, month - 1, date, hour, minute),
      resolveTimezone(timeZone),
    ),
  )
}

/**
 * Returns an instant as a date whose local fields are a zone's clock,
 * whatever zone the process runs in: for a calendar file's `TZID` times.
 */
export const toZonedTime = (instant: Date | string, timeZone: string): Date =>
  new TZDate(new Date(instant).getTime(), resolveTimezone(timeZone))

/**
 * Returns the instant a clock in `to` reads what one in `from` reads at
 * `instant`: a time that keeps its clock when its zone is corrected.
 */
export const changeZoneKeepingClock = (
  instant: Date | string,
  from: string,
  to: string,
): Date => {
  const at = new TZDate(new Date(instant).getTime(), resolveTimezone(from))
  return new Date(
    getInstantOfClock(
      Date.UTC(
        at.getFullYear(),
        at.getMonth(),
        at.getDate(),
        at.getHours(),
        at.getMinutes(),
        at.getSeconds(),
        at.getMilliseconds(),
      ),
      resolveTimezone(to),
    ),
  )
}

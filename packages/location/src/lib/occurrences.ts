import type { ListableOccurrence } from '@pravahaone/payload-content/registries'
import { DAYS, isClockTime } from '@pravahaone/payload-fields/hours'
import { getDayInZone, getInstantInZone } from '@pravahaone/shared/zones'

/** A day an activity may repeat on, by the name a location's hours store. */
export type Weekday = (typeof DAYS)[number]

/** Which of a month's weekdays a monthly activity falls on. */
export const WEEKS_OF_MONTH = [
  'first',
  'second',
  'third',
  'fourth',
  'last',
] as const
type WeekOfMonth = (typeof WEEKS_OF_MONTH)[number]

/** How an activity repeats, as the document keeps it. */
export type Repeats = {
  day?: null | string
  days?: null | readonly string[]
  every?: 'month' | 'week' | null
  week?: null | string
}

/**
 * A row of an activity's times: a start, an optional end, and the months it
 * applies in.
 */
export type TimeRow = {
  end?: null | string
  /**
   * The first and last days the row applies on, each as the panel keeps a
   * date chosen without a time; inside its months, and none is no bound.
   */
  firstDay?: null | string
  lastDay?: null | string
  /** The first month (1–12) the row applies in; none is every month. */
  from?: null | number | string
  start?: null | string
  /**
   * The last month (1–12) the row applies in, which may be before `from` for
   * a span across the new year.
   */
  until?: null | number | string
}

/**
 * A day an activity is not held: `day` as the panel keeps a date chosen
 * without a time, noon UTC on that day.
 */
export type DayOff = { day?: null | string }

/** A calendar day as numbers: the month is 1–12. */
type Day = { day: number; month: number; year: number }

const pad = (value: number): string => String(value).padStart(2, '0')

/**
 * Returns the instant a clock time on a calendar day falls at in a time
 * zone, on a day the clocks change too; without a zone, in UTC.
 */
export const getInstantOnDay = (
  { day, month, year }: Day,
  time: string,
  timeZone?: string,
): Date => getInstantInZone(`${year}-${pad(month)}-${pad(day)}`, time, timeZone)

/** Returns the calendar day an instant falls on in a time zone, or in UTC. */
export const getCalendarDay = (instant: Date, timeZone?: string): Day => {
  const [year, month, day] = getDayInZone(instant, timeZone)
    .split('-')
    .map(Number)
  return { day: day!, month: month!, year: year! }
}

/** Returns the calendar day after `day`. */
const nextDay = ({ day, month, year }: Day): Day => {
  const date = new Date(Date.UTC(year, month - 1, day + 1))
  return {
    day: date.getUTCDate(),
    month: date.getUTCMonth() + 1,
    year: date.getUTCFullYear(),
  }
}

/** Returns the weekday of a calendar day, by its stored name. */
const getWeekday = ({ day, month, year }: Day): Weekday =>
  DAYS[(new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7]!

const daysInMonth = ({ month, year }: Day): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

/** Returns whether an activity falls on a calendar day, by how it repeats. */
export const isOccurrenceDay = (
  repeats: Repeats | null | undefined,
  day: Day,
) => {
  const weekday = getWeekday(day)
  if (repeats?.every === 'month') {
    if (repeats.day !== weekday) return false
    if (repeats.week === 'last') return day.day + 7 > daysInMonth(day)
    const nth = WEEKS_OF_MONTH.indexOf(repeats.week as WeekOfMonth)
    return nth >= 0 && Math.ceil(day.day / 7) === nth + 1
  }
  return (repeats?.days ?? []).includes(weekday)
}

/**
 * Returns whether a row of times applies in a month: every month, or a span
 * of months that may cross the new year.
 */
export const isActiveInMonth = (row: TimeRow, month: number): boolean => {
  const from = Number(row.from)
  const until = Number(row.until)
  if (!from || !until) return true
  return from <= until
    ? month >= from && month <= until
    : month >= from || month <= until
}

/**
 * Returns the times an activity falls on, as instants, over the whole days
 * in its location's time zone from the day `from` falls on there to the day
 * `until` does: each day it repeats on, at each row of its times that applies
 * in that month, less its `daysOff`. A day already begun keeps its earlier
 * times, so a location's page shows the whole of today.
 */
export const getOccurrences = (
  {
    daysOff,
    repeats,
    times,
  }: {
    daysOff?: null | readonly DayOff[]
    repeats?: null | Repeats
    times?: null | readonly TimeRow[]
  },
  { from, until }: { from: Date; until: Date },
  timeZone?: string,
): ListableOccurrence[] => {
  const occurrences: ListableOccurrence[] = []
  const off = new Set(
    (daysOff ?? []).flatMap(({ day }) => (day ? [day.slice(0, 10)] : [])),
  )
  const last = getCalendarDay(until, timeZone)
  const lastKey = Date.UTC(last.year, last.month - 1, last.day)
  const first = getCalendarDay(from, timeZone)
  for (
    let key = Date.UTC(first.year, first.month - 1, first.day);
    key <= lastKey;
    key += 86_400_000
  ) {
    const date = new Date(key)
    const day = {
      day: date.getUTCDate(),
      month: date.getUTCMonth() + 1,
      year: date.getUTCFullYear(),
    }
    const iso = date.toISOString().slice(0, 10)
    if (!isOccurrenceDay(repeats, day) || off.has(iso)) continue
    for (const row of times ?? []) {
      if (
        !isClockTime(row.start) ||
        !isActiveInMonth(row, day.month) ||
        (row.firstDay && iso < row.firstDay.slice(0, 10)) ||
        (row.lastDay && iso > row.lastDay.slice(0, 10))
      )
        continue
      occurrences.push({
        ...(isClockTime(row.end)
          ? {
              // An end at or before the start is the next morning's.
              end: getInstantOnDay(
                row.end > row.start ? day : nextDay(day),
                row.end,
                timeZone,
              ).toISOString(),
            }
          : {}),
        start: getInstantOnDay(day, row.start, timeZone).toISOString(),
      })
    }
  }
  return occurrences.sort((a, b) => a.start.localeCompare(b.start))
}

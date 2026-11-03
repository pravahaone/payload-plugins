import type { TagFrequency } from '../tags/frequencies'

/** When digests go out: an hour of the day, in UTC, and a day of the week for weekly ones. */
export type DigestSchedule = {
  /** The hour, 0–23, in UTC. */
  hour: number
  /** The day, 0 (Sunday) to 6, for weekly digests. */
  weekday: number
}

export const DEFAULT_DIGEST_SCHEDULE: DigestSchedule = { hour: 6, weekday: 1 }

const DAY_MS = 24 * 60 * 60 * 1000

/** The next moment at `hour` UTC strictly after `after`. */
const nextHourAfter = (after: Date, hour: number): Date => {
  const slot = new Date(after)
  slot.setUTCHours(hour, 0, 0, 0)
  if (slot <= after) slot.setUTCDate(slot.getUTCDate() + 1)
  return slot
}

/** The next moment at `weekday`, `hour` UTC strictly after `after`. */
const nextWeekdayAfter = (after: Date, weekday: number, hour: number): Date => {
  let slot = nextHourAfter(after, hour)
  while (slot.getUTCDay() !== weekday) {
    slot = new Date(slot.getTime() + DAY_MS)
  }
  return slot
}

/**
 * When a tag's next digest is due: the first slot of its frequency after
 * its last digest was created. A tag with no digest yet is due now, and
 * collects the period behind it. Anchored to the slot rather than to the
 * last send, so a run that comes late (a scheduler that fires once a day)
 * still finds the digest due and a run that comes twice in an hour does
 * not send twice.
 */
export const digestDueAt = (
  frequency: TagFrequency,
  last: Date | null,
  schedule: DigestSchedule,
): Date | null => {
  if (frequency === 'immediate') return null
  if (!last) return new Date(0)
  return frequency === 'daily'
    ? nextHourAfter(last, schedule.hour)
    : nextWeekdayAfter(last, schedule.weekday, schedule.hour)
}

/** How far back a first digest collects. */
export const digestPeriodMs = (frequency: TagFrequency): number =>
  frequency === 'weekly' ? 7 * DAY_MS : DAY_MS

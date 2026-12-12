import { dayInZone, instantInZone } from '@pravahaone/shared/zones'

import type { TagFrequency } from '../tags/frequencies'

/**
 * When digests go out: an hour of the day in the app's time zone, and a day of
 * the week for weekly ones.
 */
export type DigestSchedule = {
  /** The hour, 0–23, in the site's time zone. */
  hour: number
  /** The day, 0 (Sunday) to 6, for weekly digests. */
  weekday: number
}

export const DEFAULT_DIGEST_SCHEDULE: DigestSchedule = { hour: 7, weekday: 1 }

const DAY_MS = 24 * 60 * 60 * 1000

/** The calendar day `days` after `day` (`YYYY-MM-DD`). */
const dayAfter = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

/**
 * The latest digest slot of `frequency` at or before `at`: the schedule's
 * hour on the site's clock in `zone`, on its weekday for a weekly digest.
 */
export const latestSlot = (
  frequency: Exclude<TagFrequency, 'immediate'>,
  at: Date,
  { hour, weekday }: DigestSchedule,
  zone: string,
): Date => {
  const time = `${String(hour).padStart(2, '0')}:00`
  for (let day = dayInZone(at, zone); ; day = dayAfter(day, -1)) {
    if (
      frequency === 'weekly' &&
      new Date(`${day}T00:00:00Z`).getUTCDay() !== weekday
    ) {
      continue
    }
    const slot = instantInZone(day, time, zone)
    if (slot <= at) return slot
  }
}

/**
 * What a digest made at `now` collects: the documents first published
 * after `from` and by `to`, the latest slot. `from` is the slot the last
 * digest was made for, or the slot before `to` for a tag's first, so a
 * slot that found nothing leaves its documents to the next one and a
 * document published between two slots is in exactly one digest. Null
 * where the last digest already holds the latest slot, or the tag mails
 * at once.
 */
export const digestWindow = (
  frequency: TagFrequency,
  last: Date | null,
  now: Date,
  schedule: DigestSchedule,
  zone: string,
): { from: Date; to: Date } | null => {
  if (frequency === 'immediate') return null
  const to = latestSlot(frequency, now, schedule, zone)
  if (last && last >= to) return null
  const from = latestSlot(
    frequency,
    last ?? new Date(to.getTime() - 1),
    schedule,
    zone,
  )
  return { from, to }
}

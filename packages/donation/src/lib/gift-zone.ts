import { isZoneName } from '@pravahaone/shared'
import { dayInZone } from '@pravahaone/shared/zones'

/** A gift as its day is read: when it was made, and where (an IANA zone). */
type Dated = { donatedAt: string; timeZone?: null | string }

/**
 * The zone a gift's day is read in: where it was given, as the
 * donor's browser said at checkout or its location's for a gift taken in
 * person; `fallback` for a gift that names none.
 */
export const giftZoneOf = (
  gift: Pick<Dated, 'timeZone'>,
  fallback: string,
): string => (isZoneName(gift.timeZone) ? gift.timeZone : fallback)

/**
 * The year a gift counts toward, an annual letter's: the year of its day
 * where it was given, UTC's for a gift that names no zone, so the account
 * page and the letter's verification count the same gifts.
 */
export const giftYearOf = (gift: Dated): number =>
  Number(dayInZone(gift.donatedAt, giftZoneOf(gift, 'UTC')).slice(0, 4))

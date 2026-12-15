import { isZoneName } from '@pravahaone/shared'
import { getDayInZone } from '@pravahaone/shared/zones'

/** A donation as its day is read: when it was made, and its IANA time zone. */
type Dated = { donatedAt: string; timezone?: null | string }

/**
 * Returns the time zone a donation's day is read in: where it was made, as
 * the donor's browser said at checkout, or its location's for a donation
 * taken in person; `fallback` for a donation that names none.
 */
export const getDonationTimezone = (
  donation: Pick<Dated, 'timezone'>,
  fallback: string,
): string => (isZoneName(donation.timezone) ? donation.timezone : fallback)

/**
 * Returns the year whose annual letter counts a donation: the year of its day
 * where it was made, or in UTC for a donation that names no time zone, so the
 * account page and the letter's verification count the same donations.
 */
export const getDonationYear = (donation: Dated): number =>
  Number(
    getDayInZone(
      donation.donatedAt,
      getDonationTimezone(donation, 'UTC'),
    ).slice(0, 4),
  )

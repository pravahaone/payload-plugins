/**
 * The `/donation` segment, in one place, as `/store` and
 * `/account` each hold theirs. `DONATION_SEGMENT` alone is what a link or
 * reference field stores: locale-agnostic, prefixed by whatever renders
 * it; `donationPath()` is a full, locale-prefixed path for a `Link`, a
 * redirect URL or the verification QR code's target.
 */
export const DONATION_SEGMENT = 'donation'

export const donationPath = (locale: string, subpath?: string): string =>
  subpath
    ? `/${locale}/${DONATION_SEGMENT}/${subpath}`
    : `/${locale}/${DONATION_SEGMENT}`

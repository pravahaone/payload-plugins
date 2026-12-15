/**
 * The path segment of the plugin's pages. A link or reference field stores it
 * without a locale, and whatever renders it adds one; `buildDonationPath`
 * returns the full path with the locale, for a `Link`, a redirect URL or the
 * verification QR code.
 */
export const DONATION_SEGMENT = 'donation'

export const buildDonationPath = (locale: string, subpath?: string): string =>
  subpath
    ? `/${locale}/${DONATION_SEGMENT}/${subpath}`
    : `/${locale}/${DONATION_SEGMENT}`

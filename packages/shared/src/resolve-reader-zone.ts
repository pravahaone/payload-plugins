/** Payload, or anything holding its config, as far as the zone goes. */
type ZoneConfigHolder = {
  config: { admin?: { timezones?: { defaultTimezone?: string } } }
}

/** Returns whether `name` is an IANA zone, never a raw offset (`-23:59`). */
export const isZoneName = (name: unknown): name is string => {
  if (typeof name !== 'string' || name === '' || name.length > 64) return false
  if (/^[+-]/.test(name)) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: name })
    return true
  } catch {
    return false
  }
}

/**
 * Returns the zone a reader's own acts are shown in: the account's, when
 * the member set one; else the one the reader's browser reports; else the
 * app's, and UTC when the app has none. Wherever it came from, a time shown
 * in it names it (`formatDateTime`).
 */
export const resolveReaderZone = ({
  account,
  browser,
  site,
}: {
  account?: null | string
  browser?: null | string
  site?: null | string
}): string =>
  isZoneName(account)
    ? account
    : isZoneName(browser)
      ? browser
      : isZoneName(site)
        ? site
        : 'UTC'

/**
 * Returns the app's time zone, `admin.timezones.defaultTimezone`: what a
 * time with no place of its own is written in. UTC where unset.
 */
export const getSiteTimezone = (payload: ZoneConfigHolder): string =>
  payload.config.admin?.timezones?.defaultTimezone ?? 'UTC'

/**
 * Returns the zone a reader's own acts are shown in on the server, where no
 * browser is asked (a mail): the account's; while that is unset, the one
 * the member's device last reported; else the app's.
 */
export const getReaderTimezone = (
  payload: ZoneConfigHolder,
  user:
    | null
    | undefined
    | { deviceTimezone?: null | string; timezone?: null | string },
): string =>
  resolveReaderZone({
    account: user?.timezone,
    browser: user?.deviceTimezone,
    site: getSiteTimezone(payload),
  })

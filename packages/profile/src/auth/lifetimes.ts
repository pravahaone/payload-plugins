/** One day in seconds, as Better Auth counts cookie and session lifetimes. */
const DAY_SECONDS = 24 * 60 * 60

/**
 * How long the sign-in cookies last, in days, set here rather than left to
 * Better Auth's defaults: the cookie policy promises them, so a library
 * upgrade does not change a published promise.
 */
export const COOKIE_DAYS = {
  /**
   * How long a browser stays known after its last sign-in: about the longest
   * a browser keeps a cookie (Chrome caps an expiry at 400 days).
   */
  knownBrowser: 400,
  /** The way a member last signed in, which the sign-in screen offers first. */
  lastSignInMethod: 30,
  /** A session, renewed while it is used. */
  session: 7,
  /** A browser a member trusts to skip the second factor. */
  trustedDevice: 30,
} as const

/** Returns a lifetime from `COOKIE_DAYS`, in seconds. */
export const getCookieLifetimeSeconds = (
  name: keyof typeof COOKIE_DAYS,
): number => COOKIE_DAYS[name] * DAY_SECONDS

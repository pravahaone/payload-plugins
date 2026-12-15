/**
 * Returns the time zone the browser reports, or null. Call it in the
 * browser only: on the server it is the server's.
 */
export const getBrowserZone = (): null | string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return null
  }
}

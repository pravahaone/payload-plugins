/**
 * Every IANA zone this runtime knows, the same list on the server (the
 * field's options) and in a browser (a picker), and `UTC`, which the list
 * leaves out though every runtime resolves it.
 */
export const timezones: readonly string[] = [
  ...new Set([...Intl.supportedValuesOf('timeZone'), 'UTC']),
]

/** The stored value meaning "follow the browser", never a real IANA zone. */
export const AUTO_TIMEZONE = 'auto'

/**
 * Returns a zone as this runtime lists it: a browser may name a zone by its
 * current IANA name (`Asia/Kolkata`) where the runtime's ICU lists the older
 * one (`Asia/Calcutta`), and both are the same zone. A value the runtime does
 * not know is returned as given, for the field to refuse.
 */
export const normalizeZone = (value: unknown): unknown => {
  if (typeof value !== 'string' || !value || value === AUTO_TIMEZONE) {
    return value
  }
  try {
    const resolved = new Intl.DateTimeFormat('en', {
      timeZone: value,
    }).resolvedOptions().timeZone
    return timezones.includes(resolved) ? resolved : value
  } catch {
    return value
  }
}

/** Returns a zone's offset at a moment, as `UTC+5:30`, or `UTC` for none. */
export const formatTimezoneOffset = (
  timeZone: string,
  now: Date = new Date(),
): string => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    timeZoneName: 'shortOffset',
  }).formatToParts(now)

  const offset = parts.find((part) => part.type === 'timeZoneName')?.value

  if (!offset || offset === 'GMT') return 'UTC'

  return offset.replace('GMT', 'UTC')
}

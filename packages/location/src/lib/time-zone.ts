/**
 * Returns the time zone a location's times are written in, or undefined
 * where only an id or nothing is given, for the caller to fall back to the
 * app's zone. Takes a location in any form a relationship holds it.
 */
export const timeZoneOf = (location: unknown): string | undefined =>
  location &&
  typeof location === 'object' &&
  'timeZone' in location &&
  typeof location.timeZone === 'string' &&
  location.timeZone
    ? location.timeZone
    : undefined

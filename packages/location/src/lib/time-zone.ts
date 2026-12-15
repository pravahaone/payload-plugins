/**
 * Returns the time zone a location's times are written in, or undefined
 * where only an id or nothing is given, for the caller to fall back to the
 * app's zone. Takes a location in any form a relationship holds it.
 */
export const getLocationTimezone = (location: unknown): string | undefined =>
  location &&
  typeof location === 'object' &&
  'timezone' in location &&
  typeof location.timezone === 'string' &&
  location.timezone
    ? location.timezone
    : undefined

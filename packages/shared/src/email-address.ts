/**
 * Normalizes an email address as every plugin compares and stores it:
 * trimmed and in lower case, so one address typed two ways is one address.
 */
export const normalizeEmail = (value: string): string =>
  value.trim().toLowerCase()

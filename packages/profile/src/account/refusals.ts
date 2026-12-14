import type { APIError } from 'payload'

/**
 * A thrown refusal with plain values beside its message key, such as
 * `retryAfterMs`. Payload answers them at `errors[0].data`, where the page
 * reads them.
 */
export const withData = <T extends object>(
  refusal: APIError<T>,
  values: Record<string, unknown>,
): APIError<T> => {
  Object.assign(refusal.data, values)
  return refusal
}

/**
 * A thrown 500 whose sentence and data the endpoint wrote for its reader.
 * Payload hides a 500's message and data, since an unexpected failure's
 * may say anything; this one keeps them, so the page or the panel still
 * says what failed.
 */
export const shown = <T extends APIError<null | object>>(error: T): T => {
  error.isPublic = true
  return error
}

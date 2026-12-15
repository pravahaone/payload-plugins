import type { APIError } from 'payload'

/**
 * Adds plain values beside a refusal's message key, such as `retryAfterMs`,
 * and returns the refusal. Payload answers them at `errors[0].data`, where
 * the page reads them.
 */
export const attachRefusalData = <T extends object>(
  refusal: APIError<T>,
  values: Record<string, unknown>,
): APIError<T> => {
  Object.assign(refusal.data, values)
  return refusal
}

/**
 * Marks a 500 whose message and data the endpoint wrote for its reader as
 * public, and returns it. Payload hides a 500's message and data, since an
 * unexpected failure's may say anything; this keeps them, so the page or the
 * admin panel still says what failed.
 */
export const makeErrorPublic = <T extends APIError<null | object>>(
  error: T,
): T => {
  error.isPublic = true
  return error
}

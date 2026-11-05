/**
 * Better Auth names each refusal with a `code`; the page words it. A code a
 * member's action can produce has a message under `profile.authErrors.codes`
 * in every locale, and the server's English is never shown. A code listed
 * here has none: it reports a server or configuration fault, or a request the
 * pages never make, and the place that caught it shows its own sentence.
 * `test/auth-errors.test.ts` fails on a code neither worded nor listed, so a
 * Better Auth upgrade that adds one is decided, not missed.
 */
export const AUTH_ERROR_CODES_NOT_WORDED: readonly string[] = [
  // A fault on the server.
  'FAILED_TO_CREATE_SESSION',
  'FAILED_TO_CREATE_USER',
  'FAILED_TO_CREATE_VERIFICATION',
  'FAILED_TO_GET_SESSION',
  'FAILED_TO_UPDATE_PASSKEY',
  'FAILED_TO_UPDATE_USER',
  'UNABLE_TO_CREATE_SESSION',
  'UNEXPECTED_ERROR',
  'UNKNOWN_ERROR',

  // The site's configuration, or a request a page built wrongly.
  'ASYNC_VALIDATION_NOT_SUPPORTED',
  'BODY_MUST_BE_AN_OBJECT',
  'CALLBACK_URL_REQUIRED',
  'CHANGE_EMAIL_DISABLED',
  'CROSS_SITE_NAVIGATION_LOGIN_BLOCKED',
  'FIELD_NOT_ALLOWED',
  'ID_TOKEN_NOT_SUPPORTED',
  'INVALID_CALLBACK_URL',
  'INVALID_ERROR_CALLBACK_URL',
  'INVALID_NEW_USER_CALLBACK_URL',
  'INVALID_ORIGIN',
  'INVALID_REDIRECT_URL',
  'METHOD_NOT_ALLOWED_DEFER_SESSION_REQUIRED',
  'MISSING_FIELD',
  'MISSING_OR_NULL_ORIGIN',
  'ORIGIN_NOT_CONFIGURED',
  'OTP_NOT_CONFIGURED',
  'PROVIDER_NOT_FOUND',
  'RESOLVED_USER_INVALID',
  'RESOLVE_USER_REQUIRED',
  'SEND_OTP_NOT_IMPLEMENTED',
  'TOTP_NOT_CONFIGURED',
  'VALIDATION_ERROR',
  'VERIFICATION_EMAIL_NOT_ENABLED',

  // Requests the pages never make: a phone number is set and changed
  // through `users.phones`, and no password is reset by phone.
  'PHONE_NUMBER_CANNOT_BE_SET',
  'PHONE_NUMBER_CANNOT_BE_UPDATED',
  'PHONE_NUMBER_PENDING_VERIFICATION',
]

/** The `error` an auth client call hands back, as far as wording it goes. */
export type AuthClientError =
  | { code?: null | string; status?: null | number }
  | null
  | undefined

/**
 * Returns the `profile.authErrors` message for `error`, or `fallback` when its
 * code has none. `translate` and `has` are
 * `useTranslations('profile.authErrors')` and its `.has`.
 */
export const authErrorMessage = (
  error: AuthClientError,
  fallback: string,
  translate: (key: string) => string,
  has: (key: string) => boolean,
): string => {
  // The rate limiter answers before any endpoint does, with no code.
  if (error?.status === 429) return translate('tooManyRequests')

  const key = error?.code ? `codes.${error.code}` : null

  return key && has(key) ? translate(key) : fallback
}

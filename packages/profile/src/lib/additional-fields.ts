/**
 * Better Auth's `user.additionalFields`, shared by server and client so they
 * cannot drift. On the server `convertToDB` iterates this schema, so a key
 * missing here is silently dropped, even one a database hook set; on the
 * client `inferAdditionalFields` types the signup body from it. A plain object
 * with no server imports, as the `'use client'` auth client bundles it; `as
 * const` keeps each `type` from widening past Better Auth's union.
 */
export const USER_ADDITIONAL_FIELDS = {
  // The name parts. The adapter writes with `overrideAccess: true`, so an
  // `input: true` field is the session owner's to change through
  // `/update-user` whatever Payload's access says: declare one only for what
  // a person may say about themselves. Each matches `fields/name-group.ts`,
  // whose validation still applies.
  givenName: { type: 'string', input: true, required: false },
  familyName: { type: 'string', input: true, required: false },
  honorificPrefix: { type: 'string', input: true, required: false },
  honorificSuffix: { type: 'string', input: true, required: false },
  pronouns: { type: 'string', input: true, required: false },
  // One of the app's genders, which the users collection's select checks.
  gender: { type: 'string', input: true, required: false },

  // `input: true` though the signup form sends neither; the account page
  // writes both through Payload, whose `select` fields validate them.
  preferredLocale: { type: 'string', input: true, required: false },
  timezone: { type: 'string', input: true, required: false },

  // Evidence of consent, so `input: false`: a browser naming its own version
  // could claim one that does not exist. Declared so `convertToDB` lets the
  // hook's value through; `string`, as the type gates only input.
  termsAcceptedVersion: { type: 'string', input: false, required: false },
  termsAcceptedVersionId: { type: 'string', input: false, required: false },
  termsAcceptedLocale: { type: 'string', input: false, required: false },
  termsAcceptedMinimumAge: { type: 'number', input: false, required: false },
  termsAcceptedAt: { type: 'string', input: false, required: false },

  // Set by the server alone, on an account a provider made, until its
  // owner accepts the terms. Declared so the session's user carries it.
  joinUnfinished: { type: 'boolean', input: false, required: false },

  // The `twoFactor` OTP channel (`email` | `sms`), declared so `sendOTP` in
  // `better-auth.config.ts` sees it on its `user`. `input: false`: written
  // through Payload, whose `validate` wants a verified primary phone, never
  // through `/update-user`, which has no such check.
  twoFactorOtpChannel: { type: 'string', input: false, required: false },
} as const

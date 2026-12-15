import { postJson, type Outcome } from '@pravahaone/shared'

import { requireRecentSignIn } from './recent-sign-in-required'

/** Confirms, from the link emailed to one account, that it may be merged. */
export const confirmMerge = (
  requestId: string,
  token: string,
): Promise<Outcome<{ bothConfirmed?: boolean; merged?: boolean }>> =>
  postJson(
    `/user-merge-requests/${encodeURIComponent(requestId)}/confirm`,
    'POST',
    { token },
  )

/**
 * Starts merging another account of the member's into this one, by one of its
 * addresses; the answer is the same for every address.
 */
export const requestOwnMerge = (email: string): Promise<Outcome<unknown>> =>
  requireRecentSignIn(postJson('/users/request-own-merge', 'POST', { email }))

/**
 * Asks which address has an account: a mail goes to it if one does, and the
 * answer is the same either way. `captchaToken` is the token of the app's
 * captcha, which the server asks for where the app has one.
 */
export const requestWhichAddress = (
  email: string,
  captchaToken?: null | string,
): Promise<Outcome<unknown>> =>
  postJson(
    '/auth/which-address',
    'POST',
    { email },
    captchaToken ? { headers: { 'x-captcha-response': captchaToken } } : {},
  )

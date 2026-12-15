import type { BasePayload } from 'payload'

import {
  runTaskAfterResponse as messagingAfterAnswer,
  deliverEmail,
  type DeliverOptions,
} from '@pravahaone/payload-messaging/server'

import { renderAuthEmail } from '../email/auth-email'
import { resolveEmailLocale } from '../email/email-locale'

/** An account email to render and send, with its language given or chosen. */
export type AuthMessage = Omit<
  Parameters<typeof renderAuthEmail>[1],
  'locale'
> & {
  /** The language, when the caller chose it for a link that names it. */
  locale?: string
  /** The reader's preferred language, if known; unused with `locale`. */
  preferred?: null | string
  /** The recipient, when it is not the address the message is about. */
  to?: string
}

/**
 * Renders an account email and sends it, in `locale`, else the reader's
 * language, else its link's, else the app's default.
 */
export const sendAuthMessage = async (
  payload: BasePayload,
  { locale, preferred, to, ...message }: AuthMessage,
  options?: DeliverOptions,
): Promise<void> => {
  const rendered = await renderAuthEmail(payload, {
    ...message,
    locale:
      locale ?? resolveEmailLocale(payload, { preferred, url: message.url }),
  })
  // Given the `req` of a write, it waits for that write's commit; otherwise
  // it goes at once.
  await deliverEmail(payload, { to: to ?? message.email, ...rendered }, options)
}

/** Returns a code's email kind: a reset code never reads as a sign-in one. */
export const getCodeMailKind = (
  type: 'change-email' | 'email-verification' | 'forget-password' | 'sign-in',
): 'resetCode' | 'signInCode' | 'verifyCode' =>
  type === 'sign-in'
    ? 'signInCode'
    : type === 'forget-password'
      ? 'resetCode'
      : 'verifyCode'

/**
 * Runs `task` after the answer, so sending email never delays an answer that
 * must look the same whoever holds the address.
 */
export const runTaskAfterResponse = (
  payload: BasePayload,
  task: () => Promise<void>,
): Promise<void> =>
  messagingAfterAnswer(payload, task, 'profile: a mail after the answer failed')

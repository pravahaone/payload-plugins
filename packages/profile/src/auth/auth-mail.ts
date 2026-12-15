import type { BasePayload } from 'payload'

import {
  afterAnswer as messagingAfterAnswer,
  deliverEmail,
  type DeliverOptions,
} from '@pravahaone/payload-messaging/server'

import { renderAuthEmail } from '../email/auth-email'
import { emailLocaleFor } from '../email/context'

/** An account message to render and send: what `renderAuthEmail` takes, with its language given or chosen. */
export type AuthMessage = Omit<
  Parameters<typeof renderAuthEmail>[1],
  'locale'
> & {
  /** The language, when the caller has chosen it already, for a link that names it. */
  locale?: string
  /** The reader's preferred language, where known; unused when `locale` is given. */
  preferred?: null | string
  /** The recipient, when it is not the address the message is about. */
  to?: string
}

/**
 * Renders an account message and sends it, in `locale`, else the reader's
 * language, else its link's, else the site's default.
 */
export const sendAuthMessage = async (
  payload: BasePayload,
  { locale, preferred, to, ...message }: AuthMessage,
  options?: DeliverOptions,
): Promise<void> => {
  const rendered = await renderAuthEmail(payload, {
    ...message,
    locale: locale ?? emailLocaleFor(payload, { preferred, url: message.url }),
  })
  // Given the `req` of a write, it waits for that write's commit; otherwise
  // it goes at once.
  await deliverEmail(payload, { to: to ?? message.email, ...rendered }, options)
}

/**
 * The emailed code's mail for what Better Auth sent it for, so a reset code
 * never reads as a sign-in code.
 */
export const codeMailKind = (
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
export const afterAnswer = (
  payload: BasePayload,
  task: () => Promise<void>,
): Promise<void> =>
  messagingAfterAnswer(payload, task, 'profile: a mail after the answer failed')

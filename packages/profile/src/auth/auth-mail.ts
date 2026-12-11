import type { BasePayload } from 'payload'

import {
  deliverEmail,
  messagingOptions,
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
 * Runs `task` once the response is sent, through the messaging plugin's
 * `mail.afterResponse` (Next's `after`), and otherwise before the answer.
 *
 * A route that answers the same whatever the address mails only an address
 * with an account; sent before the answer, that mail would make the answer
 * slower for such an address. A failure is logged, as the answer is out.
 */
export const afterAnswer = async (
  payload: BasePayload,
  task: () => Promise<void>,
): Promise<void> => {
  const later = messagingOptions(payload).mail.afterResponse
  if (later) {
    try {
      later(() =>
        task().catch((error: unknown) => {
          payload.logger.error({
            err: error,
            msg: 'profile: a mail after the answer failed',
          })
        }),
      )
      return
    } catch {
      // Outside a request there is no response to wait for.
    }
  }
  await task()
}

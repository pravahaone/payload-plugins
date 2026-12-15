import type { BasePayload, EmailAdapter } from 'payload'

import { getMessagingOptions } from '../options'
import { screenEmail, awaitSendWithTimeout } from './deliver'

/** The fallback sender's name and address, either possibly unknown. */
type EmailSender = {
  address: string | undefined
  name: string | undefined
}

/**
 * Returns a From line, `Name <address>`, with the name as a quoted string
 * when it holds anything RFC 5322 allows only there (a comma, a period, a
 * quote), so a name like "Example Organization, Inc." stays one mailbox.
 * Line breaks and other control characters become spaces; a name in another
 * script is left as it is, for the adapter to encode.
 */
export const formatMailbox = (
  name: string | undefined,
  address: string,
): string => {
  const plain = (name ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  if (!plain) return address
  // RFC 5322 atext and spaces, with RFC 6532's non-ASCII.
  const phrase = /^[\w!#$%&'*+\-/=?^`{|}~ \u0080-\u{10ffff}]+$/u.test(plain)
  const display = phrase ? plain : `"${plain.replace(/["\\]/g, '\\$&')}"`

  return `${display} <${address}>`
}

/**
 * Returns the sender a message falls back to, read at send time so that an
 * editor's rename reaches the next message: the `mail.sender` option first,
 * since an editor choosing the app's contact address cannot know which
 * domains are verified to send from, then `site.identity` in the default
 * locale. A part still unknown is left undefined, for the adapter's default.
 */
export const resolveEmailSender = async (
  payload: BasePayload,
): Promise<EmailSender> => {
  const { mail, site } = getMessagingOptions(payload)
  let { address, name } = mail.sender
  if (site.identity && (!name || !address)) {
    try {
      const identity = await site.identity(
        payload,
        payload.config.localization
          ? payload.config.localization.defaultLocale
          : undefined,
      )
      name ||= identity.name || undefined
      address ||= identity.address || undefined
    } catch (err) {
      payload.logger.warn(
        { err },
        "could not read the site's identity for the email sender; using the default",
      )
    }
  }
  return { address, name }
}

/**
 * Wraps Payload's email adapter so that every message gets the fallback
 * sender and is screened as `deliverEmail` screens its own (`screenEmail`).
 * Payload calls the adapter factory after it has initialized, so a database
 * read inside `sendEmail` works, though an adapter's own defaults must be
 * static strings. A message that names its own `from` keeps it. A provider
 * that does not answer in time fails the send (`awaitSendWithTimeout`).
 */
export const withSender = (adapter: EmailAdapter): EmailAdapter => {
  return ({ payload }) => {
    const base = adapter({ payload })

    return {
      ...base,
      sendEmail: async (given) => {
        const message = screenEmail(payload, given)
        if (!message) return
        const sender = await resolveEmailSender(payload)
        const name = sender.name || base.defaultFromName
        const address = sender.address || base.defaultFromAddress

        return awaitSendWithTimeout(
          base.sendEmail({
            ...message,
            from: message.from ?? formatMailbox(name, address),
          }),
        )
      },
    }
  }
}

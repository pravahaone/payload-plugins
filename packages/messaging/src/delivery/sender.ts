import type { BasePayload, EmailAdapter } from 'payload'

import { messagingOptions } from '../options'
import { screenEmail, withinSendLimit } from './deliver'

/** Who a message comes from when it names nobody: a name and an address, either possibly unknown. */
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
 * The sender every message falls back to, read at send time rather than
 * baked in: the `mail.sender` option first (deliverability is
 * infrastructure, and an editor choosing the site's contact address cannot
 * know which domains are verified), then the site identity in the
 * default locale (an editor's rename reaches the next message;
 * transactional mail is not translated, so its sender does not vary by
 * locale either). Undefined parts are the adapter's to default.
 */
export const emailSender = async (
  payload: BasePayload,
): Promise<EmailSender> => {
  const { mail, site } = messagingOptions(payload)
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
 * Payload's adapter with the sender filled in, and every message screened
 * as `deliverEmail` screens its own (`screenEmail`): Payload invokes the adapter
 * factory after it has initialized, so a database read inside `sendEmail`
 * is possible even though an adapter's own defaults must be static strings.
 * A message that names its own `from` keeps it. A provider that does not
 * answer in time fails the send, whoever called it (`withinSendLimit`).
 */
export const withSender = (adapter: EmailAdapter): EmailAdapter => {
  return ({ payload }) => {
    const base = adapter({ payload })

    return {
      ...base,
      sendEmail: async (given) => {
        const message = screenEmail(payload, given)
        if (!message) return
        const sender = await emailSender(payload)
        const name = sender.name || base.defaultFromName
        const address = sender.address || base.defaultFromAddress

        return withinSendLimit(
          base.sendEmail({
            ...message,
            from: message.from ?? formatMailbox(name, address),
          }),
        )
      },
    }
  }
}

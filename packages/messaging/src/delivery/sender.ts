import type { BasePayload, EmailAdapter } from 'payload'

import { messagingOptions } from '../options'
import { screenEmail } from './deliver'

/** Who a message comes from when it names nobody: a name and an address, either possibly unknown. */
type EmailSender = {
  address: string | undefined
  name: string | undefined
}

/**
 * The sender every message falls back to, read at send time rather than
 * baked in: the `mail.sender` option first (deliverability is
 * infrastructure, and an editor choosing the site's contact address cannot
 * know which domains are verified), then the host's site identity in the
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
 * A message that names its own `from` keeps it.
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

        return base.sendEmail({
          ...message,
          from: message.from ?? `${name} <${address}>`,
        })
      },
    }
  }
}

import type { BasePayload } from 'payload'

import type { EmailContext } from '../email/context'
import { emailTheme } from '../email/theme'
import { messagingOptions } from '../options'

/**
 * Returns what every message needs about the app: its name in the message's
 * locale, its origin, and the mail theme. The name is `site.name`, else
 * `site.identity`'s, read at send time so that an editor's rename reaches the
 * next message without a deploy, else the host of `serverURL`.
 */
export const siteEmailContext = async (
  payload: BasePayload,
  locale: string,
): Promise<EmailContext> => {
  const { messages, site } = messagingOptions(payload)
  const url = payload.config.serverURL
  let name = site.name ?? (url ? new URL(url).host : '')
  if (site.identity && !site.name) {
    try {
      name = (await site.identity(payload, locale)).name || name
    } catch (err) {
      payload.logger.warn(
        { err },
        "could not read the site's name for an email; using the host name",
      )
    }
  }
  return {
    messages,
    site: { locale, name, url },
    theme: emailTheme(site.look(new Date())),
  }
}

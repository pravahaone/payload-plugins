import type { BasePayload, PayloadRequest } from 'payload'

import type { EmailContext } from '../email/context'
import { resolveEmailTheme } from '../email/theme'
import { getMessagingOptions } from '../options'

/**
 * Returns what every message needs about the app: its name in the message's
 * locale, its origin, and the mail theme. The name is `site.name`, else
 * `site.identity`'s, read at send time so that an editor's rename reaches the
 * next message without a deploy, else the host of `serverURL`. A message
 * sent within a request passes it, so the name is read inside its
 * transaction.
 */
export const buildSiteEmailContext = async (
  payload: BasePayload,
  locale: string,
  req?: PayloadRequest,
): Promise<EmailContext> => {
  const { messages, site } = getMessagingOptions(payload)
  const url = payload.config.serverURL
  let name = site.name ?? (url ? new URL(url).host : '')
  if (site.identity && !site.name) {
    try {
      name = (await site.identity(payload, locale, req)).name || name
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
    theme: resolveEmailTheme(site.look(new Date())),
  }
}

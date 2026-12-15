import {
  mergeAppMessages,
  type AppMessages,
} from '@pravahaone/payload-messaging/server'

import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }

export type NewsletterEmailMessages = typeof en

const MESSAGES: Record<string, NewsletterEmailMessages> = {
  en,
  es,
}

/**
 * Returns the strings of the plugin's emails in `locale`, under the app's own
 * (the messaging plugin's `messages` option), falling back to English. Kept
 * apart from the page strings in `../messages.ts`, which are merged into the
 * browser's next-intl messages.
 */
export const getNewsletterEmailMessages = (
  locale: string,
  app?: AppMessages,
): NewsletterEmailMessages =>
  mergeAppMessages(MESSAGES, locale, app?.email?.[locale]?.subscription)

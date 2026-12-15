import {
  mergeAppMessages,
  type AppMessages,
} from '@pravahaone/payload-messaging/server'

import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }

export type StoreEmailMessages = typeof en

const MESSAGES: Record<string, StoreEmailMessages> = {
  en,
  es,
}

/**
 * Returns the strings the plugin's customer mails are written in, by
 * locale, under the app's own (the messaging plugin's `messages` option),
 * falling back to English. Kept apart from the UI strings in
 * `../messages.ts`, which the browser bundle carries.
 */
export const getStoreEmailMessages = (
  locale: string,
  app?: AppMessages,
): StoreEmailMessages =>
  mergeAppMessages(MESSAGES, locale, app?.email?.[locale]?.store)

import {
  mergeAppMessages,
  type AppMessages,
} from '@pravahaone/payload-messaging/server'

import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }

export type ProfileEmailMessages = typeof en

const MESSAGES: Record<string, ProfileEmailMessages> = {
  en,
  es,
}

/**
 * Returns the strings the plugin's emails are written in, by locale, under
 * the app's own (the messaging plugin's `messages` option), falling back to
 * English. Kept apart from the UI strings in `../messages.ts`: those are merged
 * into the browser's next-intl bundle on every request, where email text does
 * not belong.
 */
export const getProfileEmailMessages = (
  locale: string,
  app?: AppMessages,
): ProfileEmailMessages =>
  mergeAppMessages(MESSAGES, locale, app?.email?.[locale]?.profile)

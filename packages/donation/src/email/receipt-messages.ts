import {
  mergeAppMessages,
  type AppMessages,
} from '@pravahaone/payload-messaging/server'

import en from '../../messages/receipt/en.json' with { type: 'json' }

/** The words of a donation receipt, as `messages/receipt/en.json` has them. */
export type DonationReceiptMessages = typeof en

/** The languages the plugin ships a receipt in: English alone. */
const SHIPPED: Record<string, DonationReceiptMessages> = { en }

/** Returns whether `words` has every message of `shape`, each non-empty. */
const isComplete = (shape: object, words: unknown): boolean =>
  typeof words === 'object' &&
  words !== null &&
  Object.entries(shape).every(([key, message]) => {
    const own = (words as Record<string, unknown>)[key]
    return typeof message === 'string'
      ? typeof own === 'string' && own.trim() !== ''
      : isComplete(message as object, own)
  })

/**
 * Returns the words a donation receipt is written in for a reader, and
 * their language: the app's own for the reader's language (the messaging
 * plugin's `messages` option, under `email.<locale>.donation.receipt`) over
 * the plugin's, when together they hold every message; else English.
 *
 * Never a mix of two languages: the receipt is a tax document, so a
 * language with no receipt, or one missing a message, gives way to English
 * as a whole, never message by message.
 */
export const getDonationReceiptMessages = (
  locale: string,
  app?: AppMessages,
): { locale: string; words: DonationReceiptMessages } => {
  const getOwnMessages = (language: string): object | undefined =>
    (app?.email?.[language]?.donation as { receipt?: object } | undefined)
      ?.receipt
  const own = getOwnMessages(locale)
  const words = SHIPPED[locale] ? mergeAppMessages(SHIPPED, locale, own) : own
  if (isComplete(en, words)) {
    return { locale, words: words as DonationReceiptMessages }
  }
  return {
    locale: 'en',
    words: mergeAppMessages(SHIPPED, 'en', getOwnMessages('en')),
  }
}

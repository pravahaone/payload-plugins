import {
  mergeAppMessages,
  type AppMessages,
} from '@pravahaone/payload-messaging/server'

import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }
import { getPaymentTiming } from '../lib/payment-timing'

export type ReservationEmailMessages = typeof en

const MESSAGES: Record<string, ReservationEmailMessages> = {
  en,
  es,
}

/**
 * Returns the plugin's email strings in `locale`, under the app's own (the
 * messaging plugin's `messages` option), falling back to English. They are kept
 * apart from the UI strings in `../messages.ts`, which the browser bundle
 * carries.
 */
export const getReservationEmailMessages = (
  locale: string,
  app?: AppMessages,
): ReservationEmailMessages =>
  mergeAppMessages(MESSAGES, locale, app?.email?.[locale]?.reservation)

/**
 * Returns, in the reader's words, when the money a booking was paid with moves,
 * once the payment method is known; `null` before.
 */
export const formatPaymentTiming = (
  payment: Parameters<typeof getPaymentTiming>[0],
  labels: ReservationEmailMessages['labels'],
): null | string => {
  const timing = getPaymentTiming(payment)
  return timing ? labels[`timing_${timing}`] : null
}

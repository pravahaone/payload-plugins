import bn from '../../messages/email/bn.json' with { type: 'json' }
import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }
import fr from '../../messages/email/fr.json' with { type: 'json' }
import hi from '../../messages/email/hi.json' with { type: 'json' }
import ta from '../../messages/email/ta.json' with { type: 'json' }
import te from '../../messages/email/te.json' with { type: 'json' }
import { paymentTimingOf } from '../lib/payment-timing'

export type ReservationEmailMessages = typeof en

const MESSAGES: Record<string, ReservationEmailMessages> = {
  bn,
  en,
  es,
  fr,
  hi,
  ta,
  te,
}

/**
 * The strings the module's registration messages are written in, by
 * locale, falling back to English. Kept apart from the UI strings in
 * `../messages.ts`, which the browser bundle carries.
 */
export const reservationEmailMessages = (
  locale: string,
): ReservationEmailMessages => MESSAGES[locale] ?? en

/**
 * Returns, in the reader's words, when the money a booking was paid with moves,
 * once the payment method is known; `null` before.
 */
export const timingOf = (
  payment: Parameters<typeof paymentTimingOf>[0],
  labels: ReservationEmailMessages['labels'],
): null | string => {
  const timing = paymentTimingOf(payment)
  return timing ? labels[`timing_${timing}`] : null
}
